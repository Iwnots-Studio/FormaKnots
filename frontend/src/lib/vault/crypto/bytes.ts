/** Byte helpers shared by the vault crypto modules. Pure, no DOM access. */

/** Concrete ArrayBuffer-backed bytes (WebCrypto rejects SharedArrayBuffer views in TS 5.7+ typings). */
export type Bytes = Uint8Array<ArrayBuffer>;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export function utf8(text: string): Bytes {
  return encoder.encode(text) as Bytes;
}

export function fromUtf8(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

export function randomBytes(length: number): Bytes {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function toB64(bytes: Uint8Array): string {
  // Chunked: image attachments are megabytes, and one char at a time is slow there.
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
  }
  return btoa(bin);
}

export function fromB64(b64: string): Bytes {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Best-effort zeroization. JS cannot guarantee copies were not made elsewhere (see threat model). */
export function wipe(...buffers: Array<Uint8Array | undefined | null>): void {
  for (const b of buffers) b?.fill(0);
}

export class VaultCryptoError extends Error {
  constructor(
    public readonly code:
      | "wrong_key"
      | "tampered"
      | "invalid_format"
      | "unsupported_version"
      | "kdf_unavailable",
    message: string
  ) {
    super(message);
    this.name = "VaultCryptoError";
  }
}
