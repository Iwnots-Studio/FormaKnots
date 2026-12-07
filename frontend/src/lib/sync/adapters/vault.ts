import { validateHeader, validateRecord, stripQuick, type VaultHeader } from "@/lib/vault/crypto/format";
import type { VaultRepository } from "@/lib/vault/ports";
import type { DomainAdapter, ManifestEntry, SyncItem } from "../types";

/**
 * Vault domain: moves ciphertext only (records + header). No key ever reaches this code, and the
 * header's device-bound `quick` block is stripped before sending and kept locally when a remote header lands.
 * The vault must be locked while this runs (the UI locks it first), so no in-memory cache goes stale.
 */

const HEADER_ID = "~header"; // cannot collide with record ids (/^[A-Za-z0-9_-]{8,64}$/)
const te = new TextEncoder();
const td = new TextDecoder();

export function createVaultAdapter(repo: VaultRepository): DomainAdapter {
  return {
    domain: "vault",

    async manifest() {
      const out: ManifestEntry[] = [];
      const header = await repo.getHeader();
      if (header) out.push({ id: HEADER_ID, ts: header.updatedAt, tag: header.createdAt });
      for (const r of await repo.listRecords()) out.push({ id: r.id, ts: r.updatedAt, size: r.ct.length });
      for (const t of await repo.listTombstones()) out.push({ id: t.id, ts: t.deletedAt, del: true });
      return out;
    },

    async preflight(remote) {
      const local = await repo.getHeader();
      const theirs = remote.find((e) => e.id === HEADER_ID);
      if (local && theirs && theirs.tag !== local.createdAt) return "vault_conflict";
      return null;
    },

    async read(id): Promise<SyncItem | null> {
      if (id === HEADER_ID) {
        const h = await repo.getHeader();
        return h ? { id, ts: h.updatedAt, del: false, bytes: te.encode(JSON.stringify(stripQuick(h))) } : null;
      }
      const rec = (await repo.listRecords()).find((r) => r.id === id);
      if (rec) return { id, ts: rec.updatedAt, del: false, bytes: te.encode(JSON.stringify(rec)) };
      const tomb = (await repo.listTombstones()).find((t) => t.id === id);
      return tomb ? { id, ts: tomb.deletedAt, del: true, bytes: new Uint8Array(0) } : null;
    },

    async apply(item) {
      if (item.id === HEADER_ID) {
        if (item.del) return "skipped";
        const incoming = validateHeader(JSON.parse(td.decode(item.bytes)));
        const local = await repo.getHeader();
        if (local && local.createdAt !== incoming.createdAt) return "skipped"; // different vault: never overwrite
        const merged: VaultHeader = local?.quick ? { ...incoming, quick: local.quick } : incoming;
        await repo.putHeader(merged);
        return "applied";
      }
      if (item.del) {
        await repo.deleteRecord(item.id, item.ts);
        return "applied";
      }
      const rec = validateRecord(JSON.parse(td.decode(item.bytes)));
      if (rec.id !== item.id) return "skipped";
      await repo.putRecord(rec);
      return "applied";
    },
  };
}
