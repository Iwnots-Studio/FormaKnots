import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { IdbVaultRepository } from "@/lib/vault/idbVaultRepository";
import { createVaultService } from "@/lib/vault/worker/vaultService";
import { randomBytes, toB64 } from "@/lib/vault/crypto/bytes";
import { QUICK_MAX_AGE_DAYS } from "@/lib/vault/core";

const PW = "correct horse battery";
let n = 0;
function setup() {
  const clock = { t: Date.parse("2026-12-07T08:00:00Z") };
  const repo = new IdbVaultRepository(`vault_quick_${++n}`);
  const svc = createVaultService(repo, {
    now: () => new Date(clock.t),
    kdf: () => ({ alg: "argon2id", m: 19_456, t: 2, p: 1, salt: toB64(randomBytes(16)) }),
  });
  return { svc, repo, clock };
}
const item = { kind: "note" as const, title: "N", body: "secret body", tags: [] as string[], favorite: false };

describe("quick unlock", () => {
  it("enrolls with the master password and unlocks without it", async () => {
    const { svc } = setup();
    await svc.create(PW);
    await svc.upsert(item);
    expect((await svc.quickStatus()).enrolled).toBe(false);
    const key = await svc.enrollQuick(PW);
    expect((await svc.quickStatus()).enrolled).toBe(true);
    svc.lock();
    const res = await svc.unlockWithQuick(key);
    expect(res.summaries).toHaveLength(1);
  });

  it("refuses enrollment with a wrong master password", async () => {
    const { svc } = setup();
    await svc.create(PW);
    await expect(svc.enrollQuick("not the password")).rejects.toMatchObject({ code: "wrong_key" });
    expect((await svc.quickStatus()).enrolled).toBe(false);
  });

  it("rejects a wrong quick key as quick_unavailable", async () => {
    const { svc } = setup();
    await svc.create(PW);
    await svc.enrollQuick(PW);
    svc.lock();
    await expect(svc.unlockWithQuick(toB64(randomBytes(32)))).rejects.toMatchObject({ code: "quick_unavailable" });
    await expect(svc.unlockWithQuick("AAAA")).rejects.toBeTruthy();
  });

  it("expires after the maximum age and requires the master password", async () => {
    const { svc, clock } = setup();
    await svc.create(PW);
    const key = await svc.enrollQuick(PW);
    svc.lock();
    clock.t += (QUICK_MAX_AGE_DAYS * 86_400_000) + 1000;
    expect((await svc.quickStatus()).expired).toBe(true);
    await expect(svc.unlockWithQuick(key)).rejects.toMatchObject({ code: "quick_unavailable" });
    await svc.unlock(PW); // password still works
  });

  it("revokes on request and when the master password changes", async () => {
    const { svc } = setup();
    await svc.create(PW);
    let key = await svc.enrollQuick(PW);
    await svc.revokeQuick();
    expect((await svc.quickStatus()).enrolled).toBe(false);
    svc.lock();
    await expect(svc.unlockWithQuick(key)).rejects.toMatchObject({ code: "quick_unavailable" });
    await svc.unlock(PW);
    key = await svc.enrollQuick(PW);
    await svc.changePassword({ password: PW }, "another long password");
    expect((await svc.quickStatus()).enrolled).toBe(false);
    svc.lock();
    await expect(svc.unlockWithQuick(key)).rejects.toMatchObject({ code: "quick_unavailable" });
  });

  it("never puts the quick wrap into an exported backup", async () => {
    const { svc } = setup();
    await svc.create(PW);
    await svc.enrollQuick(PW);
    const backup = JSON.parse(await svc.exportBackup());
    expect(backup.header.quick).toBeUndefined();
  });
});
