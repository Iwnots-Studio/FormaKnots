"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, History } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { INTENTS, hrefForTool, toolsForIntent, type IntentDef } from "@/lib/tools/intents";
import { TOOLS_REGISTRY, type ToolDefinition } from "@/lib/tools/registry";
import { listHistoryEntries } from "@/lib/storage/historyDb";
import { ToolIcon } from "@/components/tools/ToolIcon";

const VISIBLE_CHIPS = 5;

function ToolChip({ tool, locale }: { tool: ToolDefinition; locale: "en" | "id" }) {
  return (
    <Link
      href={hrefForTool(tool)}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[13px] text-fg transition-colors hover:border-line-strong hover:bg-surface-2"
    >
      <ToolIcon name={tool.iconName} className="h-3.5 w-3.5 shrink-0 text-fg-muted" />
      {tool.title[locale]}
    </Link>
  );
}

function IntentRow({ intent, tools, locale }: { intent: IntentDef; tools: ToolDefinition[]; locale: "en" | "id" }) {
  const [open, setOpen] = useState(false);
  const shown = open ? tools : tools.slice(0, VISIBLE_CHIPS);
  const more = tools.length - VISIBLE_CHIPS;
  const head = (
    <>
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ background: `var(--tint-${intent.id}-bg)`, color: `var(--tint-${intent.id}-fg)` }}
      >
        <ToolIcon name={intent.icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-[15px] font-semibold text-fg">
          {intent.label[locale]}
          {intent.href && <ArrowRight className="h-3.5 w-3.5 text-fg-subtle transition-transform group-hover:translate-x-0.5" aria-hidden="true" />}
        </span>
        <span className="block text-[13px] leading-snug text-fg-muted">{intent.hint[locale]}</span>
      </span>
    </>
  );

  return (
    <section id={`intent-${intent.id}`} aria-label={intent.label[locale]} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      {intent.href ? (
        <Link href={intent.href} className="group flex items-start gap-3 rounded-lg">
          {head}
        </Link>
      ) : (
        <div className="flex items-start gap-3">{head}</div>
      )}
      <div className="mt-3.5 flex flex-wrap gap-1.5">
        {shown.map((t) => (
          <ToolChip key={t.slug} tool={t} locale={locale} />
        ))}
        {more > 0 && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex min-h-9 cursor-pointer items-center rounded-lg px-2.5 text-[13px] font-medium text-accent hover:bg-accent-soft"
          >
            {open ? (locale === "id" ? "Lebih sedikit" : "Show less") : locale === "id" ? `+${more} lainnya` : `+${more} more`}
          </button>
        )}
      </div>
    </section>
  );
}

/** "What do you want to do?": plain-language intents, each with its tools one click away. */
export function IntentBoard() {
  const { locale, strictBrowserOnly } = useAppPrefs();
  const [recent, setRecent] = useState<ToolDefinition[]>([]);

  useEffect(() => {
    let alive = true;
    listHistoryEntries()
      .then((rows) => {
        const seen = new Set<string>();
        const bySlug = new Map(TOOLS_REGISTRY.map((t) => [t.slug, t]));
        const picks: ToolDefinition[] = [];
        for (const r of rows) {
          const tool = bySlug.get(r.toolSlug);
          if (!tool || seen.has(tool.slug)) continue;
          seen.add(tool.slug);
          picks.push(tool);
          if (picks.length >= 6) break;
        }
        if (alive) setRecent(picks);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const allowed = (t: ToolDefinition) => !(strictBrowserOnly && t.executionMode === "server");

  return (
    <section aria-labelledby="intent-board-title" className="mx-auto max-w-[1200px] px-4 pb-10 pt-6 sm:px-6 lg:px-8">
      {recent.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <span className="mr-1 inline-flex items-center gap-1.5 text-[13px] font-medium text-fg-muted">
            <History className="h-4 w-4" aria-hidden="true" />
            {locale === "id" ? "Baru dipakai" : "Recently used"}
          </span>
          {recent.map((t) => (
            <ToolChip key={t.slug} tool={t} locale={locale} />
          ))}
        </div>
      )}

      <h2 id="intent-board-title" className="text-[20px] font-bold tracking-[-0.01em] text-fg">
        {locale === "id" ? "Pilih tugas" : "Pick a task"}
      </h2>
      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
        {INTENTS.map((intent) => {
          const tools = toolsForIntent(intent, allowed);
          return tools.length ? <IntentRow key={intent.id} intent={intent} tools={tools} locale={locale} /> : null;
        })}
      </div>
    </section>
  );
}

export { INTENTS };
