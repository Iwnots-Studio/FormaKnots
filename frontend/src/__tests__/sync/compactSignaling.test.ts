import { describe, expect, it } from "vitest";
import { compactFromSdp, decodeCompactBody, encodeCompactBody, sdpFromCompact } from "@/lib/sync/compactSdp";
import { decodeAnswer, decodeOffer, encodeAnswer, encodeOffer } from "@/lib/sync/signaling";
import { randomBytes } from "@/lib/vault/crypto/bytes";

// Captured from Chromium (RTCPeerConnection with iceServers: [], one data channel).
const OFFER = [
  "v=0", "o=- 847420918046124610 2 IN IP4 127.0.0.1", "s=-", "t=0 0", "a=group:BUNDLE 0", "a=extmap-allow-mixed", "a=msid-semantic: WMS",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0",
  "a=candidate:3789792040 1 udp 2113937151 dd5ab120-26be-4a12-a6f0-0fea4e06bf87.local 60170 typ host generation 0 network-cost 999",
  "a=ice-ufrag:2c3T", "a=ice-pwd:4AEOLKo6YwbtCfbiOlNmGaCy", "a=ice-options:trickle",
  "a=fingerprint:sha-256 8E:FC:74:14:D8:50:1A:F6:B6:22:81:69:E4:D5:14:D5:5D:FF:4A:44:DF:E1:6F:8B:0B:A3:CE:47:D6:71:E7:0F",
  "a=setup:actpass", "a=mid:0", "a=sctp-port:5000", "a=max-message-size:262144", "",
].join("\r\n");
const ANSWER = OFFER.replace("2c3T", "c2My").replace("4AEOLKo6YwbtCfbiOlNmGaCy", "EmA/0h/Kedezzo0oOhZs+qPi").replace("actpass", "active");

const LAN = OFFER.replace(
  /a=candidate:.*\r\n/,
  [
    "a=candidate:1 1 udp 2122260223 192.168.1.20 54321 typ host generation 0",
    "a=candidate:2 1 udp 2122194687 172.20.0.1 54322 typ host generation 0",
    "a=candidate:3 1 udp 1685987071 2001:db8::1a2b:3c4d 54323 typ host generation 0",
    "",
  ].join("\r\n")
);

const fields = (sdp: string) => {
  const c = compactFromSdp(sdp)!;
  return JSON.stringify({ u: c.ufrag, p: c.pwd, f: Array.from(c.fingerprint), c: c.candidates.map((x) => [x.kind, Array.from(x.addr), x.port]) });
};

describe("compact signaling codes", () => {
  it("is several times shorter than the old deflated SDP code", async () => {
    const offer = await encodeOffer(OFFER, randomBytes(32), randomBytes(16));
    const reply = await encodeAnswer(ANSWER, randomBytes(32));
    expect(offer.startsWith("FK3.")).toBe(true);
    expect(reply.startsWith("FK4.")).toBe(true);
    expect(offer.length).toBeLessThan(220); // old FK1 code: ~600 characters
    expect(reply.length).toBeLessThan(150);
    expect(offer).toMatch(/^FK3\.[A-Za-z0-9_-]+$/);
  });

  it("rebuilds an SDP that carries exactly the same essentials (offer and answer)", async () => {
    const secret = randomBytes(32);
    const salt = randomBytes(16);
    const o = await decodeOffer(await encodeOffer(OFFER, secret, salt));
    expect(fields(o.sdp)).toBe(fields(OFFER));
    expect(o.sdp).toContain("a=setup:actpass");
    expect(Buffer.from(o.secret).equals(Buffer.from(secret))).toBe(true);
    expect(Buffer.from(o.salt).equals(Buffer.from(salt))).toBe(true);
    const a = await decodeAnswer(await encodeAnswer(ANSWER, secret), secret);
    expect(fields(a)).toBe(fields(ANSWER));
    expect(a).toContain("a=setup:active");
    expect(a).toContain("a=ice-pwd:EmA/0h/Kedezzo0oOhZs+qPi");
  });

  it("handles IPv4, IPv6 and mDNS candidates and keeps IPv4 first", () => {
    const c = compactFromSdp(LAN)!;
    expect(c.candidates.map((x) => x.kind)).toEqual(["ipv4", "ipv4", "ipv6"]);
    const sdp = sdpFromCompact(decodeCompactBody(encodeCompactBody(c))!, "offer");
    expect(sdp).toContain(" 192.168.1.20 54321 typ host");
    expect(sdp).toContain(" 172.20.0.1 54322 typ host");
    expect(sdp).toContain(" 2001:db8:0:0:0:0:1a2b:3c4d 54323 typ host");
  });

  it("stores credentials that are not plain base64 verbatim", () => {
    const odd = OFFER.replace("4AEOLKo6YwbtCfbiOlNmGaCy", "abc.def-ghi_jkl12").replace("2c3T", "x1");
    const c = compactFromSdp(odd)!;
    expect(sdpFromCompact(decodeCompactBody(encodeCompactBody(c))!, "offer")).toContain("a=ice-pwd:abc.def-ghi_jkl12");
    expect(sdpFromCompact(decodeCompactBody(encodeCompactBody(c))!, "offer")).toContain("a=ice-ufrag:x1");
  });

  it("refuses a reply built for a different pairing or tampered with", async () => {
    const secret = randomBytes(32);
    const code = await encodeAnswer(ANSWER, secret);
    await expect(decodeAnswer(code, randomBytes(32))).rejects.toMatchObject({ code: "integrity" });
    const body = code.slice(4);
    const flipped = `FK4.${body.slice(0, 10)}${body[10] === "A" ? "B" : "A"}${body.slice(11)}`;
    await expect(decodeAnswer(flipped, secret)).rejects.toMatchObject({ code: "integrity" });
    await expect(decodeAnswer("FK4.", secret)).rejects.toMatchObject({ name: "SyncError" });
    await expect(decodeAnswer(`FK4.${"A".repeat(5)}`, secret)).rejects.toMatchObject({ name: "SyncError" });
  });

  it("rejects truncated, padded or hostile offers without throwing anything else", async () => {
    const code = await encodeOffer(OFFER, randomBytes(32), randomBytes(16));
    for (const bad of [code.slice(0, 30), code.slice(0, -4), `${code}AAAA`, "FK3.", "FK3.!!!", `FK3.${"A".repeat(20_000)}`]) {
      await expect(decodeOffer(bad)).rejects.toMatchObject({ name: "SyncError" });
    }
  });

  it("cannot be used to inject extra SDP lines through the credentials", () => {
    const evil = OFFER.replace("4AEOLKo6YwbtCfbiOlNmGaCy", "a b\r\na=evil:1");
    expect(compactFromSdp(evil)).toBeNull();
    // Raw (unpacked) password "abc.def": valid as is, rejected once a space is planted in it.
    const raw = compactFromSdp(OFFER.replace("4AEOLKo6YwbtCfbiOlNmGaCy", "abc.def"))!;
    const bytes = encodeCompactBody(raw);
    expect(decodeCompactBody(bytes)).not.toBeNull();
    const at = bytes.indexOf("a".charCodeAt(0), 6); // start of the raw password
    const planted = Uint8Array.from(bytes);
    planted[at + 3] = 0x20;
    expect(decodeCompactBody(planted)).toBeNull();
    planted[at + 3] = 0x0a;
    expect(decodeCompactBody(planted)).toBeNull();
  });

  it("falls back to the old code for an SDP without a fingerprint, and still reads old codes", async () => {
    const sdp = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\nc=IN IP4 192.168.1.20\r\n";
    const secret = randomBytes(32);
    const old = await encodeOffer(sdp, secret, randomBytes(16));
    expect(old.startsWith("FK1.")).toBe(true);
    expect((await decodeOffer(old)).sdp).toBe(sdp);
    expect(await decodeAnswer(await encodeAnswer(sdp, secret), secret)).toBe(sdp);
  });

  it("keeps a worst-case multi-adapter offer small enough for one QR code", async () => {
    const many = OFFER.replace(
      /a=candidate:.*\r\n/,
      Array.from({ length: 10 }, (_, i) => `a=candidate:${i} 1 udp 2113937151 10.0.${i}.5 5000${i} typ host generation 0`).join("\r\n") + "\r\n"
    );
    expect(compactFromSdp(many)!.candidates).toHaveLength(6);
    expect((await encodeOffer(many, randomBytes(32), randomBytes(16))).length).toBeLessThan(300);
  });
});
