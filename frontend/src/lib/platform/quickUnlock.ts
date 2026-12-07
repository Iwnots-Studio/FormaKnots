import { fromB64, toB64 } from "@/lib/vault/crypto/bytes";
import { getPlatformKind } from "@/lib/platform/runtime";

/**
 * Platform side of "quick unlock" (fingerprint / face / Windows Hello). It only seals and releases the
 * random quick key; the vault worker never learns how. Nothing here touches the network.
 *
 *  - Android (Capacitor): @capgo/capacitor-native-biometric through the injected bridge. The key sits in
 *    Keystore-encrypted storage and is only read after a successful biometric prompt.
 *  - Windows (Tauri): a WebAuthn passkey with the PRF extension; the PRF secret derives a wrapping key, so
 *    the quick key can only be released by Windows Hello. If PRF is unavailable we report "unsupported".
 */

export type QuickSupport = "available" | "unsupported";

const SERVER = "app.formaknot.vault";
const LS_CRED = "formaknot_vault_quick_cred";
const LS_BLOB = "formaknot_vault_quick_blob";
const LS_FAILS = "formaknot_vault_quick_fails";
export const MAX_QUICK_FAILURES = 5;

interface NativeBiometricPlugin {
  isAvailable(): Promise<{ isAvailable: boolean }>;
  verifyIdentity(o: Record<string, unknown>): Promise<unknown>;
  setCredentials(o: { username: string; password: string; server: string }): Promise<unknown>;
  getCredentials(o: { server: string }): Promise<{ username: string; password: string }>;
  deleteCredentials(o: { server: string }): Promise<unknown>;
}

function bio(): NativeBiometricPlugin | null {
  if (typeof window === "undefined" || getPlatformKind() !== "capacitor") return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
  return (cap?.Plugins?.NativeBiometric as NativeBiometricPlugin | undefined) ?? null;
}

function store(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function hostRpId(): string {
  return location.hostname;
}

function webauthnPossible(): boolean {
  return (
    typeof window !== "undefined" &&
    getPlatformKind() === "tauri" &&
    typeof PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.credentials)
  );
}

export async function quickUnlockSupport(): Promise<QuickSupport> {
  try {
    const b = bio();
    if (b) return (await b.isAvailable()).isAvailable ? "available" : "unsupported";
    if (webauthnPossible()) {
      return (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()) ? "available" : "unsupported";
    }
  } catch {
    /* fall through */
  }
  return "unsupported";
}

// ---- Windows: WebAuthn PRF ---------------------------------------------------------------------

const PRF_SALT = new TextEncoder().encode("formaknot-vault-quick-unlock-v1");

type PrfResults = { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } };

async function prfSecret(credId: Uint8Array | null): Promise<{ secret: Uint8Array; credId: Uint8Array } | null> {
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const ext = { prf: { eval: { first: PRF_SALT } } } as AuthenticationExtensionsClientInputs;
  if (!credId) {
    const created = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: "FormaKnot", id: hostRpId() },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "vault", displayName: "FormaKnot Vault" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
        timeout: 60_000,
        extensions: { prf: {} } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
    if (!created) return null;
    if (!(created.getClientExtensionResults() as PrfResults).prf?.enabled) return null;
    credId = new Uint8Array(created.rawId);
  }
  const got = (await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: hostRpId(),
      allowCredentials: [{ type: "public-key", id: credId as BufferSource }],
      userVerification: "required",
      timeout: 60_000,
      extensions: ext,
    },
  })) as PublicKeyCredential | null;
  const first = (got?.getClientExtensionResults() as PrfResults | undefined)?.prf?.results?.first;
  if (!first) return null;
  return { secret: new Uint8Array(first), credId };
}

async function wrapKeyFrom(secret: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode("fkv1|quick|wrap") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

// ---- Public API --------------------------------------------------------------------------------

/** Seals the quick key behind the platform authenticator. Returns false when this device cannot do it. */
export async function sealQuickKey(quickKeyB64: string): Promise<boolean> {
  try {
    const b = bio();
    if (b) {
      await b.verifyIdentity({ reason: "Aktifkan buka cepat", title: "FormaKnot Brankas" });
      await b.setCredentials({ username: "vault", password: quickKeyB64, server: SERVER });
      return true;
    }
    const ls = store();
    if (webauthnPossible() && ls) {
      const prf = await prfSecret(null);
      if (!prf) return false;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await wrapKeyFrom(prf.secret), fromB64(quickKeyB64) as BufferSource);
      ls.setItem(LS_CRED, toB64(prf.credId));
      ls.setItem(LS_BLOB, JSON.stringify({ iv: toB64(iv), ct: toB64(new Uint8Array(ct)) }));
      ls.removeItem(LS_FAILS);
      return true;
    }
  } catch {
    /* cancelled or unsupported */
  }
  return false;
}

/** Prompts for the fingerprint / Windows Hello and returns the quick key, or null. Counts failures. */
export async function openQuickKey(reason: string): Promise<string | null> {
  const ls = store();
  try {
    const b = bio();
    let key: string | null = null;
    if (b) {
      await b.verifyIdentity({ reason, title: "FormaKnot Brankas" });
      key = (await b.getCredentials({ server: SERVER })).password || null;
    } else if (webauthnPossible() && ls) {
      const credB64 = ls.getItem(LS_CRED);
      const blob = ls.getItem(LS_BLOB);
      if (credB64 && blob) {
        const prf = await prfSecret(fromB64(credB64));
        if (prf) {
          const { iv, ct } = JSON.parse(blob) as { iv: string; ct: string };
          const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(iv) as BufferSource }, await wrapKeyFrom(prf.secret), fromB64(ct) as BufferSource);
          key = toB64(new Uint8Array(pt));
        }
      }
    }
    if (key) ls?.removeItem(LS_FAILS);
    else recordFailure(ls);
    return key;
  } catch {
    recordFailure(ls);
    return null;
  }
}

function recordFailure(ls: Storage | null): void {
  if (!ls) return;
  ls.setItem(LS_FAILS, String(Number(ls.getItem(LS_FAILS) ?? "0") + 1));
}

/** True once the user failed too many times in a row; the caller then revokes quick unlock. */
export function quickFailuresExceeded(): boolean {
  const ls = store();
  return Number(ls?.getItem(LS_FAILS) ?? "0") >= MAX_QUICK_FAILURES;
}

export async function clearQuickKey(): Promise<void> {
  const ls = store();
  ls?.removeItem(LS_CRED);
  ls?.removeItem(LS_BLOB);
  ls?.removeItem(LS_FAILS);
  try {
    await bio()?.deleteCredentials({ server: SERVER });
  } catch {
    /* nothing stored */
  }
}
