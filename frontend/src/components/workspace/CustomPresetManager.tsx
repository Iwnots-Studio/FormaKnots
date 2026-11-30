"use client";

import { useEffect, useState } from "react";
import { BookmarkPlus, Trash2 } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import {
  deleteCustomPreset,
  listCustomPresets,
  saveCustomPreset,
  type CustomPreset,
} from "@/lib/storage/customPresets";

export function CustomPresetManager({
  toolSlug,
  currentSettings,
  onLoadPreset,
}: {
  toolSlug: string;
  currentSettings: Record<string, unknown>;
  onLoadPreset: (settings: Record<string, unknown>) => void;
}) {
  const { t } = useAppPrefs();
  const [presets, setPresets] = useState<CustomPreset[]>([]);
  const [presetName, setPresetName] = useState("");

  useEffect(() => {
    queueMicrotask(() => {
      setPresets(listCustomPresets(toolSlug));
    });
  }, [toolSlug]);

  const handleSave = () => {
    if (!presetName.trim()) return;
    saveCustomPreset(toolSlug, presetName, currentSettings);
    setPresetName("");
    setPresets(listCustomPresets(toolSlug));
  };

  const handleDelete = (id: string) => {
    deleteCustomPreset(id);
    setPresets(listCustomPresets(toolSlug));
  };

  return (
    <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
      <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
        {t.savedPresetsLabel}
      </p>

      <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={presetName}
          onChange={(e) => setPresetName(e.target.value)}
          placeholder={t.presetNamePlaceholder}
          aria-label={t.presetNamePlaceholder}
          className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
        >
          <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
          {t.saveCustomPreset}
        </button>
      </div>

      {presets.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {presets.map((preset) => (
            <div
              key={preset.id}
              className="inline-flex items-center overflow-hidden rounded-lg border border-blue-200 bg-white dark:border-blue-900 dark:bg-slate-900"
            >
              <button
                type="button"
                onClick={() => onLoadPreset(preset.settings)}
                className="min-h-[38px] cursor-pointer px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/60"
              >
                {preset.name}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(preset.id)}
                aria-label={`Delete preset ${preset.name}`}
                className="min-h-[38px] cursor-pointer border-l border-blue-200 px-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:border-blue-900 dark:hover:bg-red-950/50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
