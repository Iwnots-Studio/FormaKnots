import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { SyncDomain } from "./types";

/**
 * Deletion markers for domains that have none of their own (reminders, presets, history), so a deletion
 * on one device can reach the other. Stores only ids and times, never content.
 */

interface Tomb {
  key: string;
  domain: SyncDomain;
  id: string;
  deletedAt: string;
}
interface SyncDb extends DBSchema {
  tombstones: { key: string; value: Tomb; indexes: { "by-domain": SyncDomain } };
}

const DB_NAME = "formaknot_sync";
let dbPromise: Promise<IDBPDatabase<SyncDb>> | null = null;

function db(): Promise<IDBPDatabase<SyncDb>> {
  dbPromise ??= openDB<SyncDb>(DB_NAME, 1, {
    upgrade(d) {
      const s = d.createObjectStore("tombstones", { keyPath: "key" });
      s.createIndex("by-domain", "domain");
    },
  });
  return dbPromise;
}

const keyOf = (domain: SyncDomain, id: string) => `${domain}:${id}`;
/** Tombstones older than this are dropped to keep the store small. */
const RETENTION_MS = 180 * 86_400_000;

export async function recordTombstone(domain: SyncDomain, id: string, deletedAt = new Date().toISOString()): Promise<void> {
  try {
    await (await db()).put("tombstones", { key: keyOf(domain, id), domain, id, deletedAt });
  } catch {
    /* never block a deletion because sync bookkeeping failed */
  }
}

export async function recordTombstones(domain: SyncDomain, ids: string[], deletedAt = new Date().toISOString()): Promise<void> {
  await Promise.all(ids.map((id) => recordTombstone(domain, id, deletedAt)));
}

export async function clearTombstone(domain: SyncDomain, id: string): Promise<void> {
  try {
    await (await db()).delete("tombstones", keyOf(domain, id));
  } catch {
    /* ignore */
  }
}

export async function listTombstones(domain: SyncDomain): Promise<Array<{ id: string; deletedAt: string }>> {
  try {
    const all = await (await db()).getAllFromIndex("tombstones", "by-domain", domain);
    const cutoff = Date.now() - RETENTION_MS;
    return all.filter((t) => Date.parse(t.deletedAt) >= cutoff).map((t) => ({ id: t.id, deletedAt: t.deletedAt }));
  } catch {
    return [];
  }
}

export function resetSyncDbForTests(): void {
  dbPromise = null;
}

/** Injectable store so adapters can be tested with two independent "devices". */
export interface TombstoneStore {
  record(domain: SyncDomain, id: string, deletedAt?: string): Promise<void>;
  clear(domain: SyncDomain, id: string): Promise<void>;
  list(domain: SyncDomain): Promise<Array<{ id: string; deletedAt: string }>>;
}

export const defaultTombstones: TombstoneStore = {
  record: recordTombstone,
  clear: clearTombstone,
  list: listTombstones,
};
