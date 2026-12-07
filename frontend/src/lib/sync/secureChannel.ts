import { SyncError, type Transport } from "./types";

/**
 * Application-layer AEAD on top of the transport (second layer after DTLS). Keys come from the pairing
 * secret that was shown in the QR code. Counters are strictly increasing per direction (anti-replay).
 */

const enc = new TextEncoder();
/** One wire message stays within 16 KiB (counter 8 + GCM tag 16 + fragment flag 1), the size every WebRTC stack agrees on. */
const FRAGMENT = 16 * 1024 - 8 - 16 - 1;
/** Largest logical frame we will reassemble (a manifest with many thousands of entries). */
export const MAX_FRAME_PLAINTEXT = 32 * 1024 * 1024;

async function deriveKey(secret: Uint8Array, salt: Uint8Array, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: enc.encode(info) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function ivFor(counter: number): Uint8Array {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setBigUint64(4, BigInt(counter));
  return iv;
}

export type Role = "host" | "joiner";

/** 6-digit code both screens show so the user can confirm they paired the right two devices. */
export async function confirmationCode(secret: Uint8Array, salt: Uint8Array): Promise<string> {
  const base = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, ["deriveBits"]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: enc.encode("fks1|confirm") }, base, 32)
  );
  const n = new DataView(bits.buffer).getUint32(0) % 1_000_000;
  return String(n).padStart(6, "0");
}

export async function secureTransport(inner: Transport, secret: Uint8Array, salt: Uint8Array, role: Role): Promise<Transport> {
  const sendKey = await deriveKey(secret, salt, role === "host" ? "fks1|a2b" : "fks1|b2a");
  const recvKey = await deriveKey(secret, salt, role === "host" ? "fks1|b2a" : "fks1|a2b");
  let sendCounter = 0;
  let recvCounter = 0;
  const aad = enc.encode("fks1|frame");

  async function sealOne(flag: number, part: Uint8Array): Promise<void> {
    sendCounter += 1;
    const body = new Uint8Array(1 + part.length);
    body[0] = flag;
    body.set(part, 1);
    const ct = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv: ivFor(sendCounter) as BufferSource, additionalData: aad }, sendKey, body as BufferSource)
    );
    const out = new Uint8Array(8 + ct.length);
    new DataView(out.buffer).setBigUint64(0, BigInt(sendCounter));
    out.set(ct, 8);
    await inner.send(out);
  }

  async function openOne(): Promise<{ more: boolean; part: Uint8Array } | null> {
    const raw = await inner.recv();
    if (!raw) return null;
    if (raw.length < 8 + 16 + 1) throw new SyncError("integrity", "Frame too short.");
    const counter = Number(new DataView(raw.buffer, raw.byteOffset, raw.byteLength).getBigUint64(0));
    if (counter <= recvCounter) throw new SyncError("integrity", "Replayed or reordered frame.");
    let body: Uint8Array;
    try {
      body = new Uint8Array(
        await crypto.subtle.decrypt({ name: "AES-GCM", iv: ivFor(counter) as BufferSource, additionalData: aad }, recvKey, raw.subarray(8) as BufferSource)
      );
    } catch {
      throw new SyncError("integrity", "Frame failed authentication.");
    }
    recvCounter = counter;
    if (body[0] !== 0 && body[0] !== 1) throw new SyncError("protocol", "Bad fragment flag.");
    return { more: body[0] === 1, part: body.subarray(1) };
  }

  return {
    async send(frame) {
      if (frame.length > MAX_FRAME_PLAINTEXT) throw new SyncError("protocol", "Frame too large.");
      if (frame.length === 0) return void (await sealOne(0, frame));
      for (let off = 0; off < frame.length; off += FRAGMENT) {
        const end = Math.min(frame.length, off + FRAGMENT);
        await sealOne(end === frame.length ? 0 : 1, frame.subarray(off, end));
      }
    },
    async recv() {
      const parts: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const piece = await openOne();
        if (!piece) return null;
        total += piece.part.length;
        if (total > MAX_FRAME_PLAINTEXT) throw new SyncError("protocol", "Frame too large.");
        if (!piece.more && parts.length === 0) return piece.part;
        parts.push(piece.part);
        if (!piece.more) break;
      }
      const out = new Uint8Array(total);
      let o = 0;
      for (const p of parts) {
        out.set(p, o);
        o += p.length;
      }
      return out;
    },
    close: () => inner.close(),
  };
}
