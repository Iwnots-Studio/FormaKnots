import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { planWant, remoteWins } from "@/lib/sync/merge";
import { confirmationCode, secureTransport } from "@/lib/sync/secureChannel";
import { runSync } from "@/lib/sync/protocol";
import { memoryPipe } from "@/lib/sync/testing";
import { SyncError, type DomainAdapter, type ManifestEntry, type SyncItem, type Transport } from "@/lib/sync/types";
import { createRemindersAdapter } from "@/lib/sync/adapters/reminders";
import { createVaultAdapter } from "@/lib/sync/adapters/vault";
import type { TombstoneStore } from "@/lib/sync/tombstones";
import type { ReminderRepository } from "@/lib/reminders/idbReminderRepository";
import type { Reminder } from "@/lib/reminders/domain/types";
import { IdbVaultRepository } from "@/lib/vault/idbVaultRepository";
import { createVaultService } from "@/lib/vault/worker/vaultService";
import { randomBytes, toB64 } from "@/lib/vault/crypto/bytes";

const T = (n: number) => new Date(Date.UTC(2026, 11, 7, 8, 0, n)).toISOString();

describe("merge rules", () => {
  it("newer wins, older loses, equal live items are identical", () => {
    expect(remoteWins({ id: "a", ts: T(1) }, { id: "a", ts: T(2) })).toBe(true);
    expect(remoteWins({ id: "a", ts: T(2) }, { id: "a", ts: T(1) })).toBe(false);
    expect(remoteWins({ id: "a", ts: T(2) }, { id: "a", ts: T(2) })).toBe(false);
  });
  it("a tombstone beats a live item at the same instant, never the reverse", () => {
    expect(remoteWins({ id: "a", ts: T(2) }, { id: "a", ts: T(2), del: true })).toBe(true);
    expect(remoteWins({ id: "a", ts: T(2), del: true }, { id: "a", ts: T(2) })).toBe(false);
  });
  it("wants unknown ids, ignores garbage timestamps", () => {
    expect(planWant([], [{ id: "x", ts: T(1) }])).toEqual(["x"]);
    expect(planWant([{ id: "x", ts: T(1) }], [{ id: "x", ts: "not a date" }])).toEqual([]);
  });
});

describe("secure channel", () => {
  const secret = randomBytes(32);
  const salt = randomBytes(16);

  it("round-trips frames and both sides show the same confirmation code", async () => {
    const [a, b] = memoryPipe();
    const ha = await secureTransport(a, secret, salt, "host");
    const hb = await secureTransport(b, secret, salt, "joiner");
    await ha.send(new Uint8Array([1, 2, 3]));
    expect(Array.from((await hb.recv())!)).toEqual([1, 2, 3]);
    await hb.send(new Uint8Array([9]));
    expect(Array.from((await ha.recv())!)).toEqual([9]);
    expect(await confirmationCode(secret, salt)).toMatch(/^\d{6}$/);
    expect(await confirmationCode(secret, salt)).toBe(await confirmationCode(secret, salt));
  });

  it("rejects a replayed frame and a tampered frame", async () => {
    const wire: Uint8Array[] = [];
    const tap: Transport = { send: async (f) => void wire.push(f.slice()), recv: async () => null, close() {} };
    const ha = await secureTransport(tap, secret, salt, "host");
    await ha.send(new Uint8Array([7, 7]));
    const frame = wire[0];

    const feed = (frames: Uint8Array[]): Transport => ({ send: async () => {}, recv: async () => frames.shift() ?? null, close() {} });
    const hb = await secureTransport(feed([frame, frame]), secret, salt, "joiner");
    expect(Array.from((await hb.recv())!)).toEqual([7, 7]);
    await expect(hb.recv()).rejects.toMatchObject({ code: "integrity" });

    const bad = frame.slice();
    bad[bad.length - 1] ^= 1;
    const hc = await secureTransport(feed([bad]), secret, salt, "joiner");
    await expect(hc.recv()).rejects.toBeInstanceOf(SyncError);
  });

  it("fragments and reassembles frames far larger than one wire message", async () => {
    const [a, b] = memoryPipe();
    const sizes: number[] = [];
    const spy: Transport = { send: async (f) => { sizes.push(f.length); await a.send(f); }, recv: () => a.recv(), close: () => a.close() };
    const ha = await secureTransport(spy, secret, salt, "host");
    const hb = await secureTransport(b, secret, salt, "joiner");
    const big = new Uint8Array(200_000);
    for (let o = 0; o < big.length; o += 32_768) crypto.getRandomValues(big.subarray(o, o + 32_768));
    await ha.send(big);
    await ha.send(new Uint8Array(0));
    expect(Buffer.from((await hb.recv())!).equals(Buffer.from(big))).toBe(true);
    expect((await hb.recv())!.length).toBe(0);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(16 * 1024);
  });

  it("a different secret cannot read the stream", async () => {
    const [a, b] = memoryPipe();
    const ha = await secureTransport(a, secret, salt, "host");
    const hb = await secureTransport(b, randomBytes(32), salt, "joiner");
    await ha.send(new Uint8Array([1]));
    await expect(hb.recv()).rejects.toMatchObject({ code: "integrity" });
  });
});

// ---- generic in-memory adapter for protocol tests -------------------------------------------------

function mapAdapter(domain: "settings", store: Map<string, SyncItem>, opts: { max?: number } = {}): DomainAdapter {
  return {
    domain,
    maxItemBytes: opts.max,
    async manifest() {
      return [...store.values()].map<ManifestEntry>((i) => ({ id: i.id, ts: i.ts, del: i.del || undefined }));
    },
    async read(id) {
      return store.get(id) ?? null;
    },
    async apply(item) {
      store.set(item.id, item);
      return "applied";
    },
  };
}
const live = (id: string, ts: string, bytes: Uint8Array): SyncItem => ({ id, ts, del: false, bytes });
const dead = (id: string, ts: string): SyncItem => ({ id, ts, del: true, bytes: new Uint8Array(0) });

async function connect(a: Partial<Record<"settings", DomainAdapter>>, b: Partial<Record<"settings", DomainAdapter>>) {
  const [pa, pb] = memoryPipe();
  const secret = randomBytes(32);
  const salt = randomBytes(16);
  const ta = await secureTransport(pa, secret, salt, "host");
  const tb = await secureTransport(pb, secret, salt, "joiner");
  return Promise.all([
    runSync(ta, { deviceName: "A", domains: ["settings"], adapters: a }),
    runSync(tb, { deviceName: "B", domains: ["settings"], adapters: b }),
  ]);
}

describe("sync protocol", () => {
  it("merges both directions, propagates deletions, and moves multi-chunk items intact", async () => {
    const big = new Uint8Array(100_000); // forces several 16 KiB chunks
    for (let o = 0; o < big.length; o += 32_768) crypto.getRandomValues(big.subarray(o, o + 32_768));
    const A = new Map<string, SyncItem>([
      ["only-a", live("only-a", T(1), new Uint8Array([1]))],
      ["both", live("both", T(5), new Uint8Array([5]))],
      ["big", live("big", T(2), big)],
      ["gone", dead("gone", T(9))],
    ]);
    const B = new Map<string, SyncItem>([
      ["only-b", live("only-b", T(1), new Uint8Array([2]))],
      ["both", live("both", T(3), new Uint8Array([3]))],
      ["gone", live("gone", T(4), new Uint8Array([4]))],
    ]);
    const [ra, rb] = await connect({ settings: mapAdapter("settings", A) }, { settings: mapAdapter("settings", B) });

    expect(rb.peerDevice).toBe("A");
    expect(ra.domains[0].blocked).toBeUndefined();
    expect(A.get("only-b")?.bytes[0]).toBe(2);
    expect(B.get("only-a")?.bytes[0]).toBe(1);
    expect(B.get("both")?.bytes[0]).toBe(5); // newer wins on B
    expect(A.get("both")?.bytes[0]).toBe(5); // and A keeps its own
    expect(Buffer.from(B.get("big")!.bytes).equals(Buffer.from(big))).toBe(true);
    expect(B.get("gone")?.del).toBe(true); // deletion reached B
    expect(A.get("gone")?.del).toBe(true);
  });

  it("an older tombstone does not delete a newer live item", async () => {
    const A = new Map([["x", dead("x", T(1))]]);
    const B = new Map([["x", live("x", T(8), new Uint8Array([8]))]]);
    await connect({ settings: mapAdapter("settings", A) }, { settings: mapAdapter("settings", B) });
    expect(A.get("x")?.del).toBe(false);
    expect(B.get("x")?.del).toBe(false);
  });

  it("is idempotent: a second run transfers nothing", async () => {
    const A = new Map([["a", live("a", T(1), new Uint8Array([1]))]]);
    const B = new Map<string, SyncItem>();
    await connect({ settings: mapAdapter("settings", A) }, { settings: mapAdapter("settings", B) });
    const [ra, rb] = await connect({ settings: mapAdapter("settings", A) }, { settings: mapAdapter("settings", B) });
    expect(ra.domains[0]).toMatchObject({ sent: 0, received: 0 });
    expect(rb.domains[0]).toMatchObject({ sent: 0, received: 0 });
  });

  it("skips items above the size cap without failing the session", async () => {
    const A = new Map([["huge", live("huge", T(1), new Uint8Array(5000))]]);
    const B = new Map<string, SyncItem>();
    const [, rb] = await connect({ settings: mapAdapter("settings", A, { max: 1000 }) }, { settings: mapAdapter("settings", B, { max: 1000 }) });
    expect(B.has("huge")).toBe(false);
    expect(rb.domains[0].skipped).toBe(1);
  });

  it("refuses an item the peer was never asked for", async () => {
    const [pa, pb] = memoryPipe();
    const evil = (async () => {
      // A hostile peer: speaks HELLO/MANIFEST/WANT correctly, then sends an unrequested ITEM.
      const enc = (type: number, body: unknown) => {
        const p = new TextEncoder().encode(JSON.stringify(body));
        const f = new Uint8Array(1 + p.length);
        f[0] = type;
        f.set(p, 1);
        return f;
      };
      await pa.send(enc(1, { v: 1, device: "evil", domains: ["settings"] }));
      await pa.recv();
      await pa.send(enc(2, { domain: "settings", entries: [] }));
      await pa.recv();
      await pa.send(enc(3, { domain: "settings", ids: [], blocked: null }));
      await pa.recv(); // victim's DONE
      await pa.send(enc(4, { domain: "settings", id: "intruder", ts: T(1), del: false, size: 1 }));
    })();
    const store = new Map<string, SyncItem>();
    await expect(runSync(pb, { deviceName: "V", domains: ["settings"], adapters: { settings: mapAdapter("settings", store) } })).rejects.toMatchObject({ code: "protocol" });
    await evil;
    expect(store.size).toBe(0);
  });

  it("only syncs domains both sides enabled", async () => {
    const A = new Map([["a", live("a", T(1), new Uint8Array([1]))]]);
    const B = new Map<string, SyncItem>();
    const [pa, pb] = memoryPipe();
    const [ra] = await Promise.all([
      runSync(pa, { deviceName: "A", domains: ["settings"], adapters: { settings: mapAdapter("settings", A) } }),
      runSync(pb, { deviceName: "B", domains: [], adapters: { settings: mapAdapter("settings", B) } }),
    ]);
    expect(ra.domains).toEqual([]);
    expect(B.size).toBe(0);
  });

  it("surfaces a disconnect as SyncError(closed)", async () => {
    const [pa, pb] = memoryPipe();
    pb.close();
    await expect(runSync(pa, { deviceName: "A", domains: ["settings"], adapters: { settings: mapAdapter("settings", new Map()) } })).rejects.toMatchObject({ code: "closed" });
  });
});

// ---- reminders adapter ----------------------------------------------------------------------------

function fakeReminderRepo(initial: Reminder[] = []): ReminderRepository {
  const m = new Map(initial.map((r) => [r.id, r]));
  return {
    list: async () => [...m.values()],
    put: async (r) => void m.set(r.id, r),
    putMany: async (rs) => rs.forEach((r) => m.set(r.id, r)),
    remove: async (id) => void m.delete(id),
    removeMany: async (ids) => ids.forEach((id) => m.delete(id)),
    clear: async () => m.clear(),
  };
}
function fakeTombs(): TombstoneStore {
  const m = new Map<string, string>();
  return {
    record: async (d, id, at = new Date().toISOString()) => void m.set(`${d}:${id}`, at),
    clear: async (d, id) => void m.delete(`${d}:${id}`),
    list: async (d) => [...m].filter(([k]) => k.startsWith(`${d}:`)).map(([k, v]) => ({ id: k.slice(d.length + 1), deletedAt: v })),
  };
}
const rem = (id: string, updatedAt: string, title = id): Reminder =>
  ({ id, title, dueAt: T(30), createdAt: T(0), updatedAt, priority: "normal", state: "active", source: "manual" }) as Reminder;

describe("reminders adapter", () => {
  it("merges newest edit, carries a deletion, and rejects malformed items", async () => {
    const repoA = fakeReminderRepo([rem("r1", T(5), "edited on A"), rem("r2", T(1)), rem("keep-a", T(1))]);
    const repoB = fakeReminderRepo([rem("r1", T(2), "old on B"), rem("r3", T(1))]);
    const tA = fakeTombs();
    const tB = fakeTombs();
    await tB.record("reminders", "r2", T(7)); // B deleted r2 after A last touched it
    const aA = createRemindersAdapter(repoA, tA);
    const aB = createRemindersAdapter(repoB, tB);

    const [pa, pb] = memoryPipe();
    await Promise.all([
      runSync(pa, { deviceName: "A", domains: ["reminders"], adapters: { reminders: aA } }),
      runSync(pb, { deviceName: "B", domains: ["reminders"], adapters: { reminders: aB } }),
    ]);
    expect((await repoB.list()).find((r) => r.id === "r1")?.title).toBe("edited on A");
    expect((await repoA.list()).map((r) => r.id).sort()).toEqual(["keep-a", "r1", "r3"]); // r2 deleted on A
    expect((await repoB.list()).map((r) => r.id).sort()).toEqual(["keep-a", "r1", "r3"]);

    const bad = { ...rem("zz", T(1)), priority: "evil" } as unknown as Reminder;
    expect(await aA.apply({ id: "zz", ts: T(1), del: false, bytes: new TextEncoder().encode(JSON.stringify(bad)) })).toBe("skipped");
  });
});

// ---- vault adapter (ciphertext only) -----------------------------------------------------------------

const PW = "correct horse battery";
let n = 0;
function vaultDevice(clockStart: number) {
  const clock = { t: clockStart };
  const repo = new IdbVaultRepository(`sync_vault_${++n}`);
  const svc = createVaultService(repo, {
    now: () => new Date((clock.t += 1000)),
    kdf: () => ({ alg: "argon2id", m: 19_456, t: 2, p: 1, salt: toB64(randomBytes(16)) }),
  });
  return { repo, svc };
}
const note = (title: string) => ({ kind: "note" as const, title, body: `secret body of ${title}`, tags: [] as string[], favorite: false });

async function syncVault(a: ReturnType<typeof vaultDevice>, b: ReturnType<typeof vaultDevice>) {
  const [pa, pb] = memoryPipe();
  return Promise.all([
    runSync(pa, { deviceName: "A", domains: ["vault"], adapters: { vault: createVaultAdapter(a.repo) } }),
    runSync(pb, { deviceName: "B", domains: ["vault"], adapters: { vault: createVaultAdapter(b.repo) } }),
  ]);
}

describe("vault adapter", () => {
  it("adopts an existing vault on a fresh device; the same password opens it", async () => {
    const A = vaultDevice(Date.parse("2026-12-07T08:00:00Z"));
    const B = vaultDevice(Date.parse("2026-12-07T09:00:00Z"));
    await A.svc.create(PW);
    await A.svc.upsert(note("Wi-Fi"));
    await syncVault(A, B);
    const res = await B.svc.unlock(PW);
    expect(res).toBeDefined();
    const items = await B.svc.list();
    expect(items.map((i) => i.title)).toEqual(["Wi-Fi"]);
  });

  it("never puts plaintext on the wire", async () => {
    const A = vaultDevice(Date.parse("2026-12-07T08:00:00Z"));
    const B = vaultDevice(Date.parse("2026-12-07T09:00:00Z"));
    await A.svc.create(PW);
    await A.svc.upsert(note("TopSecretTitle"));
    const seen: Uint8Array[] = [];
    const [pa, pb] = memoryPipe();
    const spy: Transport = { send: async (f) => { seen.push(f.slice()); await pa.send(f); }, recv: () => pa.recv(), close: () => pa.close() };
    await Promise.all([
      runSync(spy, { deviceName: "A", domains: ["vault"], adapters: { vault: createVaultAdapter(A.repo) } }),
      runSync(pb, { deviceName: "B", domains: ["vault"], adapters: { vault: createVaultAdapter(B.repo) } }),
    ]);
    const wire = Buffer.concat(seen.map((f) => Buffer.from(f))).toString("latin1");
    expect(wire).not.toContain("TopSecretTitle");
    expect(wire).not.toContain("secret body");
    expect(wire).not.toContain(PW);
  });

  it("merges edits from both devices and carries deletions", async () => {
    const A = vaultDevice(Date.parse("2026-12-07T08:00:00Z"));
    const B = vaultDevice(Date.parse("2026-12-07T09:00:00Z"));
    await A.svc.create(PW);
    const one = await A.svc.upsert(note("one"));
    const two = await A.svc.upsert(note("two"));
    await syncVault(A, B);
    await B.svc.unlock(PW);
    await B.svc.upsert(note("from B"));
    await B.svc.remove(two.id);
    B.svc.lock();
    A.svc.lock();
    await syncVault(A, B);
    await A.svc.unlock(PW);
    const titles = (await A.svc.list()).map((i) => i.title).sort();
    expect(titles).toEqual(["from B", "one"]);
    expect(one.id).toBeTruthy();
  });

  it("blocks sync between two unrelated vaults instead of overwriting either", async () => {
    const A = vaultDevice(Date.parse("2026-12-07T08:00:00Z"));
    const B = vaultDevice(Date.parse("2026-12-07T09:00:00Z"));
    await A.svc.create(PW);
    await B.svc.create("another password entirely");
    await B.svc.upsert(note("b-only"));
    const [ra, rb] = await syncVault(A, B);
    expect(ra.domains[0].blocked).toBe("vault_conflict");
    expect(rb.domains[0].blocked).toBe("vault_conflict");
    await B.svc.unlock("another password entirely");
    expect((await B.svc.list()).map((i) => i.title)).toEqual(["b-only"]);
  });

  it("keeps the local quick-unlock block when a remote header arrives", async () => {
    const A = vaultDevice(Date.parse("2026-12-07T08:00:00Z"));
    const B = vaultDevice(Date.parse("2026-12-07T09:00:00Z"));
    await A.svc.create(PW);
    await syncVault(A, B);
    await B.svc.unlock(PW);
    await B.svc.enrollQuick(PW);
    B.svc.lock();
    await A.svc.unlock(PW);
    await A.svc.changePassword({ password: PW }, "a brand new password!");
    A.svc.lock();
    await syncVault(A, B);
    const h = await B.repo.getHeader();
    expect(h?.quick).toBeDefined();
    await B.svc.unlock("a brand new password!");
  });
});
