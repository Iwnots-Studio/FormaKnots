import { fromB64, randomBytes, toB64, wipe, VaultCryptoError } from "./crypto/bytes";
import { calibrateKdf, deriveKek, kdfAadTag, type KdfParams } from "./crypto/kdf";
import {
  FORMAT_TAG,
  generateVaultKeyBytes,
  importVaultKey,
  unwrapBytes,
  wrapBytes,
  type VaultKey,
} from "./crypto/envelope";
import { deriveRecoveryKek, generateRecoveryKey, parseRecoveryKey } from "./crypto/recoveryKey";
import { VAULT_FORMAT, VAULT_VERSION, type VaultHeader } from "./crypto/format";

/**
 * Vault lifecycle on top of the crypto primitives. Pure (no storage, no DOM): the worker
 * persists the returned header. Every function that needs the raw VK takes a secret again,
 * because the in-memory VK is non-extractable and cannot be re-wrapped.
 */

export const MIN_MASTER_PASSWORD_LENGTH = 10;

function passwordAad(kdf: KdfParams): string {
  return `${FORMAT_TAG}|vk|password|${kdfAadTag(kdf)}`;
}
const RECOVERY_AAD = `${FORMAT_TAG}|vk|recovery`;

export function assertMasterPasswordAcceptable(password: string): void {
  if (password.normalize("NFC").length < MIN_MASTER_PASSWORD_LENGTH) {
    throw new VaultCryptoError(
      "invalid_format",
      `Master password must be at least ${MIN_MASTER_PASSWORD_LENGTH} characters.`
    );
  }
}

export interface CreatedVault {
  header: VaultHeader;
  vaultKey: VaultKey;
  /** Shown to the user exactly once; never persisted. */
  recoveryKeyDisplay: string;
}

export async function createVault(
  password: string,
  opts: { kdf?: KdfParams; now?: Date } = {}
): Promise<CreatedVault> {
  assertMasterPasswordAcceptable(password);
  const kdf = opts.kdf ?? (await calibrateKdf());
  const now = (opts.now ?? new Date()).toISOString();
  const vkBytes = generateVaultKeyBytes();
  const recovery = generateRecoveryKey();

  const recoverySalt = toB64(randomBytes(16));

  const kek = await deriveKek(password, kdf);
  const recoveryKek = await deriveRecoveryKek(recovery.bytes, fromB64(recoverySalt));
  const wraps = {
    password: await wrapBytes(kek, vkBytes, passwordAad(kdf)),
    recovery: await wrapBytes(recoveryKek, vkBytes, RECOVERY_AAD),
  };
  const vaultKey = await importVaultKey(vkBytes); // wipes vkBytes
  return {
    header: {
      format: VAULT_FORMAT,
      version: VAULT_VERSION,
      kdf,
      recoverySalt,
      wraps,
      createdAt: now,
      updatedAt: now,
    },
    vaultKey,
    recoveryKeyDisplay: recovery.display,
  };
}

async function openVkBytesWithPassword(header: VaultHeader, password: string) {
  const kek = await deriveKek(password, header.kdf);
  return unwrapBytes(kek, header.wraps.password, passwordAad(header.kdf));
}

async function openVkBytesWithRecovery(header: VaultHeader, recoveryKey: string) {
  const kek = await deriveRecoveryKek(parseRecoveryKey(recoveryKey), fromB64(header.recoverySalt));
  return unwrapBytes(kek, header.wraps.recovery, RECOVERY_AAD);
}

export async function unlockWithPassword(header: VaultHeader, password: string): Promise<VaultKey> {
  return importVaultKey(await openVkBytesWithPassword(header, password));
}

export async function unlockWithRecoveryKey(header: VaultHeader, recoveryKey: string): Promise<VaultKey> {
  return importVaultKey(await openVkBytesWithRecovery(header, recoveryKey));
}

/**
 * Re-wrap the VK under a new password (records are untouched). Works from the old password or
 * from the Recovery Key ("forgot password" flow). The Recovery Key stays valid.
 */
export async function changeMasterPassword(
  header: VaultHeader,
  proof: { password: string } | { recoveryKey: string },
  newPassword: string,
  opts: { kdf?: KdfParams; now?: Date } = {}
): Promise<{ header: VaultHeader; vaultKey: VaultKey }> {
  assertMasterPasswordAcceptable(newPassword);
  const vkBytes =
    "password" in proof
      ? await openVkBytesWithPassword(header, proof.password)
      : await openVkBytesWithRecovery(header, proof.recoveryKey);
  const kdf = opts.kdf ?? (await calibrateKdf());
  const kek = await deriveKek(newPassword, kdf);
  const password = await wrapBytes(kek, vkBytes, passwordAad(kdf));
  const vaultKey = await importVaultKey(vkBytes);
  return {
    header: {
      ...header,
      kdf,
      wraps: { ...header.wraps, password },
      updatedAt: (opts.now ?? new Date()).toISOString(),
    },
    vaultKey,
  };
}

/** Issue a new Recovery Key (e.g. after the old one was used or exposed). Needs the master password. */
export async function rotateRecoveryKey(
  header: VaultHeader,
  password: string,
  opts: { now?: Date } = {}
): Promise<{ header: VaultHeader; recoveryKeyDisplay: string }> {
  const vkBytes = await openVkBytesWithPassword(header, password);
  const recovery = generateRecoveryKey();
  const recoverySalt = toB64(randomBytes(16));
  const recoveryKek = await deriveRecoveryKek(recovery.bytes, fromB64(recoverySalt));
  try {
    const wrap = await wrapBytes(recoveryKek, vkBytes, RECOVERY_AAD);
    return {
      header: {
        ...header,
        recoverySalt,
        wraps: { ...header.wraps, recovery: wrap },
        updatedAt: (opts.now ?? new Date()).toISOString(),
      },
      recoveryKeyDisplay: recovery.display,
    };
  } finally {
    vkBytes.fill(0);
  }
}

/** Verify the master password without changing state (re-auth before plaintext export). */
export async function verifyMasterPassword(header: VaultHeader, password: string): Promise<boolean> {
  try {
    const bytes = await openVkBytesWithPassword(header, password);
    bytes.fill(0);
    return true;
  } catch (err) {
    if (err instanceof VaultCryptoError && err.code === "wrong_key") return false;
    throw err;
  }
}

// ---- Quick unlock (fingerprint / passkey) -------------------------------------------------------

const QUICK_AAD = `${FORMAT_TAG}|vk|quick`;
const QUICK_KEY_LENGTH = 32;
/** After this many days the master password is required again. */
export const QUICK_MAX_AGE_DAYS = 7;

async function quickKek(quickKey: Uint8Array): Promise<CryptoKey> {
  if (quickKey.length !== QUICK_KEY_LENGTH) {
    throw new VaultCryptoError("wrong_key", "The quick unlock key is invalid.");
  }
  return crypto.subtle.importKey("raw", quickKey as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export function quickUnlockState(header: VaultHeader, now: Date): { enrolled: boolean; expired: boolean; enrolledAt?: string } {
  if (!header.quick) return { enrolled: false, expired: false };
  const age = now.getTime() - Date.parse(header.quick.enrolledAt);
  return { enrolled: true, expired: !(age >= 0) || age > QUICK_MAX_AGE_DAYS * 86_400_000, enrolledAt: header.quick.enrolledAt };
}

/** Needs the master password. Returns the random quick key (base64) for the platform authenticator to seal. */
export async function enrollQuickUnlock(
  header: VaultHeader,
  password: string,
  opts: { now?: Date } = {}
): Promise<{ header: VaultHeader; quickKeyB64: string }> {
  const vkBytes = await openVkBytesWithPassword(header, password);
  const quickKey = randomBytes(QUICK_KEY_LENGTH);
  try {
    const wrap = await wrapBytes(await quickKek(quickKey), vkBytes, QUICK_AAD);
    const at = (opts.now ?? new Date()).toISOString();
    return { header: { ...header, quick: { wrap, enrolledAt: at } }, quickKeyB64: toB64(quickKey) };
  } finally {
    wipe(vkBytes);
    wipe(quickKey);
  }
}

export async function unlockWithQuickKey(header: VaultHeader, quickKeyB64: string, now: Date): Promise<VaultKey> {
  const state = quickUnlockState(header, now);
  if (!header.quick || !state.enrolled) throw new VaultCryptoError("wrong_key", "Quick unlock is not set up.");
  if (state.expired) throw new VaultCryptoError("wrong_key", "Quick unlock expired; use the master password.");
  const quickKey = fromB64(quickKeyB64);
  try {
    return importVaultKey(await unwrapBytes(await quickKek(quickKey), header.quick.wrap, QUICK_AAD));
  } finally {
    wipe(quickKey);
  }
}

/**
 * Drops the device-local quick block. `updatedAt` is deliberately left alone: it is the sync timestamp of the
 * *shared* header (wraps/KDF), and a purely local change must never make a header look newer than a
 * password change made on another device.
 */
export function revokeQuickUnlock(header: VaultHeader): VaultHeader {
  if (!header.quick) return header;
  const { quick: _quick, ...rest } = header;
  void _quick;
  return rest;
}
