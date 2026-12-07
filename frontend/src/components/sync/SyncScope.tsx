"use client";

import { Database, History, KeyRound, SlidersHorizontal, BellRing } from "lucide-react";
import type { SyncDomain } from "@/lib/sync/types";
import { syncCopy, type SyncLocale } from "@/lib/sync/copy";

const ICONS = { vault: KeyRound, reminders: BellRing, settings: SlidersHorizontal, history: History } as const;
const ORDER: SyncDomain[] = ["vault", "reminders", "settings", "history"];

export function SyncScope({
  locale,
  available,
  selected,
  onChange,
  disabled,
}: {
  locale: SyncLocale;
  available: SyncDomain[];
  selected: SyncDomain[];
  onChange: (next: SyncDomain[]) => void;
  disabled?: boolean;
}) {
  const c = syncCopy[locale];
  const toggle = (d: SyncDomain) => onChange(selected.includes(d) ? selected.filter((x) => x !== d) : [...selected, d]);

  return (
    <fieldset disabled={disabled} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-slate-900 dark:text-slate-50">
        <Database className="h-4 w-4 text-blue-600" aria-hidden="true" />
        {c.scopeTitle}
      </legend>
      <ul className="mt-1 space-y-1">
        {ORDER.map((d) => {
          const Icon = ICONS[d];
          const can = available.includes(d);
          const id = `sync-scope-${d}`;
          return (
            <li key={d}>
              <label
                htmlFor={id}
                className={`flex min-h-[44px] items-start gap-3 rounded-lg px-2 py-2 ${can ? "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900" : "opacity-60"}`}
              >
                <input
                  id={id}
                  type="checkbox"
                  checked={can && selected.includes(d)}
                  disabled={!can}
                  onChange={() => toggle(d)}
                  className="mt-1 h-5 w-5 shrink-0 accent-blue-600"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                    <Icon className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    {c.domain[d].label}
                  </span>
                  <span className="block text-xs text-slate-600 dark:text-slate-400">
                    {can ? c.domain[d].hint : c.vaultUnsupported}
                    {d === "history" && can ? ` ${c.historyWarn}` : ""}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
