import { openDB, type DBSchema } from "idb";

export interface HistoryRecord {
  id: string;
  toolSlug: string;
  toolTitle: string;
  fileName: string;
  originalBytes: number;
  outputBytes: number;
  executionMode: "browser" | "server";
  engineUsed: string;
  createdAt: string;
  blob: Blob;
}

interface FormaKnotDb extends DBSchema {
  history: {
    key: string;
    value: HistoryRecord;
    indexes: { "by-date": string };
  };
}

const DB_NAME = "formaknot_local_history";
const DB_VERSION = 1;

async function getDb() {
  return openDB<FormaKnotDb>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("history")) {
        const store = db.createObjectStore("history", { keyPath: "id" });
        store.createIndex("by-date", "createdAt");
      }
    },
  });
}

export async function addHistoryEntry(
  entry: Omit<HistoryRecord, "id" | "createdAt">
): Promise<HistoryRecord> {
  const db = await getDb();
  const full: HistoryRecord = {
    ...entry,
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  await db.put("history", full);
  return full;
}

export async function listHistoryEntries(): Promise<HistoryRecord[]> {
  const db = await getDb();
  const all = await db.getAll("history");
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteHistoryEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("history", id);
}

export async function clearAllHistory(): Promise<void> {
  const db = await getDb();
  await db.clear("history");
}
