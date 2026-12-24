/**
 * Values both devices derive from the one-time pairing secret, so they never have to travel inside the code:
 *   - the HKDF salt of the application-layer channel (secureChannel.ts)
 *   - the ICE username fragment and password of each side (set on the peer connection by webrtc.ts)
 * The secret is random and used once, so deriving from it adds no weakness: anyone who could compute these
 * already holds the secret that the code itself carries.
 */

const te = new TextEncoder();

/** 128-bit one-time secret. Short on purpose; it is random, single use and never reused across pairings. */
export const SECRET_BYTES = 16;

async function mac(secret: Uint8Array, label: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", secret as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(label)));
}

function b64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/** 16-byte HKDF salt for the secure channel. */
export async function deriveSalt(secret: Uint8Array): Promise<Uint8Array> {
  return (await mac(secret, "fks5|salt")).slice(0, 16);
}

export interface IceCredentials {
  ufrag: string;
  pwd: string;
}

/**
 * ICE credentials for one side. 6 bytes -> 8 characters (ufrag, RFC 8839 asks for >= 4) and 18 bytes -> 24 characters
 * (pwd, asks for >= 22). Plain base64 without padding only uses characters that are valid in an ICE credential.
 */
export async function iceCredentials(secret: Uint8Array, side: "host" | "joiner"): Promise<IceCredentials> {
  const m = await mac(secret, `fks5|ice|${side}`);
  return { ufrag: b64(m.slice(0, 6)), pwd: b64(m.slice(6, 24)) };
}

/** Replaces the ICE credentials of an SDP (used on our own local description). */
export function withIceCredentials(sdp: string, creds: IceCredentials): string {
  return sdp.replace(/a=ice-ufrag:[^\r\n]*/g, `a=ice-ufrag:${creds.ufrag}`).replace(/a=ice-pwd:[^\r\n]*/g, `a=ice-pwd:${creds.pwd}`);
}

/** True when a browser really applied our credentials (some stacks ignore or reject munged ones). */
export function hasIceCredentials(sdp: string | undefined, creds: IceCredentials): boolean {
  if (!sdp) return false;
  return sdp.includes(`a=ice-ufrag:${creds.ufrag}`) && sdp.includes(`a=ice-pwd:${creds.pwd}`);
}
