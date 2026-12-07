import { recordTombstone } from "@/lib/sync/tombstones";

export interface CustomPreset {
  id: string;
  toolSlug: string;
  name: string;
  settings: Record<string, unknown>;
  createdAt: string;
}

const STORAGE_KEY = "formaknot_custom_presets_v1";

export function listCustomPresets(toolSlug?: string): CustomPreset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomPreset[];
    if (!Array.isArray(parsed)) return [];
    return toolSlug ? parsed.filter((p) => p.toolSlug === toolSlug) : parsed;
  } catch {
    return [];
  }
}

export function saveCustomPreset(
  toolSlug: string,
  name: string,
  settings: Record<string, unknown>
): CustomPreset {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Preset name cannot be empty");
  }
  const existing = listCustomPresets();
  const item: CustomPreset = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    toolSlug,
    name: trimmed,
    settings,
    createdAt: new Date().toISOString(),
  };
  const next = [item, ...existing];
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return item;
}

export function deleteCustomPreset(id: string): void {
  if (typeof window === "undefined") return;
  const next = listCustomPresets().filter((p) => p.id !== id);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  void recordTombstone("settings", `preset:${id}`);
}
