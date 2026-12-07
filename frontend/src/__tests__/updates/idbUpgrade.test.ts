import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { IdbVaultRepository } from "@/lib/vault/idbVaultRepository";
import { idbReminderRepository } from "@/lib/reminders/idbReminderRepository";
import { listHistoryEntries } from "@/lib/storage/historyDb";
import { listTombstones } from "@/lib/sync/tombstones";

/**
 * Golden "version 1" databases, created with the raw IndexedDB API exactly as v0.2.x / v0.3.0 created them.
 * The CURRENT code must open them and read the data back. When a schema is bumped to v2 these fixtures stay at v1,
 * so the test then proves the migration (ADR-006, "Aturan migrasi").
 */

type StoreSpec = { name: string; keyPath?: string; indexes?: Array<[string, string]> };

function seedV1(name: string, stores: StoreSpec[], rows: Record<string, Array<{ value: unknown; key?: string }>>): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      for (const s of stores) {
        const os = s.keyPath ? db.createObjectStore(s.name, { keyPath: s.keyPath }) : db.createObjectStore(s.name);
        for (const [iname, path] of s.indexes ?? []) os.createIndex(iname, path);
      }
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(Object.keys(rows), "readwrite");
      for (const [store, list] of Object.entries(rows)) for (const r of list) {
          if (r.key !== undefined) tx.objectStore(store).put(r.value, r.key);
          else tx.objectStore(store).put(r.value);
        }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
  });
}

describe("existing v1 data survives opening with current code", () => {
  it("history", async () => {
    await seedV1(
      "formaknot_local_history",
      [{ name: "history", keyPath: "id", indexes: [["by-date", "createdAt"]] }],
      {
        history: [
          { value: { id: "a", toolSlug: "compress-pdf", toolTitle: "Compress PDF", fileName: "a.pdf", originalBytes: 10, outputBytes: 5, executionMode: "browser", engineUsed: "pdf-lib", createdAt: "2026-01-01T00:00:00.000Z", blob: new Blob(["x"]) } },
          { value: { id: "b", toolSlug: "compress-pdf", toolTitle: "Compress PDF", fileName: "b.pdf", originalBytes: 20, outputBytes: 9, executionMode: "browser", engineUsed: "pdf-lib", createdAt: "2026-02-01T00:00:00.000Z", blob: new Blob(["y"]) } },
        ],
      }
    );
    const list = await listHistoryEntries();
    expect(list.map((h) => h.id)).toEqual(["b", "a"]);
  });

  it("reminders", async () => {
    await seedV1("formaknot_reminders", [{ name: "reminders", keyPath: "id" }], { reminders: [{ value: { id: "r1", title: "Bayar tagihan" } }] });
    const list = await idbReminderRepository.list();
    expect(list).toEqual([{ id: "r1", title: "Bayar tagihan" }]);
  });

  it("vault (ciphertext records and header are returned untouched)", async () => {
    await seedV1(
      "formaknot_vault",
      [{ name: "meta" }, { name: "items", keyPath: "id" }, { name: "tombstones", keyPath: "id" }],
      { meta: [{ key: "header", value: { version: 1, marker: "h" } }], items: [{ value: { id: "i1", blob: "opaque" } }] }
    );
    const repo = new IdbVaultRepository();
    expect(await repo.getHeader()).toEqual({ version: 1, marker: "h" });
    expect(await repo.listRecords()).toEqual([{ id: "i1", blob: "opaque" }]);
  });

  it("sync tombstones", async () => {
    await seedV1("formaknot_sync", [{ name: "tombstones", keyPath: "key", indexes: [["by-domain", "domain"]] }], {
      tombstones: [{ value: { key: "reminders:r9", domain: "reminders", id: "r9", deletedAt: new Date().toISOString() } }],
    });
    const list = await listTombstones("reminders");
    expect(list.map((t) => t.id)).toEqual(["r9"]);
  });
});
