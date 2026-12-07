import type { ReminderRepository } from "@/lib/reminders/idbReminderRepository";
import type { Reminder } from "@/lib/reminders/domain/types";
import { defaultTombstones, type TombstoneStore } from "../tombstones";
import type { DomainAdapter, ManifestEntry } from "../types";

const te = new TextEncoder();
const td = new TextDecoder();
const PRIORITIES = ["quiet", "normal", "important"];

function isIso(v: unknown): v is string {
  return typeof v === "string" && !Number.isNaN(Date.parse(v));
}

function parseReminder(raw: unknown): Reminder | null {
  const r = raw as Partial<Reminder> | null;
  if (
    !r || typeof r.id !== "string" || r.id.length === 0 || r.id.length > 80 ||
    typeof r.title !== "string" || r.title.length > 500 ||
    !isIso(r.dueAt) || !isIso(r.createdAt) || !isIso(r.updatedAt) ||
    !PRIORITIES.includes(r.priority as string) || (r.state !== "active" && r.state !== "done") ||
    (r.source !== "manual" && r.source !== "vault")
  ) return null;
  return r as Reminder;
}

export function createRemindersAdapter(repo: ReminderRepository, tombs: TombstoneStore = defaultTombstones): DomainAdapter {
  return {
    domain: "reminders",

    async manifest() {
      const live = await repo.list();
      const dead = await tombs.list("reminders");
      const byId = new Map<string, ManifestEntry>();
      for (const r of live) byId.set(r.id, { id: r.id, ts: r.updatedAt, size: JSON.stringify(r).length });
      for (const t of dead) {
        const cur = byId.get(t.id);
        if (!cur || Date.parse(t.deletedAt) >= Date.parse(cur.ts)) byId.set(t.id, { id: t.id, ts: t.deletedAt, del: true });
      }
      return [...byId.values()];
    },

    async read(id) {
      const r = (await repo.list()).find((x) => x.id === id);
      if (r) return { id, ts: r.updatedAt, del: false, bytes: te.encode(JSON.stringify(r)) };
      const t = (await tombs.list("reminders")).find((x) => x.id === id);
      return t ? { id, ts: t.deletedAt, del: true, bytes: new Uint8Array(0) } : null;
    },

    async apply(item) {
      if (item.del) {
        await repo.remove(item.id);
        await tombs.record("reminders", item.id, item.ts);
        return "applied";
      }
      const r = parseReminder(JSON.parse(td.decode(item.bytes)));
      if (!r || r.id !== item.id) return "skipped";
      await repo.put(r);
      await tombs.clear("reminders", r.id);
      return "applied";
    },
  };
}
