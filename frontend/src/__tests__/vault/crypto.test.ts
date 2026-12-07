import { describe, expect, it } from "vitest";
import { argon2idBytes, deriveKek, pbkdf2Bytes, validateKdfParams, type KdfParams } from "@/lib/vault/crypto/kdf";
import { fromB64, randomBytes, toB64, toHex, utf8, VaultCryptoError } from "@/lib/vault/crypto/bytes";
import {
  decryptRecord,
  decryptScoped,
  encryptRecord,
  encryptScoped,
  generateVaultKeyBytes,
  importVaultKey,
  unwrapBytes,
  wrapBytes,
} from "@/lib/vault/crypto/envelope";
import { formatRecoveryKey, generateRecoveryKey, parseRecoveryKey } from "@/lib/vault/crypto/recoveryKey";
import { validateHeader, validateExportFile } from "@/lib/vault/crypto/format";
import {
  changeMasterPassword,
  createVault,
  rotateRecoveryKey,
  unlockWithPassword,
  unlockWithRecoveryKey,
  verifyMasterPassword,
} from "@/lib/vault/core";

/** Minimum-cost params so the suite stays fast; production uses calibrateKdf(). */
const FAST_KDF = (): KdfParams => ({ alg: "argon2id", m: 19_456, t: 2, p: 1, salt: toB64(randomBytes(16)) });

describe("KDF", () => {
  it("matches the Argon2id reference vector (phc-winner-argon2: password/somesalt, t=2, m=2^16, p=1)", async () => {
    const out = await argon2idBytes("password", utf8("somesalt"), { m: 65_536, t: 2, p: 1 });
    expect(toHex(out)).toBe("09316115d5cf24ed5a15a31a3ba326e5cf32edc24702987c02b6566f61913cf7");
  });

  it("matches the PBKDF2-HMAC-SHA256 vector from RFC 7914 §11", async () => {
    const out = await pbkdf2Bytes(utf8("passwd"), utf8("salt"), 1, 64);
    expect(toHex(out)).toBe(
      "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783"
    );
  });

  it("rejects weak or absurd parameters read from disk", () => {
    const salt = toB64(randomBytes(16));
    expect(() => validateKdfParams({ alg: "argon2id", m: 1024, t: 1, p: 1, salt })).toThrow(VaultCryptoError);
    expect(() => validateKdfParams({ alg: "argon2id", m: 4_000_000, t: 3, p: 1, salt })).toThrow(VaultCryptoError);
    expect(() => validateKdfParams({ alg: "pbkdf2-sha256", iterations: 1000, salt })).toThrow(VaultCryptoError);
    expect(() => validateKdfParams({ alg: "argon2id", m: 65_536, t: 3, p: 1, salt: toB64(randomBytes(4)) })).toThrow();
    expect(() => validateKdfParams({ alg: "scrypt", salt })).toThrow(VaultCryptoError);
  });

  it("derives the same key for NFC and NFD forms of the same password", async () => {
    const kdf = FAST_KDF();
    const kekA = await deriveKek("Café-sandi-2026", kdf);
    const kekB = await deriveKek("Café-sandi-2026", kdf);
    const wrapped = await wrapBytes(kekA, utf8("hello") as Uint8Array<ArrayBuffer>, "aad");
    await expect(unwrapBytes(kekB, wrapped, "aad")).resolves.toEqual(utf8("hello"));
  });
});

describe("Envelope", () => {
  it("round-trips a record", async () => {
    const vk = await importVaultKey(generateVaultKeyBytes());
    const rec = await encryptRecord(vk, "item-0001", 1, { secret: "s3cr3t", n: 42 });
    expect(rec.ct).not.toContain("s3cr3t");
    await expect(decryptRecord(vk, rec)).resolves.toEqual({ secret: "s3cr3t", n: 42 });
  });

  it("wipes the VK bytes after import", async () => {
    const bytes = generateVaultKeyBytes();
    await importVaultKey(bytes);
    expect(bytes.every((b) => b === 0)).toBe(true);
  });

  it("detects a flipped ciphertext byte", async () => {
    const vk = await importVaultKey(generateVaultKeyBytes());
    const rec = await encryptRecord(vk, "item-0001", 1, { a: 1 });
    const ct = fromB64(rec.ct);
    ct[3] ^= 0x01;
    await expect(decryptRecord(vk, { ...rec, ct: toB64(ct) })).rejects.toMatchObject({ code: "tampered" });
  });

  it("refuses records swapped between ids or rolled back to another rev", async () => {
    const vk = await importVaultKey(generateVaultKeyBytes());
    const a = await encryptRecord(vk, "item-aaaa", 3, { who: "a" });
    await expect(decryptRecord(vk, { ...a, id: "item-bbbb" })).rejects.toMatchObject({ code: "tampered" });
    await expect(decryptRecord(vk, { ...a, rev: 2 })).rejects.toMatchObject({ code: "tampered" });
  });

  it("refuses a record from a different vault", async () => {
    const vk1 = await importVaultKey(generateVaultKeyBytes());
    const vk2 = await importVaultKey(generateVaultKeyBytes());
    const rec = await encryptRecord(vk1, "item-0001", 1, { a: 1 });
    await expect(decryptRecord(vk2, rec)).rejects.toMatchObject({ code: "tampered" });
  });

  it("uses a fresh IV for every save", async () => {
    const vk = await importVaultKey(generateVaultKeyBytes());
    const a = await encryptRecord(vk, "item-0001", 1, { a: 1 });
    const b = await encryptRecord(vk, "item-0001", 1, { a: 1 });
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it("encrypts scoped values and binds them to their scope", async () => {
    const vk = await importVaultKey(generateVaultKeyBytes());
    const w = await encryptScoped(vk, "reminder-title", "Bayar pajak");
    await expect(decryptScoped(vk, "reminder-title", w)).resolves.toBe("Bayar pajak");
    await expect(decryptScoped(vk, "other", w)).rejects.toMatchObject({ code: "wrong_key" });
  });
});

describe("Recovery Key", () => {
  it("formats 160 bits as 8 groups of 4 and parses back, tolerating look-alikes", () => {
    const { bytes, display } = generateRecoveryKey();
    expect(display).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(parseRecoveryKey(display)).toEqual(bytes);
    expect(parseRecoveryKey(display.toLowerCase().replace(/-/g, " "))).toEqual(bytes);
    const zeros = formatRecoveryKey(new Uint8Array(20));
    expect(parseRecoveryKey(zeros.replace(/0/g, "O"))).toEqual(new Uint8Array(20));
  });

  it("rejects wrong lengths and invalid characters", () => {
    expect(() => parseRecoveryKey("ABCD-EFGH")).toThrow(VaultCryptoError);
    expect(() => parseRecoveryKey("U".repeat(32))).toThrow(VaultCryptoError);
  });
});

describe("Vault lifecycle", () => {
  it("creates, unlocks with password and recovery key, and rejects wrong secrets", async () => {
    const created = await createVault("correct horse battery", { kdf: FAST_KDF() });
    const header = validateHeader(JSON.parse(JSON.stringify(created.header)));
    const rec = await encryptRecord(created.vaultKey, "item-0001", 1, { pw: "x" });

    const viaPw = await unlockWithPassword(header, "correct horse battery");
    await expect(decryptRecord(viaPw, rec)).resolves.toEqual({ pw: "x" });
    const viaRecovery = await unlockWithRecoveryKey(header, created.recoveryKeyDisplay);
    await expect(decryptRecord(viaRecovery, rec)).resolves.toEqual({ pw: "x" });

    await expect(unlockWithPassword(header, "wrong horse battery")).rejects.toMatchObject({ code: "wrong_key" });
    await expect(unlockWithRecoveryKey(header, generateRecoveryKey().display)).rejects.toMatchObject({ code: "wrong_key" });
  });

  it("refuses short master passwords", async () => {
    await expect(createVault("short", { kdf: FAST_KDF() })).rejects.toThrow(/at least 10/);
  });

  it("binds KDF params to the password wrap (tampered params cannot unlock)", async () => {
    const created = await createVault("correct horse battery", { kdf: FAST_KDF() });
    const tampered = { ...created.header, kdf: { ...created.header.kdf, t: 3 } as KdfParams };
    await expect(unlockWithPassword(tampered, "correct horse battery")).rejects.toMatchObject({ code: "wrong_key" });
  });

  it("changes the password without re-encrypting records and keeps the Recovery Key valid", async () => {
    const created = await createVault("correct horse battery", { kdf: FAST_KDF() });
    const rec = await encryptRecord(created.vaultKey, "item-0001", 1, { pw: "x" });
    const { header } = await changeMasterPassword(
      created.header,
      { password: "correct horse battery" },
      "new password 2026!",
      { kdf: FAST_KDF() }
    );
    await expect(unlockWithPassword(header, "correct horse battery")).rejects.toMatchObject({ code: "wrong_key" });
    await expect(decryptRecord(await unlockWithPassword(header, "new password 2026!"), rec)).resolves.toEqual({ pw: "x" });
    await expect(decryptRecord(await unlockWithRecoveryKey(header, created.recoveryKeyDisplay), rec)).resolves.toEqual({ pw: "x" });
  });

  it("resets a forgotten password with the Recovery Key", async () => {
    const created = await createVault("correct horse battery", { kdf: FAST_KDF() });
    const { header } = await changeMasterPassword(
      created.header,
      { recoveryKey: created.recoveryKeyDisplay },
      "brand new password",
      { kdf: FAST_KDF() }
    );
    expect(await verifyMasterPassword(header, "brand new password")).toBe(true);
    expect(await verifyMasterPassword(header, "correct horse battery")).toBe(false);
  });

  it("rotates the Recovery Key and invalidates the old one", async () => {
    const created = await createVault("correct horse battery", { kdf: FAST_KDF() });
    const rotated = await rotateRecoveryKey(created.header, "correct horse battery");
    await expect(unlockWithRecoveryKey(rotated.header, created.recoveryKeyDisplay)).rejects.toMatchObject({ code: "wrong_key" });
    await expect(unlockWithRecoveryKey(rotated.header, rotated.recoveryKeyDisplay)).resolves.toBeTruthy();
  });
});

describe("Format validation", () => {
  it("rejects foreign files, newer versions and damaged records", async () => {
    const created = await createVault("correct horse battery", { kdf: FAST_KDF() });
    expect(() => validateHeader({ format: "other" })).toThrow(/not a FormaKnot vault/);
    expect(() => validateHeader({ ...created.header, version: 2 })).toThrow(VaultCryptoError);
    const rec = await encryptRecord(created.vaultKey, "item-0001", 1, {});
    const file = {
      format: "fkvault", version: 1, kind: "backup", exportedAt: new Date().toISOString(),
      header: created.header, items: [rec], tombstones: [],
    };
    expect(validateExportFile(JSON.parse(JSON.stringify(file))).items).toHaveLength(1);
    expect(() => validateExportFile({ ...file, items: [{ ...rec, iv: "not base64!" }] })).toThrow(/damaged/);
    expect(() => validateExportFile({ ...file, items: [{ ...rec, id: "../../x" }] })).toThrow(/damaged/);
  });
});
