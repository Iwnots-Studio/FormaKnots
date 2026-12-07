/**
 * Compact form of the WebRTC session description used in pairing codes (FK3 / FK4).
 *
 * A data-channel SDP is ~590 characters of mostly random material (ICE credentials, DTLS fingerprint) that
 * deflate cannot shrink. Everything a DataChannel needs is: ICE ufrag + pwd, the SHA-256 DTLS fingerprint and
 * the host candidates. We ship only those, in binary, and rebuild a standard SDP on the other side.
 *
 * Body layout (all lengths in bytes):
 *   flags(1)  bit0 = ufrag packed, bit1 = pwd packed, bit2 = credentials derived, bits3..7 = candidate count
 *   [ufragLen(1) ufrag  pwdLen(1) pwd]   (absent when bit2 is set)      fingerprint(32)
 *   candidates: type(1) 0=IPv4(4) 1=mDNS uuid(16) 2=IPv6(16), then address, then port(2, big endian)
 * "Packed" means the ASCII credential was plain base64 text (length % 4 == 0) and is stored as the decoded bytes.
 * "Derived" means the ICE ufrag/pwd are not in the code at all: both devices compute them from the one-time
 * pairing secret (see pairingKeys.ts), which saves ~28 characters per code.
 *
 * Nothing here is trusted: every field is length-checked and charset-checked before it is placed in an SDP.
 */

export interface CompactCandidate {
  kind: "ipv4" | "mdns" | "ipv6";
  /** Raw address bytes: 4 (ipv4) or 16 (mdns uuid, ipv6). */
  addr: Uint8Array;
  port: number;
}

export interface CompactSdp {
  /** `null` means "derived from the pairing secret" (the caller fills it in before building an SDP). */
  ufrag: string | null;
  pwd: string | null;
  fingerprint: Uint8Array;
  candidates: CompactCandidate[];
}

export const MAX_CANDIDATES = 6;
/** mDNS and IPv6 are only fallbacks (no usable IPv4), so two are plenty and keep the code short. */
const MAX_FALLBACK_CANDIDATES = 2;
const COUNT_MAX = 31;
const KIND_CODE = { ipv4: 0, mdns: 1, ipv6: 2 } as const;
const KIND_LEN = { ipv4: 4, mdns: 16, ipv6: 16 } as const;
const CRED_RE = /^[\x21-\x7e]{1,255}$/; // printable, no spaces: cannot inject extra SDP lines
const PACKABLE_RE = /^[A-Za-z0-9+/]+$/;
const MDNS_RE = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

function packCredential(s: string): { bytes: Uint8Array; packed: boolean } {
  if (s.length % 4 === 0 && PACKABLE_RE.test(s)) {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return { bytes: out, packed: true };
  }
  return { bytes: Uint8Array.from(s, (ch) => ch.charCodeAt(0)), packed: false };
}

function unpackCredential(bytes: Uint8Array, packed: boolean): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return packed ? btoa(bin) : bin;
}

function parseIpv6(text: string): Uint8Array | null {
  if (text.includes("%") || !/^[0-9a-f:.]+$/i.test(text) || text.includes(".")) return null;
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  const out = new Uint8Array(16);
  for (let i = 0; i < 8; i += 1) {
    if (!/^[0-9a-f]{1,4}$/i.test(groups[i])) return null;
    const v = parseInt(groups[i], 16);
    out[i * 2] = v >> 8;
    out[i * 2 + 1] = v & 0xff;
  }
  return out;
}

function parseCandidate(line: string): CompactCandidate | null {
  const m = /^a=candidate:\S+ 1 udp \d+ (\S+) (\d{1,5}) typ host(?:\s|$)/.exec(line);
  if (!m) return null;
  const port = Number(m[2]);
  if (port < 1 || port > 65535) return null;
  const v4 = IPV4_RE.exec(m[1]);
  if (v4) {
    const parts = v4.slice(1).map(Number);
    if (parts.some((p) => p > 255)) return null;
    return { kind: "ipv4", addr: Uint8Array.from(parts), port };
  }
  const md = MDNS_RE.exec(m[1]);
  if (md) {
    const h = md.slice(1).join("");
    return { kind: "mdns", addr: Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16))), port };
  }
  const v6 = parseIpv6(m[1]);
  return v6 ? { kind: "ipv6", addr: v6, port } : null;
}

const usableIpv4 = (a: Uint8Array) => a[0] !== 0 && a[0] !== 127 && !(a[0] === 169 && a[1] === 254) && a[0] < 224;
const usableIpv6 = (a: Uint8Array) => {
  const unspecifiedOrLoopback = a.slice(0, 15).every((b) => b === 0) && a[15] <= 1;
  const linkLocal = a[0] === 0xfe && (a[1] & 0xc0) === 0x80; // needs a zone id we do not carry
  return !unspecifiedOrLoopback && !linkLocal;
};

/**
 * Chooses what goes into the code. A phone or PC that exposes real IPv4 addresses never needs its mDNS alias
 * or IPv6 as well (those would add 19 bytes each), so they are only used when nothing better exists.
 */
function pickCandidates(all: CompactCandidate[]): CompactCandidate[] {
  const ipv4 = all.filter((c) => c.kind === "ipv4" && usableIpv4(c.addr));
  if (ipv4.length > 0) return ipv4.slice(0, MAX_CANDIDATES);
  const mdns = all.filter((c) => c.kind === "mdns");
  if (mdns.length > 0) return mdns.slice(0, MAX_FALLBACK_CANDIDATES);
  return all.filter((c) => c.kind === "ipv6" && usableIpv6(c.addr)).slice(0, MAX_FALLBACK_CANDIDATES);
}

/** Extracts the compact form from a browser-generated SDP, or null if it lacks anything we need. */
export function compactFromSdp(sdp: string): CompactSdp | null {
  const lines = sdp.split(/\r?\n/);
  const get = (prefix: string) => lines.find((l) => l.startsWith(prefix))?.slice(prefix.length).trim();
  const ufrag = get("a=ice-ufrag:");
  const pwd = get("a=ice-pwd:");
  const fp = get("a=fingerprint:sha-256 ");
  if (!ufrag || !pwd || !fp || !CRED_RE.test(ufrag) || !CRED_RE.test(pwd)) return null;
  const fpBytes = fp.split(":");
  if (fpBytes.length !== 32 || !fpBytes.every((x) => /^[0-9A-Fa-f]{2}$/.test(x))) return null;
  if (!lines.some((l) => l.startsWith("m=application ") && l.includes("webrtc-datachannel"))) return null;
  const all = lines.map(parseCandidate).filter((c): c is CompactCandidate => c !== null);
  const candidates = pickCandidates(all);
  if (candidates.length === 0) return null;
  return { ufrag, pwd, fingerprint: Uint8Array.from(fpBytes.map((x) => parseInt(x, 16))), candidates };
}

export function encodeCompactBody(c: CompactSdp): Uint8Array {
  if (c.candidates.length < 1 || c.candidates.length > COUNT_MAX) throw new Error("candidate count out of range");
  if ((c.ufrag === null) !== (c.pwd === null)) throw new Error("ufrag and pwd must both be derived or both explicit");
  const parts: number[] = [];
  if (c.ufrag === null || c.pwd === null) {
    parts.push(4 | (c.candidates.length << 3), ...c.fingerprint);
  } else {
    const u = packCredential(c.ufrag);
    const p = packCredential(c.pwd);
    parts.push((u.packed ? 1 : 0) | (p.packed ? 2 : 0) | (c.candidates.length << 3));
    parts.push(u.bytes.length, ...u.bytes, p.bytes.length, ...p.bytes, ...c.fingerprint);
  }
  for (const cand of c.candidates) parts.push(KIND_CODE[cand.kind], ...cand.addr, cand.port >> 8, cand.port & 0xff);
  return Uint8Array.from(parts);
}

/** Parses a body; `end` is the exact number of bytes it must occupy (anything else is rejected). */
export function decodeCompactBody(bytes: Uint8Array): CompactSdp | null {
  let i = 0;
  const need = (n: number) => i + n <= bytes.length;
  if (!need(1)) return null;
  const flags = bytes[i++];
  const count = flags >> 3;
  const derived = (flags & 4) !== 0;
  if (count < 1 || count > MAX_CANDIDATES) return null;
  const readCred = (packed: boolean): string | null => {
    if (!need(1)) return null;
    const len = bytes[i++];
    if (len < 1 || !need(len)) return null;
    const raw = bytes.slice(i, i + len);
    i += len;
    const s = unpackCredential(raw, packed);
    return CRED_RE.test(s) ? s : null;
  };
  const ufrag = derived ? null : readCred((flags & 1) !== 0);
  const pwd = derived ? null : readCred((flags & 2) !== 0);
  if (!derived && (ufrag === null || pwd === null)) return null;
  if (!need(32)) return null;
  const fingerprint = bytes.slice(i, i + 32);
  i += 32;
  const candidates: CompactCandidate[] = [];
  for (let n = 0; n < count; n += 1) {
    if (!need(1)) return null;
    const kind = (["ipv4", "mdns", "ipv6"] as const)[bytes[i++]];
    if (!kind || !need(KIND_LEN[kind] + 2)) return null;
    const addr = bytes.slice(i, i + KIND_LEN[kind]);
    i += KIND_LEN[kind];
    const port = (bytes[i] << 8) | bytes[i + 1];
    i += 2;
    if (port === 0) return null;
    candidates.push({ kind, addr, port });
  }
  return i === bytes.length ? { ufrag, pwd, fingerprint, candidates } : null;
}

function addressText(c: CompactCandidate): string {
  if (c.kind === "ipv4") return Array.from(c.addr).join(".");
  const h = hex(c.addr);
  if (c.kind === "mdns") return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}.local`;
  return h.match(/.{4}/g)!.map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

/** Rebuilds a standard data-channel SDP. `role` decides the DTLS setup attribute (offer: actpass, answer: active). */
export function sdpFromCompact(c: CompactSdp, role: "offer" | "answer", derived?: { ufrag: string; pwd: string }): string {
  const ufrag = c.ufrag ?? derived?.ufrag;
  const pwd = c.pwd ?? derived?.pwd;
  if (ufrag === undefined || pwd === undefined) throw new Error("ICE credentials are missing");
  const fp = Array.from(c.fingerprint, (b) => b.toString(16).toUpperCase().padStart(2, "0")).join(":");
  const lines = [
    "v=0",
    "o=- 1 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "a=extmap-allow-mixed",
    "a=msid-semantic: WMS",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    ...c.candidates.map((cand, n) => `a=candidate:${n + 1} 1 udp ${2113937151 - n} ${addressText(cand)} ${cand.port} typ host generation 0`),
    "a=end-of-candidates",
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    "a=ice-options:trickle",
    `a=fingerprint:sha-256 ${fp}`,
    `a=setup:${role === "offer" ? "actpass" : "active"}`,
    "a=mid:0",
    "a=sctp-port:5000",
    "a=max-message-size:262144",
  ];
  return `${lines.join("\r\n")}\r\n`;
}
