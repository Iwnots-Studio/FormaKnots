import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Reminder, ReminderPrefs } from "./domain/types";
import { DEFAULT_PREFS } from "./domain/types";
import { parseHHMM } from "./domain/quietHours";
import { recordTombstone, recordTombstones } from "@/lib/sync/tombstones";
import { writePrefsTs } from "./prefsStamp";

/**
 * Reminders live in their own database so they still work while the vault is locked.
 * Nothing here is encrypted: never store secrets in a reminder (the vault feeds it generic text only).
 */

export interface ReminderRepository {
  list(): Promise<Reminder[]>;
  put(r: Reminder): Promise<void>;
  putMany(rs: Reminder[]): Promise<void>;
  remove(id: string): Promise<void>;
  removeMany(ids: string[]): Promise<void>;
  clear(): Promise<void>;
}

interface RemindersDB extends DBSchema {
  reminders: { key: string; value: Reminder };
}

const DB_NAME = "formaknot_reminders";
let dbPromise: Promise<IDBPDatabase<RemindersDB>> | null = null;

function db(): Promise<IDBPDatabase<RemindersDB>> {
  dbPromise ??= openDB<RemindersDB>(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore("reminders", { keyPath: "id" });
    },
  });
  return dbPromise;
}

export const idbReminderRepository: ReminderRepository = {
  async list() {
    return (await db()).getAll("reminders");
  },
  async put(r) {
    await (await db()).put("reminders", r);
  },
  async putMany(rs) {
    const d = await db();
    const tx = d.transaction("reminders", "readwrite");
    await Promise.all([...rs.map((r) => tx.store.put(r)), tx.done]);
  },
  async remove(id) {
    await (await db()).delete("reminders", id);
    await recordTombstone("reminders", id);
  },
  async removeMany(ids) {
    const d = await db();
    const tx = d.transaction("reminders", "readwrite");
    await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
    await recordTombstones("reminders", ids);
  },
  async clear() {
    const d = await db();
    const ids = (await d.getAllKeys("reminders")) as string[];
    await d.clear("reminders");
    await recordTombstones("reminders", ids);
  },
};

/** Test hook: forget the cached connection (used with fake-indexeddb). */
export function resetReminderDbForTests(): void {
  dbPromise = null;
}

// ---- preferences + small counters (localStorage; failures are non-fatal) ------------------------

const PREFS_KEY = "formaknot_reminder_prefs";
const META_KEY = "formaknot_reminder_meta";

export function loadPrefs(): ReminderPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<ReminderPrefs> | null;
    if (!raw || typeof raw !== "object") return { ...DEFAULT_PREFS };
    const p = { ...DEFAULT_PREFS };
    for (const k of ["quietStart", "quietEnd", "digestTime"] as const) {
      if (typeof raw[k] === "string" && parseHHMM(raw[k]!) !== null) p[k] = raw[k]!;
    }
    if (Number.isInteger(raw.dailyCap) && raw.dailyCap! >= 0 && raw.dailyCap! <= 20) p.dailyCap = raw.dailyCap!;
    if (typeof raw.osNotifications === "boolean") p.osNotifications = raw.osNotifications;
    if (typeof raw.importantBypassQuiet === "boolean") p.importantBypassQuiet = raw.importantBypassQuiet;
    return p;
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(p: ReminderPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
    writePrefsTs();
  } catch {
    /* storage unavailable: keep in-memory value only */
  }
}

export interface ReminderMeta {
  digestSentOn?: string;
  notifiedDay?: string;
  notifiedCount: number;
}

export function loadMeta(): ReminderMeta {
  try {
    const raw = JSON.parse(localStorage.getItem(META_KEY) ?? "null") as Partial<ReminderMeta> | null;
    return {
      digestSentOn: typeof raw?.digestSentOn === "string" ? raw.digestSentOn : undefined,
      notifiedDay: typeof raw?.notifiedDay === "string" ? raw.notifiedDay : undefined,
      notifiedCount: Number.isInteger(raw?.notifiedCount) && raw!.notifiedCount! >= 0 ? raw!.notifiedCount! : 0,
    };
  } catch {
    return { notifiedCount: 0 };
  }
}

export function saveMeta(m: ReminderMeta): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}
