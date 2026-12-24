import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { EncryptedRecord } from "./crypto/envelope";
import type { Tombstone, VaultHeader } from "./crypto/format";
import { ATTACHMENT_ID_PREFIX } from "./domain/attachments";
import type { VaultRepository } from "./ports";

/**
 * IndexedDB adapter (ADR-002). Separate database from `formaknot_local_history` so that
 * "clear history" can never touch the vault and vice versa. Works in windows and workers.
 */

export const VAULT_DB_NAME = "formaknot_vault";
const VAULT_DB_VERSION = 1;
const HEADER_KEY = "header";

interface VaultDbSchema extends DBSchema {
  meta: { key: string; value: VaultHeader };
  items: { key: string; value: EncryptedRecord };
  tombstones: { key: string; value: Tombstone };
}

export class IdbVaultRepository implements VaultRepository {
  private dbPromise: Promise<IDBPDatabase<VaultDbSchema>> | null = null;

  constructor(private readonly dbName: string = VAULT_DB_NAME) {}

  private db(): Promise<IDBPDatabase<VaultDbSchema>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<VaultDbSchema>(this.dbName, VAULT_DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
          if (!db.objectStoreNames.contains("items")) db.createObjectStore("items", { keyPath: "id" });
          if (!db.objectStoreNames.contains("tombstones")) db.createObjectStore("tombstones", { keyPath: "id" });
        },
      });
    }
    return this.dbPromise;
  }

  async getHeader(): Promise<VaultHeader | null> {
    return (await (await this.db()).get("meta", HEADER_KEY)) ?? null;
  }

  async putHeader(header: VaultHeader): Promise<void> {
    await (await this.db()).put("meta", header, HEADER_KEY);
  }

  async listRecords(): Promise<EncryptedRecord[]> {
    return (await this.db()).getAll("items");
  }

  async listItemRecords(): Promise<EncryptedRecord[]> {
    const db = await this.db();
    // Attachment ids share one prefix, so they form a single contiguous key range that can be skipped.
    const [before, after] = await Promise.all([
      db.getAll("items", IDBKeyRange.upperBound(ATTACHMENT_ID_PREFIX, true)),
      db.getAll("items", IDBKeyRange.lowerBound(`${ATTACHMENT_ID_PREFIX}\uffff`, true)),
    ]);
    return [...before, ...after];
  }

  async getRecord(id: string): Promise<EncryptedRecord | null> {
    return (await (await this.db()).get("items", id)) ?? null;
  }

  async putRecord(record: EncryptedRecord): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(["items", "tombstones"], "readwrite");
    await Promise.all([tx.objectStore("items").put(record), tx.objectStore("tombstones").delete(record.id), tx.done]);
  }

  async deleteRecord(id: string, deletedAt: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(["items", "tombstones"], "readwrite");
    await Promise.all([
      tx.objectStore("items").delete(id),
      tx.objectStore("tombstones").put({ id, deletedAt }),
      tx.done,
    ]);
  }

  async listTombstones(): Promise<Tombstone[]> {
    return (await this.db()).getAll("tombstones");
  }

  async putMany(records: EncryptedRecord[], tombstones: Tombstone[]): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(["items", "tombstones"], "readwrite");
    const items = tx.objectStore("items");
    const tombs = tx.objectStore("tombstones");
    const ops: Promise<unknown>[] = [];
    for (const r of records) {
      ops.push(items.put(r), tombs.delete(r.id));
    }
    for (const t of tombstones) {
      ops.push(items.delete(t.id), tombs.put(t));
    }
    await Promise.all([...ops, tx.done]);
  }

  async destroy(): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(["meta", "items", "tombstones"], "readwrite");
    await Promise.all([
      tx.objectStore("meta").clear(),
      tx.objectStore("items").clear(),
      tx.objectStore("tombstones").clear(),
      tx.done,
    ]);
  }
}
