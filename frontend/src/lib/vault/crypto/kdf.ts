import { argon2id } from "hash-wasm";
import { randomBytes, toB64, fromB64, utf8, wipe, VaultCryptoError, type Bytes } from "./bytes";

/** Argon2id parameters; `m` is memory in KiB. */
export interface Argon2idParams {
  alg: "argon2id";
  m: number;
  t: number;
  p: number;
  salt: string;
}

/** Fallback only when WebAssembly is unavailable. */
export interface Pbkdf2Params {
  alg: "pbkdf2-sha256";
  iterations: number;
  salt: string;
}

export type KdfParams = Argon2idParams | Pbkdf2Params;

/** OWASP Password Storage Cheat Sheet minimums. Anything weaker is rejected when read from disk. */
export const ARGON2_MIN = { m: 19_456, t: 2 } as const;
export const ARGON2_MAX = { m: 1_048_576, t: 10, p: 4 } as const;
export const PBKDF2_MIN_ITERATIONS = 600_000;
export const PBKDF2_MAX_ITERATIONS = 10_000_000;

const DEFAULT_ARGON2 = { m: 65_536, t: 3, p: 1 } as const;

/** Unicode-normalise so the same password typed on Android and Windows derives the same key. */
export function normalizePassword(password: string): string {
  return password.normalize("NFC");
}

export function validateKdfParams(params: unknown): KdfParams {
  const p = params as {
    alg?: string; m?: number; t?: number; p?: number; iterations?: number; salt?: unknown;
  } | null;
  if (!p || typeof p !== "object" || typeof p.salt !== "string" || fromB64(p.salt).length < 16) {
    throw new VaultCryptoError("invalid_format", "KDF parameters are missing or the salt is too short.");
  }
  if (p.alg === "argon2id") {
    const ok =
      Number.isInteger(p.m) && Number.isInteger(p.t) && Number.isInteger(p.p) &&
      p.m! >= ARGON2_MIN.m && p.m! <= ARGON2_MAX.m &&
      p.t! >= ARGON2_MIN.t && p.t! <= ARGON2_MAX.t &&
      p.p! >= 1 && p.p! <= ARGON2_MAX.p;
    if (!ok) throw new VaultCryptoError("invalid_format", "Argon2id parameters are outside the allowed range.");
    return { alg: "argon2id", m: p.m!, t: p.t!, p: p.p!, salt: p.salt };
  }
  if (p.alg === "pbkdf2-sha256") {
    const it = p.iterations;
    if (!Number.isInteger(it) || it! < PBKDF2_MIN_ITERATIONS || it! > PBKDF2_MAX_ITERATIONS) {
      throw new VaultCryptoError("invalid_format", "PBKDF2 iteration count is outside the allowed range.");
    }
    return { alg: "pbkdf2-sha256", iterations: it!, salt: p.salt };
  }
  throw new VaultCryptoError("unsupported_version", "Unknown KDF algorithm.");
}

/** Raw 32-byte Argon2id output. Exported for test vectors. */
export async function argon2idBytes(
  password: string | Bytes,
  salt: Bytes,
  params: { m: number; t: number; p: number },
  length = 32
): Promise<Bytes> {
  const out = await argon2id({
    password,
    salt,
    parallelism: params.p,
    iterations: params.t,
    memorySize: params.m,
    hashLength: length,
    outputType: "binary",
  });
  return new Uint8Array(out);
}

/** Raw PBKDF2-HMAC-SHA256 output. Exported for test vectors. */
export async function pbkdf2Bytes(
  password: Bytes,
  salt: Bytes,
  iterations: number,
  length = 32
): Promise<Bytes> {
  const base = await crypto.subtle.importKey("raw", password, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    length * 8
  );
  return new Uint8Array(bits);
}

async function importAesKey(raw: Bytes): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** Master password → non-extractable AES-256-GCM key-encryption key (KEK). */
export async function deriveKek(password: string, params: KdfParams): Promise<CryptoKey> {
  const valid = validateKdfParams(params);
  const salt = fromB64(valid.salt);
  const pw = utf8(normalizePassword(password));
  let raw: Bytes | null = null;
  try {
    if (valid.alg === "argon2id") {
      raw = await argon2idBytes(pw, salt, valid);
    } else {
      raw = await pbkdf2Bytes(pw, salt, valid.iterations);
    }
    return await importAesKey(raw);
  } finally {
    wipe(pw, raw);
  }
}

export function isWasmAvailable(): boolean {
  return typeof WebAssembly === "object" && typeof WebAssembly.instantiate === "function";
}

/**
 * Pick parameters for a new vault. Starts at 64 MiB / t=3 and steps memory down while one derivation
 * takes longer than `targetMs` (slow phones), never below the OWASP minimum.
 */
export async function calibrateKdf(
  targetMs = 1200,
  now: () => number = () => performance.now()
): Promise<KdfParams> {
  const salt = toB64(randomBytes(16));
  if (!isWasmAvailable()) {
    return { alg: "pbkdf2-sha256", iterations: PBKDF2_MIN_ITERATIONS, salt };
  }
  const probeSalt = randomBytes(16);
  const probePw = utf8("formaknot-kdf-calibration");
  const ladder = [
    { m: DEFAULT_ARGON2.m, t: DEFAULT_ARGON2.t },
    { m: 32_768, t: 3 },
    { m: ARGON2_MIN.m, t: ARGON2_MIN.t },
  ];
  for (const step of ladder) {
    const start = now();
    try {
      await argon2idBytes(probePw, probeSalt, { ...step, p: 1 });
    } catch {
      continue; // out of memory on this device: try the next rung
    }
    if (now() - start <= targetMs || step === ladder[ladder.length - 1]) {
      return { alg: "argon2id", m: step.m, t: step.t, p: 1, salt };
    }
  }
  return { alg: "pbkdf2-sha256", iterations: PBKDF2_MIN_ITERATIONS, salt };
}

/** Canonical string of KDF params, bound into the VK wrap AAD so params cannot be swapped silently. */
export function kdfAadTag(params: KdfParams): string {
  return params.alg === "argon2id"
    ? `argon2id:m=${params.m},t=${params.t},p=${params.p},s=${params.salt}`
    : `pbkdf2-sha256:i=${params.iterations},s=${params.salt}`;
}
