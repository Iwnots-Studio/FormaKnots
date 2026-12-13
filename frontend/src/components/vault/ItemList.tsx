"use client";

import { AlertTriangle, FileText, Globe, ImageIcon, KeyRound, Paperclip, Star, StickyNote } from "lucide-react";
import type { ItemKind, ItemSummary } from "@/lib/vault/domain/types";
import { useVaultCopy } from "./ui";

export const KIND_ICON: Record<ItemKind, typeof Globe> = { login: Globe, apiKey: KeyRound, note: StickyNote, image: ImageIcon, file: FileText };

export const ENV_BADGE: Record<string, string> = {
  prod: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300",
  staging: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
  dev: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

export function ItemList({
  items,
  selectedId,
  attentionIds,
  onSelect,
  emptyText,
}: {
  items: ItemSummary[];
  selectedId: string | null;
  attentionIds: Set<string>;
  onSelect: (id: string) => void;
  emptyText: string;
}) {
  const c = useVaultCopy();
  if (items.length === 0) {
    return <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">{emptyText}</p>;
  }
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800" aria-label={c.title}>
      {items.map((it) => {
        const Icon = KIND_ICON[it.kind];
        const active = it.id === selectedId;
        return (
          <li key={it.id}>
            <button
              type="button"
              onClick={() => onSelect(it.id)}
              aria-current={active ? "true" : undefined}
              className={`flex min-h-[56px] w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 ${
                active ? "bg-blue-50 dark:bg-blue-950/50" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{it.title}</span>
                  {it.favorite && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label={c.favorite} />}
                </span>
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                  {it.subtitle ||
                    (it.attachments && it.kind === "image" ? c.imageCount(it.attachments.length) : "") ||
                    (it.attachments && it.kind === "file" ? c.fileCount(it.attachments.length) : "")}
                  {it.secretHint && <span className="font-mono"> ····{it.secretHint}</span>}
                </span>
              </span>
              {it.kind !== "image" && it.kind !== "file" && it.attachments && (
                <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400" aria-label={c.attachmentCount(it.attachments.length)}>
                  <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                  {it.attachments.length}
                </span>
              )}
              {it.environment && (
                <span className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${ENV_BADGE[it.environment]}`}>
                  {it.environment}
                </span>
              )}
              {attentionIds.has(it.id) && (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" aria-label={c.attention} />
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
