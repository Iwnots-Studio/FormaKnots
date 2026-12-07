import { describe, expect, it } from "vitest";
import { deriveSalt } from "@/lib/sync/pairingKeys";
import { decodeAnswer, decodeOffer, encodeAnswer, encodeOffer } from "@/lib/sync/signaling";
import { randomBytes } from "@/lib/vault/crypto/bytes";

const SDP = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=group:BUNDLE 0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\nc=IN IP4 192.168.1.20\r\na=candidate:1 1 udp 2113937151 192.168.1.20 54321 typ host\r\n";

describe("signaling codes", () => {
  it("round-trips an offer with its secret and (derived) salt", async () => {
    const secret = randomBytes(16);
    const salt = await deriveSalt(secret);
    const code = await encodeOffer(SDP, secret);
    expect(code.startsWith("FK1.")).toBe(true);
    expect(code).toMatch(/^FK1\.[A-Za-z0-9_-]+$/); // QR/URL safe
    const back = await decodeOffer(`  ${code}\n`);
    expect(back.sdp).toBe(SDP);
    expect(Buffer.from(back.secret).equals(Buffer.from(secret))).toBe(true);
    expect(Buffer.from(back.salt).equals(Buffer.from(salt))).toBe(true);
    expect(back.legacy).toBe(true);
  });

  it("accepts an answer only with the matching secret", async () => {
    const secret = randomBytes(16);
    const code = await encodeAnswer(SDP, secret);
    expect(await decodeAnswer(code, secret)).toBe(SDP);
    await expect(decodeAnswer(code, randomBytes(16))).rejects.toMatchObject({ code: "integrity" });
  });

  it("rejects a tampered answer, wrong prefixes, garbage and oversized input", async () => {
    const secret = randomBytes(16);
    const code = await encodeAnswer(SDP, secret);
    const flipped = code.slice(0, -3) + (code.endsWith("AAA") ? "BBB" : "AAA");
    await expect(decodeAnswer(flipped, secret)).rejects.toMatchObject({ name: "SyncError" });
    await expect(decodeOffer(code)).rejects.toMatchObject({ code: "protocol" });
    await expect(decodeAnswer("hello", secret)).rejects.toMatchObject({ code: "protocol" });
    await expect(decodeOffer("FK1.!!!not-base64!!!")).rejects.toMatchObject({ name: "SyncError" });
    await expect(decodeOffer("FK1." + "A".repeat(20_000))).rejects.toMatchObject({ code: "protocol" });
  });

  it("keeps a realistic multi-candidate offer small enough for one QR code", async () => {
    const many = SDP + Array.from({ length: 6 }, (_, i) => `a=candidate:${i + 2} 1 udp 2113937150 fd00::${i + 1} ${50000 + i} typ host\r\n`).join("");
    const code = await encodeOffer(many, randomBytes(16));
    expect(code.length).toBeLessThan(1500);
  });
});
