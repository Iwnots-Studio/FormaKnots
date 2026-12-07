import { randomBytes, utf8, wipe, VaultCryptoError, type Bytes } from "./bytes";

/**
 * Recovery Key: 160 random bits shown once at vault creation, encoded as Crockford Base32
 * in 8 groups of 4 (e.g. "7K2M-9QXA-..."). High entropy, so HKDF is enough (no Argon2 needed).
 */

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford: no I, L, O, U
export const RECOVERY_KEY_BYTES = 20;
const ENCODED_LENGTH = 32;

export function generateRecoveryKey(): { bytes: Bytes; display: string } {
  const bytes = randomBytes(RECOVERY_KEY_BYTES);
  return { bytes, display: formatRecoveryKey(bytes) };
}

export function formatRecoveryKey(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join("-");
}

/** Accepts lower case, spaces, dashes and the usual look-alikes (O→0, I/L→1). */
export function parseRecoveryKey(input: string): Bytes {
  const cleaned = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (cleaned.length !== ENCODED_LENGTH || /[^0-9A-Z]/.test(cleaned) || /U/.test(cleaned)) {
    throw new VaultCryptoError("invalid_format", "Recovery Key must be 32 characters (8 groups of 4).");
  }
  const out = new Uint8Array(RECOVERY_KEY_BYTES);
  let bits = 0;
  let value = 0;
  let idx = 0;
  for (const ch of cleaned) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out[idx++] = (value >>> (bits - 8)) & 0xff;
      bits -= 8;
    }
  }
  return out;
}

/** Recovery Key bytes → non-extractable AES-GCM KEK. Salt is the vault header salt. */
export async function deriveRecoveryKek(recoveryBytes: Bytes, salt: Bytes): Promise<CryptoKey> {
  try {
    const base = await crypto.subtle.importKey("raw", recoveryBytes, "HKDF", false, ["deriveKey"]);
    return await crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt, info: utf8("fkv1|recovery-kek") },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  } finally {
    wipe(recoveryBytes);
  }
}
