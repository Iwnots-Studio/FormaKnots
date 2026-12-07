import { describe, expect, it } from "vitest";
import { base32Encode, generateTotp, parseTotpInput, totpAt, base32Decode } from "@/lib/vault/crypto/totp";
import { utf8 } from "@/lib/vault/crypto/bytes";

// RFC 6238 Appendix B (8 digits, 30 s step). Seeds are the ASCII strings below.
const SEED = {
  SHA1: "12345678901234567890",
  SHA256: "12345678901234567890123456789012",
  SHA512: "1234567890123456789012345678901234567890123456789012345678901234",
} as const;
const VECTORS: Array<[number, string, string, string]> = [
  [59, "94287082", "46119246", "90693936"],
  [1111111109, "07081804", "68084774", "25091201"],
  [1111111111, "14050471", "67062674", "99943326"],
  [1234567890, "89005924", "91819424", "93441116"],
  [2000000000, "69279037", "90698825", "38618901"],
  [20000000000, "65353130", "77737706", "47863826"],
];

describe("TOTP (RFC 6238)", () => {
  it.each(VECTORS)("t=%i", async (t, sha1, sha256, sha512) => {
    const opts = { digits: 8, period: 30 } as const;
    expect(await totpAt(utf8(SEED.SHA1), t, { ...opts, algorithm: "SHA1" })).toBe(sha1);
    expect(await totpAt(utf8(SEED.SHA256), t, { ...opts, algorithm: "SHA256" })).toBe(sha256);
    expect(await totpAt(utf8(SEED.SHA512), t, { ...opts, algorithm: "SHA512" })).toBe(sha512);
  });

  it("round-trips Base32 and reports seconds remaining", async () => {
    const secret = base32Encode(utf8(SEED.SHA1));
    expect(base32Decode(secret)).toEqual(utf8(SEED.SHA1));
    const r = await generateTotp({ secret, digits: 8, period: 30, algorithm: "SHA1" }, 59_000);
    expect(r).toEqual({ code: "94287082", secondsRemaining: 1 });
  });

  it("parses otpauth:// links and bare secrets", () => {
    const secret = base32Encode(utf8(SEED.SHA1));
    const parsed = parseTotpInput(`otpauth://totp/GitHub:haidar%40iwnots.com?secret=${secret}&issuer=GitHub&digits=6&period=30`);
    expect(parsed).toMatchObject({ issuer: "GitHub", account: "haidar@iwnots.com", config: { digits: 6, period: 30, algorithm: "SHA1" } });
    expect(parseTotpInput(secret.toLowerCase()).config.secret).toBe(secret);
    expect(() => parseTotpInput("otpauth://hotp/x?secret=" + secret)).toThrow(/TOTP/);
    expect(() => parseTotpInput("not-base32-!!")).toThrow(/Base32/);
    expect(() => parseTotpInput("ABCDEFGH")).toThrow(/too short/);
  });
});
