import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { openDB } from "idb";
import { IdbVaultRepository } from "@/lib/vault/idbVaultRepository";
import { createVaultService } from "@/lib/vault/worker/vaultService";
import { randomBytes, toB64 } from "@/lib/vault/crypto/bytes";
import { IdleLockTimer, type Clock } from "@/lib/vault/idleLock";
import { serializeError, isVaultMethod } from "@/lib/vault/worker/protocol";
import { base32Encode } from "@/lib/vault/crypto/totp";
import { utf8 } from "@/lib/vault/crypto/bytes";

const PW = "correct horse battery";
let dbCounter = 0;
function setup(clock = { t: Date.parse("2026-12-06T08:00:00Z") }) {
  const dbName = `vault_test_${++dbCounter}`;
  const repo = new IdbVaultRepository(dbName);
  const svc = createVaultService(repo, {
    now: () => new Date(clock.t),
    kdf: () => ({ alg: "argon2id", m: 19_456, t: 2, p: 1, salt: toB64(randomBytes(16)) }),
  });
  return { svc, repo, dbName, clock };
}

async function dumpDb(dbName: string): Promise<string> {
  const db = await openDB(dbName);
  const out: Record<string, unknown[]> = {};
  for (const store of Array.from(db.objectStoreNames)) out[store] = await db.getAll(store);
  db.close();
  return JSON.stringify(out);
}

const login = (title: string, password: string) => ({
  kind: "login" as const,
  title,
  username: "haidar",
  password,
  urls: ["https://github.com"],
  tags: [] as string[],
  favorite: false,
});

describe("vault service", () => {
  it("creates, locks and unlocks; list never contains secrets", async () => {
    const { svc } = setup();
    expect(await svc.status()).toEqual({ exists: false, unlocked: false });
    const created = await svc.create(PW);
    expect(created.recoveryKey).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){7}$/);
    const s = await svc.upsert(login("GitHub", "gh-Secret-Value-123"));
    svc.lock();
    expect(() => svc.list()).toThrow(/locked/);
    expect(() => svc.getSecret(s.id, "password")).toThrow(/locked/);
    await expect(svc.unlock("wrong password!!")).rejects.toMatchObject({ code: "wrong_key" });
    const unlocked = await svc.unlock(PW);
    expect(JSON.stringify(unlocked.summaries)).not.toContain("gh-Secret-Value-123");
    expect(svc.getSecret(s.id, "password")).toBe("gh-Secret-Value-123");
  });

  it("refuses to create a second vault", async () => {
    const { svc } = setup();
    await svc.create(PW);
    await expect(svc.create(PW)).rejects.toMatchObject({ code: "exists" });
  });

  it("CANARY: no plaintext secret, title, username or URL ever reaches IndexedDB", async () => {
    const { svc, dbName } = setup();
    await svc.create(PW);
    await svc.upsert({ ...login("CANARY-TITLE-7f3a", "CANARY-PASSWORD-7f3a"), username: "CANARY-USER-7f3a", urls: ["https://canary-7f3a.example"] });
    await svc.upsert({ kind: "apiKey", title: "k", provider: "OpenAI", secret: "sk-proj-CANARY-KEY-7f3a-000000000000", environment: "prod", tags: ["CANARY-TAG-7f3a"], favorite: false });
    await svc.upsert({ kind: "note", title: "n", body: "CANARY-NOTE-7f3a", tags: [], favorite: false });
    const dump = await dumpDb(dbName);
    expect(dump).not.toMatch(/7f3a/);
    expect(dump).not.toMatch(/OpenAI|haidar|github/i);
  });

  it("bumps rev on update, tombstones deletes, and survives reload", async () => {
    const { svc, repo } = setup();
    await svc.create(PW);
    const a = await svc.upsert(login("A", "pw-one-111111"));
    await svc.upsert({ ...login("A renamed", "pw-one-111111"), id: a.id });
    expect((await repo.listRecords())[0].rev).toBe(2);
    await svc.remove(a.id);
    expect(await repo.listRecords()).toHaveLength(0);
    expect((await repo.listTombstones())[0].id).toBe(a.id);
    svc.lock();
    expect((await svc.unlock(PW)).summaries).toHaveLength(0);
  });

  it("reports corrupt records instead of failing the whole unlock", async () => {
    const { svc, repo } = setup();
    await svc.create(PW);
    const a = await svc.upsert(login("A", "x-1234567890"));
    await svc.upsert(login("B", "y-1234567890"));
    const rec = (await repo.listRecords()).find((r) => r.id === a.id)!;
    await repo.putRecord({ ...rec, rev: rec.rev + 5 }); // rollback/tamper → AAD mismatch
    svc.lock();
    const r = await svc.unlock(PW);
    expect(r.corruptIds).toEqual([a.id]);
    expect(r.summaries.map((s) => s.title)).toEqual(["B"]);
  });

  it("computes TOTP codes in the worker", async () => {
    const clock = { t: 59_000 };
    const { svc } = setup(clock);
    await svc.create(PW);
    const secret = base32Encode(utf8("12345678901234567890"));
    const s = await svc.upsert({ ...login("2FA", "pw-123456789"), totp: { secret, digits: 8, period: 30, algorithm: "SHA1" } });
    expect(s.hasTotp).toBe(true);
    expect(await svc.totp(s.id)).toEqual({ code: "94287082", secondsRemaining: 1, period: 30 });
  });

  it("marks API keys rotated and feeds the audit", async () => {
    const clock = { t: Date.parse("2026-12-06T00:00:00Z") };
    const { svc } = setup(clock);
    await svc.create(PW);
    const k = await svc.upsert({ kind: "apiKey", title: "OpenAI", provider: "OpenAI", secret: "sk-proj-abcdefghijklmnopqrstu", environment: "prod", rotateEveryDays: 30, tags: [], favorite: false });
    clock.t += 29 * 86_400_000;
    expect(svc.audit().map((f) => f.type)).toContain("api_key_rotation_due");
    await svc.markRotated(k.id);
    expect(svc.audit().map((f) => f.type)).not.toContain("api_key_rotation_due");
  });

  it("changes password and keeps items", async () => {
    const { svc } = setup();
    const { recoveryKey } = await svc.create(PW);
    await svc.upsert(login("A", "pw-aaaaaaaaaa"));
    await svc.changePassword({ password: PW }, "a whole new password");
    svc.lock();
    await expect(svc.unlock(PW)).rejects.toMatchObject({ code: "wrong_key" });
    expect((await svc.unlock("a whole new password")).summaries).toHaveLength(1);
    svc.lock();
    expect((await svc.unlockWithRecovery(recoveryKey)).summaries).toHaveLength(1);
  });

  it("resets a forgotten password atomically with the Recovery Key", async () => {
    const { svc } = setup();
    const { recoveryKey } = await svc.create(PW);
    await svc.upsert(login("A", "pw-aaaaaaaaaa"));
    svc.lock();
    await expect(svc.resetPasswordWithRecovery("0000-0000-0000-0000-0000-0000-0000-0000", "x new password x")).rejects.toMatchObject({ code: "wrong_key" });
    const r = await svc.resetPasswordWithRecovery(recoveryKey, "x new password x");
    expect(r.summaries).toHaveLength(1);
    svc.lock();
    await expect(svc.unlock(PW)).rejects.toMatchObject({ code: "wrong_key" });
    expect((await svc.unlock("x new password x")).summaries).toHaveLength(1);
  });

  it("exports an encrypted backup and merges it into another vault", async () => {
    const src = setup();
    await src.svc.create(PW);
    await src.svc.upsert(login("GitHub", "gh-pw-123456789"));
    await src.svc.upsert({ kind: "note", title: "Wifi", body: "secret-wifi", tags: [], favorite: false });
    const backup = await src.svc.exportBackup();
    expect(backup).not.toContain("gh-pw-123456789");

    const dst = setup();
    await dst.svc.create("another password!!");
    await expect(dst.svc.importBackup(backup, "wrong password!!")).rejects.toMatchObject({ code: "wrong_key" });
    const report = await dst.svc.importBackup(backup, PW);
    expect(report).toMatchObject({ added: 2, updated: 0, deleted: 0 });
    const again = await dst.svc.importBackup(backup, PW);
    expect(again).toMatchObject({ added: 0, updated: 0 });
    const gh = dst.svc.list().find((s) => s.title === "GitHub")!;
    expect(dst.svc.getSecret(gh.id, "password")).toBe("gh-pw-123456789");
  });

  it("imports CSV and exports CSV/.env only after re-auth", async () => {
    const { svc } = setup();
    await svc.create(PW);
    const r = await svc.importCsv("name,url,username,password,note\nGitHub,https://github.com,me,pw,\n");
    expect(r).toMatchObject({ added: 1, format: "chrome" });
    await svc.upsert({ kind: "apiKey", title: "openai prod", provider: "OpenAI", secret: 'sk-"quoted"$HOME', environment: "prod", tags: [], favorite: false, envVarName: "OPENAI_API_KEY" });
    await expect(svc.exportPlain("nope nope nope", "csv")).rejects.toMatchObject({ code: "wrong_password" });
    expect(await svc.exportPlain(PW, "csv")).toBe("name,url,username,password,note\nGitHub,https://github.com,me,pw,\n");
    expect(await svc.exportPlain(PW, "env")).toContain('OPENAI_API_KEY="sk-\\"quoted\\"\\$HOME"');
  });

  it("CSV import skips logins that already exist, and duplicates inside one file", async () => {
    const { svc } = setup();
    await svc.create(PW);
    const csv = "name,url,username,password,note\nGitHub,https://www.github.com/login,Me,pw-1,\nGitHub 2,https://github.com,me,pw-1,\nGitHub other pw,https://github.com,me,pw-2,\n";
    const first = await svc.importCsv(csv);
    expect([first.added, first.skipped.length]).toEqual([2, 1]);
    const second = await svc.importCsv(csv);
    expect([second.added, second.skipped.length]).toEqual([0, 3]);
    expect(svc.list()).toHaveLength(2);
  });

  it("destroy requires the password and wipes everything", async () => {
    const { svc, dbName } = setup();
    await svc.create(PW);
    await svc.upsert(login("A", "pw-aaaaaaaaaa"));
    await expect(svc.destroy("wrong password!!")).rejects.toMatchObject({ code: "wrong_password" });
    await svc.destroy(PW);
    expect(await svc.status()).toEqual({ exists: false, unlocked: false });
    expect(await dumpDb(dbName)).toBe(JSON.stringify({ items: [], meta: [], tombstones: [] }));
  });
});

describe("protocol", () => {
  it("whitelists methods and never leaks internal error details", () => {
    expect(isVaultMethod("unlock")).toBe(true);
    expect(isVaultMethod("constructor")).toBe(false);
    expect(isVaultMethod("__proto__")).toBe(false);
    const weird = new TypeError("secret fragment sk-123");
    expect(serializeError(weird)).toEqual({ code: "internal", message: "Unexpected vault error." });
  });
});

describe("IdleLockTimer", () => {
  function fakeClock() {
    let t = 0;
    const timers: Array<{ at: number; fn: () => void; id: number }> = [];
    let id = 0;
    const clock: Clock = {
      now: () => t,
      setTimeout: (fn, ms) => {
        timers.push({ at: t + ms, fn, id: ++id });
        return id;
      },
      clearTimeout: (h) => {
        const i = timers.findIndex((x) => x.id === h);
        if (i >= 0) timers.splice(i, 1);
      },
    };
    const advance = (ms: number) => {
      t += ms;
      for (const x of [...timers].filter((x) => x.at <= t)) {
        timers.splice(timers.indexOf(x), 1);
        x.fn();
      }
    };
    return { clock, advance };
  }

  it("locks after the idle timeout and resets on activity", () => {
    const { clock, advance } = fakeClock();
    const onLock = vi.fn();
    const timer = new IdleLockTimer(300_000, onLock, clock);
    timer.touch();
    advance(299_000);
    timer.touch();
    advance(299_000);
    expect(onLock).not.toHaveBeenCalled();
    expect(timer.remainingMs()).toBe(1_000);
    advance(1_000);
    expect(onLock).toHaveBeenCalledTimes(1);
    expect(timer.remainingMs()).toBeNull();
  });

  it("lockWithin shortens but never extends the deadline", () => {
    const { clock, advance } = fakeClock();
    const onLock = vi.fn();
    const timer = new IdleLockTimer(300_000, onLock, clock);
    timer.touch();
    timer.lockWithin(60_000);
    expect(timer.remainingMs()).toBe(60_000);
    timer.lockWithin(500_000);
    expect(timer.remainingMs()).toBe(60_000);
    advance(60_000);
    expect(onLock).toHaveBeenCalledTimes(1);
  });
});
