"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronLeft, FileText, Globe, ImageIcon, KeyRound, Lock, Plus, Search, Settings2, StickyNote, Timer } from "lucide-react";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";
import type { ItemKind } from "@/lib/vault/domain/types";
import { ItemDetail } from "./ItemDetail";
import { ItemEditor } from "./ItemEditor";
import { ItemList } from "./ItemList";
import { VaultToolsDialog } from "./VaultToolsDialog";
import { btn, inputClass, useVaultCopy } from "./ui";

type Filter = "all" | ItemKind | "favorite" | "attention";
type Mode = { type: "view" } | { type: "new"; kind: ItemKind } | { type: "edit"; id: string };

function AutoLockBadge() {
  const c = useVaultCopy();
  const { lockDeadline } = useVaultSession();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!lockDeadline) return null;
  const sec = Math.max(0, Math.round((lockDeadline - now) / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(1, "0");
  const ss = String(sec % 60).padStart(2, "0");
  return (
    <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
      <Timer className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="hidden sm:inline">{c.autoLockIn}</span>
      <span className="font-mono" aria-label={`${c.autoLockIn} ${mm}:${ss}`}>{mm}:{ss}</span>
    </span>
  );
}

export function VaultWorkspace() {
  const c = useVaultCopy();
  const { summaries, findings, corruptIds, lock } = useVaultSession();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ type: "view" });
  const [addOpen, setAddOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);

  const attentionIds = useMemo(() => new Set(findings.map((f) => f.itemId)), [findings]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return summaries.filter((s) => {
      if (filter === "favorite" && !s.favorite) return false;
      if (filter === "attention" && !attentionIds.has(s.id)) return false;
      if ((filter === "login" || filter === "apiKey" || filter === "note" || filter === "image" || filter === "file") && s.kind !== filter) return false;
      if (!q) return true;
      const imageNames = (s.attachments ?? []).map((a) => a.name);
      return [s.title, s.subtitle, s.provider, s.project, s.envVarName, ...(s.urls ?? []), ...s.tags, ...imageNames]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [summaries, filter, query, attentionIds]);

  const selected = summaries.find((s) => s.id === selectedId) ?? null;
  const panelOpen = mode.type !== "view" || selected !== null;

  const chips: Array<[Filter, string, number]> = [
    ["all", c.all, summaries.length],
    ["login", c.logins, summaries.filter((s) => s.kind === "login").length],
    ["apiKey", c.apiKeys, summaries.filter((s) => s.kind === "apiKey").length],
    ["note", c.notes, summaries.filter((s) => s.kind === "note").length],
    ["image", c.images, summaries.filter((s) => s.kind === "image").length],
    ["file", c.documents, summaries.filter((s) => s.kind === "file").length],
    ["favorite", c.favorites, summaries.filter((s) => s.favorite).length],
    ["attention", c.attention, attentionIds.size],
  ];

  const startNew = (kind: ItemKind) => {
    setAddOpen(false);
    setSelectedId(null);
    setMode({ type: "new", kind });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <button type="button" onClick={() => setAddOpen((v) => !v)} aria-expanded={addOpen} aria-haspopup="menu" className={btn.primary}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {c.add}
          </button>
          {addOpen && (
            <div role="menu" className="absolute left-0 top-full z-20 mt-1 flex w-56 flex-col rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
              {([["login", c.addLogin, Globe], ["apiKey", c.addApiKey, KeyRound], ["note", c.addNote, StickyNote], ["image", c.addImage, ImageIcon], ["file", c.addDocument, FileText]] as const).map(
                ([kind, label, Icon]) => (
                  <button key={kind} role="menuitem" type="button" onClick={() => startNew(kind)} className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
                    <Icon className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    {label}
                  </button>
                )
              )}
            </div>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <AutoLockBadge />
          <button type="button" onClick={() => setToolsOpen(true)} className={btn.secondary} aria-label={c.tools}>
            <Settings2 className="h-4 w-4" aria-hidden="true" />
            <span className="hidden md:inline">{c.tools}</span>
          </button>
          <button type="button" onClick={lock} className={btn.ink}>
            <Lock className="h-4 w-4" aria-hidden="true" />
            {c.lock}
          </button>
        </div>
      </div>

      {corruptIds.length > 0 && (
        <p role="alert" className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {c.corrupt(corruptIds.length)}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <section className={`${panelOpen ? "hidden lg:flex" : "flex"} min-h-[28rem] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900`}>
          <div className="flex flex-col gap-3 border-b border-slate-200 p-3 dark:border-slate-800">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={c.search} aria-label={c.search} className={`${inputClass} pl-9`} />
            </div>
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={c.title}>
              {chips.map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={`inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors duration-200 ${
                    filter === key
                      ? key === "attention"
                        ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                        : "border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  }`}
                >
                  {label}
                  <span className="font-mono text-[10px] opacity-70">{count}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            <ItemList
              items={visible}
              selectedId={selectedId}
              attentionIds={attentionIds}
              emptyText={summaries.length === 0 ? c.empty : c.emptyFilter}
              onSelect={(id) => {
                setSelectedId(id);
                setMode({ type: "view" });
              }}
            />
          </div>
        </section>

        <section className={`${panelOpen ? "block" : "hidden lg:block"} rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900`}>
          {panelOpen && (
            <button
              type="button"
              onClick={() => {
                setMode({ type: "view" });
                setSelectedId(null);
              }}
              className="mb-3 inline-flex min-h-[44px] cursor-pointer items-center gap-1 text-sm font-semibold text-blue-700 lg:hidden dark:text-blue-400"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              {c.back}
            </button>
          )}
          {mode.type === "new" && (
            <ItemEditor
              key={`new-${mode.kind}`}
              kind={mode.kind}
              onSaved={(s) => {
                setMode({ type: "view" });
                setSelectedId(s.id);
              }}
              onCancel={() => setMode({ type: "view" })}
            />
          )}
          {mode.type === "edit" && selected && (
            <ItemEditor
              key={`edit-${mode.id}`}
              kind={selected.kind}
              editId={mode.id}
              onSaved={() => setMode({ type: "view" })}
              onCancel={() => setMode({ type: "view" })}
            />
          )}
          {mode.type === "view" && selected && (
            <ItemDetail
              key={selected.id}
              item={selected}
              findings={findings.filter((f) => f.itemId === selected.id)}
              onEdit={() => setMode({ type: "edit", id: selected.id })}
              onDeleted={() => setSelectedId(null)}
            />
          )}
          {mode.type === "view" && !selected && (
            <p className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">{c.selectItem}</p>
          )}
        </section>
      </div>

      <VaultToolsDialog open={toolsOpen} onClose={() => setToolsOpen(false)} />
    </div>
  );
}
