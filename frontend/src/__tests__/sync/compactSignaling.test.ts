import { describe, expect, it } from "vitest";
import { compactFromSdp, decodeCompactBody, encodeCompactBody, sdpFromCompact } from "@/lib/sync/compactSdp";
import { deriveSalt, hasIceCredentials, iceCredentials, withIceCredentials } from "@/lib/sync/pairingKeys";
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

const withCandidates = (lines: string[]) => OFFER.replace(/a=candidate:.*\r\n/, `${lines.join("\r\n")}\r\n`);
const LAN = withCandidates([
  "a=candidate:1 1 udp 2122260223 192.168.1.20 54321 typ host generation 0",
  "a=candidate:2 1 udp 2122194687 172.20.0.1 54322 typ host generation 0",
  "a=candidate:3 1 udp 1685987071 2001:db8::1a2b:3c4d 54323 typ host generation 0",
  "a=candidate:4 1 udp 2113937151 dd5ab120-26be-4a12-a6f0-0fea4e06bf87.local 54324 typ host generation 0",
]);

const fields = (sdp: string) => {
  const c = compactFromSdp(sdp)!;
  return JSON.stringify({ u: c.ufrag, p: c.pwd, f: Array.from(c.fingerprint), c: c.candidates.map((x) => [x.kind, Array.from(x.addr), x.port]) });
};
const sameBytes = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));

describe("compact signaling codes (FK5 / FK6)", () => {
  it("stays small even when the browser's own credentials have to travel in the code", async () => {
    const secret = randomBytes(16);
    const offer = await encodeOffer(OFFER, secret);
    const reply = await encodeAnswer(ANSWER, secret);
    expect(offer.startsWith("FK5.")).toBe(true);
    expect(reply.startsWith("FK6.")).toBe(true);
    expect(offer).toMatch(/^FK5\.[A-Za-z0-9_-]+$/);
    expect(offer.length).toBeLessThan(150); // first compact generation: ~170; original deflated SDP: ~600
    expect(reply.length).toBeLessThan(135);
  });

  it("leaves the ICE credentials out when both sides can derive them (mDNS candidate)", async () => {
    const secret = randomBytes(16);
    const host = await iceCredentials(secret, "host");
    const joiner = await iceCredentials(secret, "joiner");
    const offerSdp = withIceCredentials(OFFER, host);
    const answerSdp = withIceCredentials(ANSWER, joiner);
    const offer = await encodeOffer(offerSdp, secret);
    const reply = await encodeAnswer(answerSdp, secret);
    expect(offer.length).toBeLessThanOrEqual(100);
    expect(reply.length).toBeLessThanOrEqual(86);
    const o = await decodeOffer(offer);
    expect(o.sdp).toContain(`a=ice-ufrag:${host.ufrag}`);
    expect(o.sdp).toContain(`a=ice-pwd:${host.pwd}`);
    expect(await decodeAnswer(reply, secret)).toContain(`a=ice-pwd:${joiner.pwd}`);
  });

  it("is under 90 characters for a normal LAN device with real IPv4 addresses", async () => {
    const secret = randomBytes(16);
    const one = withCandidates(["a=candidate:1 1 udp 2122260223 192.168.1.20 54321 typ host generation 0"]);
    const offer = await encodeOffer(withIceCredentials(one, await iceCredentials(secret, "host")), secret);
    const reply = await encodeAnswer(withIceCredentials(one.replace("actpass", "active"), await iceCredentials(secret, "joiner")), secret);
    expect(offer.length).toBeLessThan(90);
    expect(reply.length).toBeLessThan(80);
  });

  it("keeps explicit credentials when they are not the derived ones, and tells the two cases apart", async () => {
    const secret = randomBytes(16);
    const explicit = await encodeOffer(OFFER, secret);
    const derived = await encodeOffer(withIceCredentials(OFFER, await iceCredentials(secret, "host")), secret);
    expect(derived.length).toBeLessThan(explicit.length - 25);
    expect((await decodeOffer(explicit)).sdp).toContain("a=ice-ufrag:2c3T");
    // The host's credentials are never accepted as the joiner's (each side has its own labels).
    const swapped = withIceCredentials(ANSWER, await iceCredentials(secret, "host"));
    const reply = await encodeAnswer(swapped, secret);
    expect(await decodeAnswer(reply, secret)).toContain(`a=ice-ufrag:${(await iceCredentials(secret, "host")).ufrag}`);
    expect(hasIceCredentials(await decodeAnswer(reply, secret), await iceCredentials(secret, "joiner"))).toBe(false);
  });

  it("derives different, valid ICE credentials for the two sides and a stable salt", async () => {
    const secret = randomBytes(16);
    const h = await iceCredentials(secret, "host");
    const j = await iceCredentials(secret, "joiner");
    expect(h).toEqual(await iceCredentials(secret, "host"));
    expect(h.ufrag).not.toBe(j.ufrag);
    expect(h.pwd).not.toBe(j.pwd);
    expect(h.ufrag).toMatch(/^[A-Za-z0-9+/]{8}$/);
    expect(h.pwd).toMatch(/^[A-Za-z0-9+/]{24}$/);
    expect((await iceCredentials(randomBytes(16), "host")).pwd).not.toBe(h.pwd);
    expect(sameBytes(await deriveSalt(secret), await deriveSalt(secret))).toBe(true);
    expect(sameBytes(await deriveSalt(secret), await deriveSalt(randomBytes(16)))).toBe(false);
    expect((await deriveSalt(secret)).length).toBe(16);
  });

  it("rebuilds an SDP that carries exactly the same essentials (offer and answer)", async () => {
    const secret = randomBytes(16);
    const o = await decodeOffer(await encodeOffer(OFFER, secret));
    expect(fields(o.sdp)).toBe(fields(OFFER));
    expect(o.sdp).toContain("a=setup:actpass");
    expect(o.legacy).toBe(false);
    expect(sameBytes(o.secret, secret)).toBe(true);
    expect(sameBytes(o.salt, await deriveSalt(secret))).toBe(true);
    const a = await decodeAnswer(await encodeAnswer(ANSWER, secret), secret);
    expect(fields(a)).toBe(fields(ANSWER));
    expect(a).toContain("a=setup:active");
    expect(a).toContain("a=ice-pwd:EmA/0h/Kedezzo0oOhZs+qPi");
  });

  it("sends only real IPv4 addresses when there are some, and falls back to mDNS, then IPv6", () => {
    const c = compactFromSdp(LAN)!;
    expect(c.candidates.map((x) => x.kind)).toEqual(["ipv4", "ipv4"]); // mDNS alias and IPv6 are redundant here
    const sdp = sdpFromCompact(decodeCompactBody(encodeCompactBody(c))!, "offer");
    expect(sdp).toContain(" 192.168.1.20 54321 typ host");
    expect(sdp).toContain(" 172.20.0.1 54322 typ host");
    expect(sdp).not.toContain("2001:db8");

    const mdnsOnly = compactFromSdp(withCandidates(["a=candidate:4 1 udp 2113937151 dd5ab120-26be-4a12-a6f0-0fea4e06bf87.local 54324 typ host"]))!;
    expect(mdnsOnly.candidates.map((x) => x.kind)).toEqual(["mdns"]);

    const v6Only = compactFromSdp(withCandidates(["a=candidate:3 1 udp 1685987071 2001:db8::1a2b:3c4d 54323 typ host generation 0"]))!;
    expect(v6Only.candidates.map((x) => x.kind)).toEqual(["ipv6"]);
    expect(sdpFromCompact(decodeCompactBody(encodeCompactBody(v6Only))!, "offer")).toContain(" 2001:db8:0:0:0:0:1a2b:3c4d 54323 typ host");
  });

  it("drops loopback, link-local and unspecified addresses that no other device could reach", () => {
    const sdp = withCandidates([
      "a=candidate:1 1 udp 2122260223 127.0.0.1 54321 typ host generation 0",
      "a=candidate:2 1 udp 2122260223 169.254.10.20 54322 typ host generation 0",
      "a=candidate:3 1 udp 2122260223 10.0.0.7 54323 typ host generation 0",
    ]);
    expect(compactFromSdp(sdp)!.candidates.map((x) => Array.from(x.addr).join("."))).toEqual(["10.0.0.7"]);
    const v6 = withCandidates([
      "a=candidate:1 1 udp 2122260223 fe80::1234:5678:9abc:def0 54321 typ host generation 0",
      "a=candidate:2 1 udp 2122260223 ::1 54322 typ host generation 0",
    ]);
    expect(compactFromSdp(v6)).toBeNull(); // nothing usable: the caller falls back to the original code format
  });

  it("stores credentials that are not plain base64 verbatim", () => {
    const odd = OFFER.replace("4AEOLKo6YwbtCfbiOlNmGaCy", "abc.def-ghi_jkl12").replace("2c3T", "x1");
    const c = compactFromSdp(odd)!;
    expect(sdpFromCompact(decodeCompactBody(encodeCompactBody(c))!, "offer")).toContain("a=ice-pwd:abc.def-ghi_jkl12");
    expect(sdpFromCompact(decodeCompactBody(encodeCompactBody(c))!, "offer")).toContain("a=ice-ufrag:x1");
  });

  it("refuses a reply built for a different pairing or tampered with", async () => {
    const secret = randomBytes(16);
    const code = await encodeAnswer(ANSWER, secret);
    await expect(decodeAnswer(code, randomBytes(16))).rejects.toMatchObject({ code: "integrity" });
    const body = code.slice(4);
    const flipped = `FK6.${body.slice(0, 10)}${body[10] === "A" ? "B" : "A"}${body.slice(11)}`;
    await expect(decodeAnswer(flipped, secret)).rejects.toMatchObject({ code: "integrity" });
    // Flipping a bit of the tag itself is caught too.
    const tagFlipped = `FK6.${body.slice(0, -2)}${body.endsWith("AA") ? "BB" : "AA"}`;
    await expect(decodeAnswer(tagFlipped, secret)).rejects.toMatchObject({ code: "integrity" });
    await expect(decodeAnswer("FK6.", secret)).rejects.toMatchObject({ name: "SyncError" });
    await expect(decodeAnswer(`FK6.${"A".repeat(5)}`, secret)).rejects.toMatchObject({ name: "SyncError" });
  });

  it("rejects truncated, padded or hostile offers without throwing anything else", async () => {
    const code = await encodeOffer(OFFER, randomBytes(16));
    for (const bad of [code.slice(0, 30), code.slice(0, -4), `${code}AAAA`, "FK5.", "FK5.!!!", `FK5.${"A".repeat(20_000)}`]) {
      await expect(decodeOffer(bad)).rejects.toMatchObject({ name: "SyncError" });
    }
  });

  it("does not read the unreleased FK3/FK4 development format", async () => {
    await expect(decodeOffer("FK3.AAAA")).rejects.toMatchObject({ code: "protocol" });
    await expect(decodeAnswer("FK4.AAAA", randomBytes(16))).rejects.toMatchObject({ code: "protocol" });
  });

  it("refuses a secret of the wrong length instead of producing a weak code", async () => {
    await expect(encodeOffer(OFFER, randomBytes(8))).rejects.toMatchObject({ name: "SyncError" });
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

  it("rejects malformed bodies: no candidates, derived flag with leftovers, wrong lengths", () => {
    const c = compactFromSdp(withIceCredentials(OFFER, { ufrag: "AAAAAAAA", pwd: "A".repeat(24) }))!;
    const derived = encodeCompactBody({ ...c, ufrag: null, pwd: null });
    expect(derived.length).toBe(1 + 32 + 19); // flags + fingerprint + one mDNS candidate
    expect(decodeCompactBody(derived)).toMatchObject({ ufrag: null, pwd: null });
    expect(decodeCompactBody(Uint8Array.from([...derived, 0]))).toBeNull();
    expect(decodeCompactBody(derived.slice(0, -1))).toBeNull();
    const none = Uint8Array.from(derived);
    none[0] = 4; // derived, zero candidates
    expect(decodeCompactBody(none)).toBeNull();
    expect(() => encodeCompactBody({ ...c, ufrag: null })).toThrow();
  });

  it("answers an original-format (FK1) offer from a v0.3.0 device with an original-format (FK2) reply", async () => {
    const secret = randomBytes(32);
    const salt = randomBytes(16);
    const json = JSON.stringify({ v: 1, sdp: OFFER, s: Buffer.from(secret).toString("base64url"), salt: Buffer.from(salt).toString("base64url") });
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    const fk1 = `FK1.${Buffer.from(await new Response(stream).arrayBuffer()).toString("base64url")}`;
    const o = await decodeOffer(fk1);
    expect(o.legacy).toBe(true);
    expect(sameBytes(o.secret, secret)).toBe(true);
    expect(sameBytes(o.salt, salt)).toBe(true);
    const reply = await encodeAnswer(ANSWER, o.secret, { legacy: o.legacy });
    expect(reply.startsWith("FK2.")).toBe(true); // an old host cannot read FK6
    expect(await decodeAnswer(reply, secret)).toBe(ANSWER);
  });

  it("falls back to the original code for an SDP without a fingerprint, and still reads those codes", async () => {
    const sdp = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\nc=IN IP4 192.168.1.20\r\n";
    const secret = randomBytes(16);
    const old = await encodeOffer(sdp, secret);
    expect(old.startsWith("FK1.")).toBe(true);
    const back = await decodeOffer(old);
    expect(back.sdp).toBe(sdp);
    expect(sameBytes(back.salt, await deriveSalt(secret))).toBe(true); // both sides still agree on the salt
    expect(await decodeAnswer(await encodeAnswer(sdp, secret), secret)).toBe(sdp);
  });

  it("keeps a worst-case multi-adapter offer small enough for one QR code", async () => {
    const many = withCandidates(Array.from({ length: 10 }, (_, i) => `a=candidate:${i} 1 udp 2113937151 10.0.${i}.5 5000${i} typ host generation 0`));
    expect(compactFromSdp(many)!.candidates).toHaveLength(6);
    expect((await encodeOffer(many, randomBytes(16))).length).toBeLessThan(250);
  });
});
