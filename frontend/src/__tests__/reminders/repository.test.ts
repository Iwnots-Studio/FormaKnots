import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { idbReminderRepository, loadPrefs, resetReminderDbForTests, savePrefs } from "@/lib/reminders/idbReminderRepository";
import { DEFAULT_PREFS, type Reminder } from "@/lib/reminders/domain/types";

const mk = (id: string): Reminder => ({
  id, title: `t-${id}`, dueAt: "2026-12-07T02:00:00.000Z", priority: "normal", state: "active", source: "manual",
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
});

describe("idbReminderRepository", () => {
  beforeEach(async () => {
    resetReminderDbForTests();
    await idbReminderRepository.clear();
  });
  it("round-trips put / list / remove / removeMany / clear", async () => {
    await idbReminderRepository.putMany([mk("a"), mk("b"), mk("c")]);
    expect((await idbReminderRepository.list()).map((r) => r.id).sort()).toEqual(["a", "b", "c"]);
    await idbReminderRepository.put({ ...mk("a"), title: "changed" });
    expect((await idbReminderRepository.list()).find((r) => r.id === "a")?.title).toBe("changed");
    await idbReminderRepository.remove("a");
    await idbReminderRepository.removeMany(["b"]);
    expect((await idbReminderRepository.list()).map((r) => r.id)).toEqual(["c"]);
    await idbReminderRepository.clear();
    expect(await idbReminderRepository.list()).toEqual([]);
  });
});

describe("prefs", () => {
  it("falls back to defaults without storage and rejects corrupt values", () => {
    expect(loadPrefs()).toEqual(DEFAULT_PREFS); // node: no localStorage → caught
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage;
    store.set("formaknot_reminder_prefs", JSON.stringify({ quietStart: "99:99", dailyCap: -4, digestTime: "08:30", osNotifications: "yes" }));
    const p = loadPrefs();
    expect(p.quietStart).toBe(DEFAULT_PREFS.quietStart);
    expect(p.dailyCap).toBe(DEFAULT_PREFS.dailyCap);
    expect(p.digestTime).toBe("08:30");
    expect(p.osNotifications).toBe(false);
    savePrefs({ ...DEFAULT_PREFS, dailyCap: 5 });
    expect(loadPrefs().dailyCap).toBe(5);
    store.set("formaknot_reminder_prefs", "{not json");
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
    delete (globalThis as unknown as { localStorage?: Storage }).localStorage;
  });
});
