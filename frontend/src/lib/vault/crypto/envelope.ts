import { fromB64, fromUtf8, randomBytes, toB64, utf8, wipe, VaultCryptoError, type Bytes } from "./bytes";

/**
 * Envelope encryption for the vault.
 *
 *   KEK (from password / recovery key) --AES-GCM--> wraps Vault Key bytes (VK, 32 random bytes)
 *   VK  --HKDF-SHA256(info = fkv1|item|<id>)--> per-item AES-256-GCM key
 *   item key --AES-GCM(iv 96-bit random, AAD = fkv1|<id>|<rev>)--> record ciphertext
 *
 * The VK only ever lives as a non-extractable HKDF CryptoKey inside the vault worker.
 */

export const FORMAT_TAG = "fkv1";
export const VK_LENGTH = 32;
const IV_LENGTH = 12;

export interface WrappedBytes {
  alg: "A256GCM";
  iv: string;
  ct: string;
}

export interface EncryptedRecord {
  id: string;
  rev: number;
  updatedAt: string;
  iv: string;
  ct: string;
}

/** The unlocked vault key handle. `hkdf` cannot be exported from WebCrypto. */
export interface VaultKey {
  readonly hkdf: CryptoKey;
}

export function generateVaultKeyBytes(): Bytes {
  return randomBytes(VK_LENGTH);
}

export async function wrapBytes(kek: CryptoKey, data: Bytes, aad: string): Promise<WrappedBytes> {
  const iv = randomBytes(IV_LENGTH);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(aad) }, kek, data);
  return { alg: "A256GCM", iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

/** Throws VaultCryptoError("wrong_key") when the key or AAD does not match (GCM tag failure). */
export async function unwrapBytes(kek: CryptoKey, wrapped: WrappedBytes, aad: string): Promise<Bytes> {
  if (wrapped?.alg !== "A256GCM") {
    throw new VaultCryptoError("unsupported_version", "Unsupported wrap algorithm.");
  }
  try {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(wrapped.iv), additionalData: utf8(aad) },
      kek,
      fromB64(wrapped.ct)
    );
    return new Uint8Array(pt);
  } catch {
    throw new VaultCryptoError("wrong_key", "The key does not open this vault.");
  }
}

/** Import VK bytes as a non-extractable HKDF key and wipe the caller's copy. */
export async function importVaultKey(vkBytes: Bytes): Promise<VaultKey> {
  try {
    if (vkBytes.length !== VK_LENGTH) {
      throw new VaultCryptoError("invalid_format", "Vault key has the wrong length.");
    }
    const hkdf = await crypto.subtle.importKey("raw", vkBytes, "HKDF", false, ["deriveKey", "deriveBits"]);
    return { hkdf };
  } finally {
    wipe(vkBytes);
  }
}

async function deriveSubKey(vk: VaultKey, info: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: utf8(info) },
    vk.hkdf,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export function recordAad(id: string, rev: number): string {
  return `${FORMAT_TAG}|${id}|${rev}`;
}

export async function encryptRecord(
  vk: VaultKey,
  id: string,
  rev: number,
  payload: unknown,
  updatedAt = new Date().toISOString()
): Promise<EncryptedRecord> {
  if (!id || !Number.isInteger(rev) || rev < 1) {
    throw new VaultCryptoError("invalid_format", "Record id/rev are invalid.");
  }
  const key = await deriveSubKey(vk, `${FORMAT_TAG}|item|${id}`);
  const iv = randomBytes(IV_LENGTH);
  const plain = utf8(JSON.stringify(payload));
  try {
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: utf8(recordAad(id, rev)) },
      key,
      plain
    );
    return { id, rev, updatedAt, iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
  } finally {
    wipe(plain);
  }
}

/** Throws VaultCryptoError("tampered") if ciphertext, id or rev were modified or swapped. */
export async function decryptRecord<T = unknown>(vk: VaultKey, record: EncryptedRecord): Promise<T> {
  const key = await deriveSubKey(vk, `${FORMAT_TAG}|item|${record.id}`);
  let plain: Bytes | null = null;
  try {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(record.iv), additionalData: utf8(recordAad(record.id, record.rev)) },
      key,
      fromB64(record.ct)
    );
    plain = new Uint8Array(pt);
    return JSON.parse(fromUtf8(plain)) as T;
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new VaultCryptoError("invalid_format", "Record payload is not valid JSON.");
    }
    throw new VaultCryptoError("tampered", `Record ${record.id} failed its integrity check.`);
  } finally {
    wipe(plain);
  }
}

/** Encrypt small vault-scoped values (e.g. private reminder titles) under a named sub-key. */
export async function encryptScoped(vk: VaultKey, scope: string, value: string): Promise<WrappedBytes> {
  const key = await deriveSubKey(vk, `${FORMAT_TAG}|scope|${scope}`);
  return wrapBytes(key, utf8(value), `${FORMAT_TAG}|scope|${scope}`);
}

export async function decryptScoped(vk: VaultKey, scope: string, wrapped: WrappedBytes): Promise<string> {
  const key = await deriveSubKey(vk, `${FORMAT_TAG}|scope|${scope}`);
  const bytes = await unwrapBytes(key, wrapped, `${FORMAT_TAG}|scope|${scope}`);
  try {
    return fromUtf8(bytes);
  } finally {
    wipe(bytes);
  }
}
