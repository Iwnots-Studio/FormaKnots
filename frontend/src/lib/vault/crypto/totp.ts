import { VaultCryptoError, type Bytes } from "./bytes";

/** RFC 6238 TOTP / RFC 4226 HOTP using WebCrypto HMAC. Runs inside the vault worker. */

export type TotpAlgorithm = "SHA1" | "SHA256" | "SHA512";

export interface TotpConfig {
  /** Base32 (RFC 4648) secret, as shown by most sites. */
  secret: string;
  digits: 6 | 7 | 8;
  period: number;
  algorithm: TotpAlgorithm;
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Decode(input: string): Bytes {
  const cleaned = input.toUpperCase().replace(/[\s-]/g, "").replace(/=+$/, "");
  if (!cleaned || /[^A-Z2-7]/.test(cleaned)) {
    throw new VaultCryptoError("invalid_format", "TOTP secret must be Base32 (A–Z, 2–7).");
  }
  const out = new Uint8Array(Math.floor((cleaned.length * 5) / 8));
  let bits = 0;
  let value = 0;
  let idx = 0;
  for (const ch of cleaned) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out[idx++] = (value >>> (bits - 8)) & 0xff;
      bits -= 8;
    }
  }
  return out;
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

const HASH: Record<TotpAlgorithm, string> = { SHA1: "SHA-1", SHA256: "SHA-256", SHA512: "SHA-512" };

export async function hotp(key: Bytes, counter: number, digits: number, algorithm: TotpAlgorithm): Promise<string> {
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i -= 1) {
    msg[i] = c & 0xff;
    c = Math.floor(c / 256);
  }
  const hmacKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: HASH[algorithm] }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, msg));
  const offset = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}

export async function totpAt(
  key: Bytes,
  unixSeconds: number,
  opts: { digits: number; period: number; algorithm: TotpAlgorithm }
): Promise<string> {
  return hotp(key, Math.floor(unixSeconds / opts.period), opts.digits, opts.algorithm);
}

export async function generateTotp(
  config: TotpConfig,
  nowMs = Date.now()
): Promise<{ code: string; secondsRemaining: number }> {
  const seconds = Math.floor(nowMs / 1000);
  const code = await totpAt(base32Decode(config.secret), seconds, config);
  return { code, secondsRemaining: config.period - (seconds % config.period) };
}

export function validateTotpConfig(raw: Partial<TotpConfig>): TotpConfig {
  const secret = (raw.secret ?? "").toUpperCase().replace(/[\s-]/g, "").replace(/=+$/, "");
  const key = base32Decode(secret);
  if (key.length < 10) {
    throw new VaultCryptoError("invalid_format", "TOTP secret is too short (needs at least 80 bits).");
  }
  const digits = raw.digits ?? 6;
  const period = raw.period ?? 30;
  const algorithm = raw.algorithm ?? "SHA1";
  if (![6, 7, 8].includes(digits)) throw new VaultCryptoError("invalid_format", "TOTP digits must be 6, 7 or 8.");
  if (!Number.isInteger(period) || period < 10 || period > 300) {
    throw new VaultCryptoError("invalid_format", "TOTP period must be 10–300 seconds.");
  }
  if (!(algorithm in HASH)) throw new VaultCryptoError("invalid_format", "Unsupported TOTP algorithm.");
  return { secret, digits: digits as 6 | 7 | 8, period, algorithm };
}

/** Parse `otpauth://totp/Label?secret=...&issuer=...` (or a bare Base32 secret). */
export function parseTotpInput(input: string): { config: TotpConfig; issuer?: string; account?: string } {
  const trimmed = input.trim();
  if (!/^otpauth:\/\//i.test(trimmed)) {
    return { config: validateTotpConfig({ secret: trimmed }) };
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new VaultCryptoError("invalid_format", "The otpauth:// link is malformed.");
  }
  if (url.host.toLowerCase() !== "totp") {
    throw new VaultCryptoError("invalid_format", "Only time-based (TOTP) codes are supported.");
  }
  const label = decodeURIComponent(url.pathname.replace(/^\//, ""));
  const [labelIssuer, account] = label.includes(":") ? label.split(/:(.*)/s, 2) : [undefined, label];
  const q = url.searchParams;
  const algorithm = (q.get("algorithm") ?? "SHA1").toUpperCase() as TotpAlgorithm;
  const config = validateTotpConfig({
    secret: q.get("secret") ?? "",
    digits: q.get("digits") ? (Number(q.get("digits")) as 6 | 7 | 8) : undefined,
    period: q.get("period") ? Number(q.get("period")) : undefined,
    algorithm,
  });
  return { config, issuer: q.get("issuer") ?? labelIssuer?.trim(), account: account?.trim() || undefined };
}
