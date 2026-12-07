import { loadPrefs, savePrefs } from "@/lib/reminders/idbReminderRepository";
import { readPrefsTs, writePrefsTs } from "@/lib/reminders/prefsStamp";
import { defaultTombstones, type TombstoneStore } from "../tombstones";
import type { DomainAdapter, ManifestEntry } from "../types";

/**
 * "Presets & settings": custom tool presets (one item each) and the reminder preferences.
 * Allow-list only: language, theme and the custom worker token stay device-local on purpose, and the
 * reminder `osNotifications` switch is kept per device because it depends on that device's permission.
 */

const PRESETS_KEY = "formaknot_custom_presets_v1";
const PREFS_ID = "prefs:reminders";
const te = new TextEncoder();
const td = new TextDecoder();

interface Preset {
  id: string;
  toolSlug: string;
  name: string;
  settings: Record<string, unknown>;
  createdAt: string;
}

function readPresets(): Preset[] {
  try {
    const v = JSON.parse(localStorage.getItem(PRESETS_KEY) ?? "[]");
    return Array.isArray(v) ? (v as Preset[]) : [];
  } catch {
    return [];
  }
}
function writePresets(list: Preset[]): void {
  localStorage.setItem(PRESETS_KEY, JSON.stringify(list));
}
function validPreset(p: unknown): p is Preset {
  const x = p as Partial<Preset> | null;
  return Boolean(
    x && typeof x.id === "string" && x.id.length > 0 && x.id.length <= 80 &&
    typeof x.toolSlug === "string" && typeof x.name === "string" && x.name.length <= 200 &&
    x.settings && typeof x.settings === "object" && !Array.isArray(x.settings) &&
    typeof x.createdAt === "string" && !Number.isNaN(Date.parse(x.createdAt))
  );
}

export function createSettingsAdapter(tombs: TombstoneStore = defaultTombstones): DomainAdapter {
  return {
    domain: "settings",

    async manifest() {
      const out = new Map<string, ManifestEntry>();
      for (const p of readPresets()) out.set(`preset:${p.id}`, { id: `preset:${p.id}`, ts: p.createdAt });
      const prefsTs = readPrefsTs();
      if (prefsTs) out.set(PREFS_ID, { id: PREFS_ID, ts: prefsTs });
      for (const t of await tombs.list("settings")) {
        const cur = out.get(t.id);
        if (!cur || Date.parse(t.deletedAt) >= Date.parse(cur.ts)) out.set(t.id, { id: t.id, ts: t.deletedAt, del: true });
      }
      return [...out.values()];
    },

    async read(id) {
      if (id === PREFS_ID) {
        const ts = readPrefsTs();
        if (!ts) return null;
        const { osNotifications: _os, ...shared } = loadPrefs();
        void _os;
        return { id, ts, del: false, bytes: te.encode(JSON.stringify(shared)) };
      }
      if (id.startsWith("preset:")) {
        const p = readPresets().find((x) => `preset:${x.id}` === id);
        if (p) return { id, ts: p.createdAt, del: false, bytes: te.encode(JSON.stringify(p)) };
        const t = (await tombs.list("settings")).find((x) => x.id === id);
        return t ? { id, ts: t.deletedAt, del: true, bytes: new Uint8Array(0) } : null;
      }
      return null;
    },

    async apply(item) {
      if (item.id === PREFS_ID) {
        if (item.del) return "skipped";
        const incoming = JSON.parse(td.decode(item.bytes)) as Record<string, unknown>;
        const keepOs = loadPrefs().osNotifications;
        localStorage.setItem("formaknot_reminder_prefs", JSON.stringify({ ...incoming, osNotifications: keepOs }));
        savePrefs(loadPrefs()); // normalise through the same validation as normal loading
        writePrefsTs(item.ts);
        return "applied";
      }
      if (!item.id.startsWith("preset:")) return "skipped";
      const id = item.id.slice("preset:".length);
      if (item.del) {
        writePresets(readPresets().filter((p) => p.id !== id));
        await tombs.record("settings", item.id, item.ts);
        return "applied";
      }
      const p = JSON.parse(td.decode(item.bytes)) as unknown;
      if (!validPreset(p) || p.id !== id) return "skipped";
      writePresets([p, ...readPresets().filter((x) => x.id !== id)]);
      await tombs.clear("settings", item.id);
      return "applied";
    },
  };
}
