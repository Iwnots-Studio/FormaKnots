import {
  getHistoryEntry,
  listHistoryEntries,
  putHistoryRecord,
  deleteHistoryEntryQuiet,
  type HistoryRecord,
} from "@/lib/storage/historyDb";
import { defaultTombstones, type TombstoneStore } from "../tombstones";
import type { DomainAdapter, ManifestEntry } from "../types";

/**
 * Conversion history: metadata + the output blob. Off by default in the UI because it is unencrypted
 * and can be large; each item is capped at 25 MB (larger ones are skipped and reported).
 * Wire format: [u32 BE metaLength][meta JSON][blob bytes].
 */

export const HISTORY_MAX_ITEM_BYTES = 25 * 1024 * 1024;

type Meta = Omit<HistoryRecord, "blob"> & { mime: string };

const te = new TextEncoder();
const td = new TextDecoder();

async function pack(rec: HistoryRecord): Promise<Uint8Array> {
  const { blob, ...rest } = rec;
  const meta = te.encode(JSON.stringify({ ...rest, mime: blob.type } satisfies Meta));
  const body = new Uint8Array(await blob.arrayBuffer());
  const out = new Uint8Array(4 + meta.length + body.length);
  new DataView(out.buffer).setUint32(0, meta.length);
  out.set(meta, 4);
  out.set(body, 4 + meta.length);
  return out;
}

function validMeta(m: Partial<Meta> | null): m is Meta {
  return Boolean(
    m && typeof m.id === "string" && m.id.length > 0 && m.id.length <= 80 &&
    typeof m.toolSlug === "string" && typeof m.toolTitle === "string" && typeof m.fileName === "string" &&
    Number.isFinite(m.originalBytes) && Number.isFinite(m.outputBytes) &&
    (m.executionMode === "browser" || m.executionMode === "server") &&
    typeof m.engineUsed === "string" && typeof m.createdAt === "string" && !Number.isNaN(Date.parse(m.createdAt)) &&
    typeof m.mime === "string"
  );
}

function unpack(bytes: Uint8Array): HistoryRecord | null {
  if (bytes.length < 4) return null;
  const len = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  if (len === 0 || 4 + len > bytes.length) return null;
  let meta: Partial<Meta> | null;
  try {
    meta = JSON.parse(td.decode(bytes.subarray(4, 4 + len))) as Partial<Meta>;
  } catch {
    return null;
  }
  if (!validMeta(meta)) return null;
  const { mime, ...rest } = meta;
  return { ...rest, blob: new Blob([bytes.subarray(4 + len) as BlobPart], { type: mime }) };
}

export function createHistoryAdapter(tombs: TombstoneStore = defaultTombstones): DomainAdapter {
  return {
    domain: "history",
    maxItemBytes: HISTORY_MAX_ITEM_BYTES + 64 * 1024,

    async manifest() {
      const out = new Map<string, ManifestEntry>();
      for (const h of await listHistoryEntries()) {
        if (h.blob.size > HISTORY_MAX_ITEM_BYTES) continue; // never advertise what we will not send
        out.set(h.id, { id: h.id, ts: h.createdAt, size: h.blob.size });
      }
      for (const t of await tombs.list("history")) {
        const cur = out.get(t.id);
        if (!cur || Date.parse(t.deletedAt) >= Date.parse(cur.ts)) out.set(t.id, { id: t.id, ts: t.deletedAt, del: true });
      }
      return [...out.values()];
    },

    async read(id) {
      const rec = await getHistoryEntry(id);
      if (rec) return rec.blob.size > HISTORY_MAX_ITEM_BYTES ? null : { id, ts: rec.createdAt, del: false, bytes: await pack(rec) };
      const t = (await tombs.list("history")).find((x) => x.id === id);
      return t ? { id, ts: t.deletedAt, del: true, bytes: new Uint8Array(0) } : null;
    },

    async apply(item) {
      if (item.del) {
        await deleteHistoryEntryQuiet(item.id);
        await tombs.record("history", item.id, item.ts);
        return "applied";
      }
      const rec = unpack(item.bytes);
      if (!rec || rec.id !== item.id) return "skipped";
      await putHistoryRecord(rec);
      await tombs.clear("history", rec.id);
      return "applied";
    },
  };
}
