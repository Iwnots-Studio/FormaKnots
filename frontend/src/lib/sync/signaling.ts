import { compactFromSdp, decodeCompactBody, encodeCompactBody, sdpFromCompact } from "./compactSdp";
import { deriveSalt, iceCredentials, SECRET_BYTES } from "./pairingKeys";
import { SyncError } from "./types";

/**
 * Serverless signaling: the WebRTC offer/answer travel as text codes (shown as QR codes or copied by hand).
 *
 * Current form, binary and short (see compactSdp.ts):
 *   Code 1 (host -> joiner): FK5.<b64url(secret(16) | body)>
 *   Code 2 (joiner -> host): FK6.<b64url(body | mac(8))>      mac = HMAC(secret, "fks5|reply|" || body)[0..8]
 * The ICE credentials and the channel salt are derived from the secret when the browser accepts that, so they are
 * normally not part of the code at all; otherwise they are included explicitly (flag bit in the body).
 *
 * Original form, still READ for compatibility with v0.3.0 devices (and used when answering one):
 *   Code 1: FK1.<b64url(deflate-raw(JSON{v, sdp, s, salt}))>     Code 2: FK2.<b64url(deflate-raw(JSON{v, sdp, mac}))>
 * An older device cannot read FK5/FK6, so a reply to an FK1 offer is always an FK2 code.
 * Nothing here touches the network.
 */

const PREFIX_OFFER = "FK1.";
const PREFIX_ANSWER = "FK2.";
export const PREFIX_OFFER_COMPACT = "FK5.";
export const PREFIX_ANSWER_COMPACT = "FK6.";
const MAC_BYTES = 8;
const VERSION = 1;
const MAX_CODE_CHARS = 12_000;

const te = new TextEncoder();
const td = new TextDecoder();

function b64u(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromB64u(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  void writer.write(bytes as BufferSource).then(() => writer.close()).catch(() => undefined);
  const buf = await new Response(stream.readable).arrayBuffer();
  return new Uint8Array(buf);
}
const deflate = (b: Uint8Array) => pipe(b, new CompressionStream("deflate-raw"));
const inflate = async (b: Uint8Array) => {
  const out = await pipe(b, new DecompressionStream("deflate-raw"));
  if (out.length > 64 * 1024) throw new SyncError("protocol", "Code is too large.");
  return out;
};

async function hmacKey(secret: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", secret as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

/** Original (FK2) reply tag: full HMAC over the SDP text. */
async function hmac(secret: Uint8Array, data: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), te.encode(`fks1|answer|${data}`)));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i += 1) d |= a[i] ^ b[i];
  return d === 0;
}

/** Cheap sanity check so random QR codes or pasted text are rejected before they reach WebRTC. */
function assertSdp(sdp: unknown): asserts sdp is string {
  if (typeof sdp !== "string" || sdp.length > 32_000 || !sdp.startsWith("v=0")) throw new SyncError("protocol", "That code is not a valid session.");
}

/** FK6 reply tag: 64 bits of HMAC over the binary body. */
async function replyTag(secret: Uint8Array, body: Uint8Array): Promise<Uint8Array> {
  const data = new Uint8Array([...te.encode("fks5|reply|"), ...body]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), data)).slice(0, MAC_BYTES);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function readCompact(code: string, prefix: string): Uint8Array {
  const body = code.slice(prefix.length);
  if (!/^[A-Za-z0-9_-]+$/.test(body)) throw new SyncError("protocol", "That code could not be read.");
  return fromB64u(body);
}

/** Drops the ICE credentials from the code when they are exactly the ones both sides can derive from the secret. */
async function omitDerivedCredentials(compact: NonNullable<ReturnType<typeof compactFromSdp>>, secret: Uint8Array, side: "host" | "joiner") {
  const derived = await iceCredentials(secret, side);
  if (compact.ufrag === derived.ufrag && compact.pwd === derived.pwd) return { ...compact, ufrag: null, pwd: null };
  return compact;
}

export async function encodeOffer(sdp: string, secret: Uint8Array): Promise<string> {
  if (secret.length !== SECRET_BYTES) throw new SyncError("protocol", "Invalid pairing secret.");
  const compact = compactFromSdp(sdp);
  if (compact) {
    const body = encodeCompactBody(await omitDerivedCredentials(compact, secret, "host"));
    return PREFIX_OFFER_COMPACT + b64u(concat(secret, body));
  }
  return encodeOfferLegacy(sdp, secret, await deriveSalt(secret));
}

async function encodeOfferLegacy(sdp: string, secret: Uint8Array, salt: Uint8Array): Promise<string> {
  const json = JSON.stringify({ v: VERSION, sdp, s: b64u(secret), salt: b64u(salt) });
  return PREFIX_OFFER + b64u(await deflate(te.encode(json)));
}

export interface DecodedOffer {
  sdp: string;
  secret: Uint8Array;
  salt: Uint8Array;
  /** True for an FK1 code from a v0.3.0 device: it can only read an FK2 reply. */
  legacy: boolean;
}

export async function decodeOffer(code: string): Promise<DecodedOffer> {
  const raw = code.trim();
  if (raw.startsWith(PREFIX_OFFER_COMPACT) && raw.length <= MAX_CODE_CHARS) {
    try {
      const bytes = readCompact(raw, PREFIX_OFFER_COMPACT);
      if (bytes.length <= SECRET_BYTES) throw new SyncError("protocol", "That code is incomplete.");
      const secret = bytes.slice(0, SECRET_BYTES);
      const compact = decodeCompactBody(bytes.slice(SECRET_BYTES));
      if (!compact) throw new SyncError("protocol", "That code could not be read.");
      const sdp = sdpFromCompact(compact, "offer", await iceCredentials(secret, "host"));
      return { sdp, secret, salt: await deriveSalt(secret), legacy: false };
    } catch (e) {
      if (e instanceof SyncError) throw e;
      throw new SyncError("protocol", "That code could not be read.");
    }
  }
  if (!raw.startsWith(PREFIX_OFFER) || raw.length > MAX_CODE_CHARS) throw new SyncError("protocol", "That is not a FormaKnot pairing code.");
  try {
    const o = JSON.parse(td.decode(await inflate(fromB64u(raw.slice(PREFIX_OFFER.length))))) as { v?: number; sdp?: unknown; s?: unknown; salt?: unknown };
    if (o.v !== VERSION) throw new SyncError("version", "The other device uses a different sync version.");
    assertSdp(o.sdp);
    if (typeof o.s !== "string" || typeof o.salt !== "string") throw new SyncError("protocol", "That code is incomplete.");
    const secret = fromB64u(o.s);
    const salt = fromB64u(o.salt);
    if ((secret.length !== 32 && secret.length !== SECRET_BYTES) || salt.length !== 16) throw new SyncError("protocol", "That code is incomplete.");
    return { sdp: o.sdp, secret, salt, legacy: true };
  } catch (e) {
    if (e instanceof SyncError) throw e;
    throw new SyncError("protocol", "That code could not be read.");
  }
}

/** `legacy` must be set when the offer was an FK1 code, because only an FK2 reply can be read by that device. */
export async function encodeAnswer(sdp: string, secret: Uint8Array, opts: { legacy?: boolean } = {}): Promise<string> {
  const compact = opts.legacy ? null : compactFromSdp(sdp);
  if (compact) {
    const body = encodeCompactBody(await omitDerivedCredentials(compact, secret, "joiner"));
    return PREFIX_ANSWER_COMPACT + b64u(concat(body, await replyTag(secret, body)));
  }
  return encodeAnswerLegacy(sdp, secret);
}

async function encodeAnswerLegacy(sdp: string, secret: Uint8Array): Promise<string> {
  const mac = b64u(await hmac(secret, sdp));
  return PREFIX_ANSWER + b64u(await deflate(te.encode(JSON.stringify({ v: VERSION, sdp, mac }))));
}

export async function decodeAnswer(code: string, secret: Uint8Array): Promise<string> {
  const raw = code.trim();
  if (raw.startsWith(PREFIX_ANSWER_COMPACT) && raw.length <= MAX_CODE_CHARS) {
    try {
      const bytes = readCompact(raw, PREFIX_ANSWER_COMPACT);
      if (bytes.length <= MAC_BYTES) throw new SyncError("protocol", "That code is incomplete.");
      const body = bytes.slice(0, bytes.length - MAC_BYTES);
      if (!constantTimeEqual(await replyTag(secret, body), bytes.slice(bytes.length - MAC_BYTES))) {
        throw new SyncError("integrity", "That reply does not belong to this pairing.");
      }
      const compact = decodeCompactBody(body);
      if (!compact) throw new SyncError("protocol", "That code could not be read.");
      return sdpFromCompact(compact, "answer", await iceCredentials(secret, "joiner"));
    } catch (e) {
      if (e instanceof SyncError) throw e;
      throw new SyncError("protocol", "That code could not be read.");
    }
  }
  if (!raw.startsWith(PREFIX_ANSWER) || raw.length > MAX_CODE_CHARS) throw new SyncError("protocol", "That is not a FormaKnot reply code.");
  try {
    const o = JSON.parse(td.decode(await inflate(fromB64u(raw.slice(PREFIX_ANSWER.length))))) as { v?: number; sdp?: unknown; mac?: unknown };
    if (o.v !== VERSION) throw new SyncError("version", "The other device uses a different sync version.");
    assertSdp(o.sdp);
    if (typeof o.mac !== "string") throw new SyncError("protocol", "That code is incomplete.");
    if (!constantTimeEqual(await hmac(secret, o.sdp), fromB64u(o.mac))) {
      throw new SyncError("integrity", "That reply does not belong to this pairing.");
    }
    return o.sdp;
  } catch (e) {
    if (e instanceof SyncError) throw e;
    throw new SyncError("protocol", "That code could not be read.");
  }
}
