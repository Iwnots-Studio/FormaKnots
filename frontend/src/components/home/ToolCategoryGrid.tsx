"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Flame, LayoutGrid, List, Search } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  POPULAR_GROUP_META,
  POPULAR_TOOL_SLUGS,
  TOOLS_REGISTRY,
  getPopularTools,
  type ToolCategory,
  type ToolDefinition,
} from "@/lib/tools/registry";
import { ToolIcon } from "@/components/tools/ToolIcon";
import { Badge } from "@/components/ui/Button";

const POPULAR_SLUG_SET = new Set(POPULAR_TOOL_SLUGS);
type View = "grid" | "list";
const VIEW_KEY = "formaknot_tool_view";

function modeBadge(tool: ToolDefinition, locale: "en" | "id") {
  if (tool.executionMode === "browser") return <Badge tone="ok">{locale === "id" ? "Lokal" : "Local"}</Badge>;
  if (tool.executionMode === "hybrid") return <Badge tone="accent">Hybrid</Badge>;
  return <Badge>Worker</Badge>;
}

function ToolCard({ tool, locale, showPopularTag }: { tool: ToolDefinition; locale: "en" | "id"; showPopularTag: boolean }) {
  const catMeta = CATEGORY_META[tool.category];
  const href = tool.routeOverride || `/tools/${tool.slug}`;
  return (
    <Link
      href={href}
      className="group flex flex-col gap-3 rounded-lg border border-line bg-surface p-3.5 transition-colors hover:border-line-strong hover:bg-surface-2"
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`flex h-8 w-8 items-center justify-center rounded-md border ${catMeta.badgeClass}`}>
          <ToolIcon name={tool.iconName} className={`h-4 w-4 ${catMeta.iconColor}`} />
        </span>
        <div className="flex items-center gap-1">
          {showPopularTag && POPULAR_SLUG_SET.has(tool.slug) && (
            <Flame className="h-3.5 w-3.5 text-warn" aria-label={locale === "id" ? "Populer" : "Popular"} />
          )}
          {modeBadge(tool, locale)}
        </div>
      </div>
      <div>
        <h3 className="text-[13.5px] font-semibold text-fg">{tool.title[locale]}</h3>
        <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-fg-muted">{tool.shortDesc[locale]}</p>
      </div>
      <p className="mt-auto truncate font-mono text-[10.5px] text-fg-subtle">{tool.acceptedExtensions.join(" ")}</p>
    </Link>
  );
}

function ToolRow({ tool, locale }: { tool: ToolDefinition; locale: "en" | "id" }) {
  const catMeta = CATEGORY_META[tool.category];
  const href = tool.routeOverride || `/tools/${tool.slug}`;
  return (
    <Link
      href={href}
      className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-3 py-2 last:border-b-0 hover:bg-surface-2 md:grid-cols-[28px_minmax(0,14rem)_minmax(0,1fr)_10rem_auto]"
    >
      <span className={`flex h-7 w-7 items-center justify-center rounded-md border ${catMeta.badgeClass}`}>
        <ToolIcon name={tool.iconName} className={`h-3.5 w-3.5 ${catMeta.iconColor}`} />
      </span>
      <span className="truncate text-[13px] font-medium text-fg">{tool.title[locale]}</span>
      <span className="hidden truncate text-[12px] text-fg-muted md:block">{tool.shortDesc[locale]}</span>
      <span className="hidden truncate font-mono text-[10.5px] text-fg-subtle md:block">{tool.acceptedExtensions.join(" ")}</span>
      {modeBadge(tool, locale)}
    </Link>
  );
}

export function ToolCategoryGrid() {
  const { locale, t, strictBrowserOnly } = useAppPrefs();
  const [query, setQuery] = useState("");
  const [activeCat, setActiveCat] = useState<ToolCategory | "all" | "popular">("all");
  const [view, setView] = useState<View>("grid");

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = localStorage.getItem(VIEW_KEY);
        if (saved === "list" || saved === "grid") setView(saved);
      } catch {
        // storage unavailable: keep the default view
      }
    });
  }, []);
  const changeView = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // ignore
    }
  };

  const visibleBase = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLS_REGISTRY.filter((tool) => {
      if (strictBrowserOnly && tool.executionMode === "server") return false;
      if (!q) return true;
      return (
        tool.slug.includes(q) ||
        tool.title.en.toLowerCase().includes(q) ||
        tool.title.id.toLowerCase().includes(q) ||
        tool.shortDesc.en.toLowerCase().includes(q) ||
        tool.shortDesc.id.toLowerCase().includes(q) ||
        tool.acceptedExtensions.some((ext) => ext.includes(q))
      );
    });
  }, [query, strictBrowserOnly]);

  const countFor = (cat: ToolCategory) => visibleBase.filter((tool) => tool.category === cat).length;
  const popularTools = useMemo(() => getPopularTools(visibleBase), [visibleBase]);

  const sections = useMemo(() => {
    const pick = (cat: ToolCategory) => visibleBase.filter((tool) => tool.category === cat);
    if (activeCat === "popular") return [{ key: "popular", meta: POPULAR_GROUP_META, isPopular: true, tools: popularTools }];
    if (activeCat !== "all") return [{ key: activeCat, meta: CATEGORY_META[activeCat], isPopular: false, tools: pick(activeCat) }];
    if (query.trim()) return [{ key: "results", meta: null, isPopular: false, tools: visibleBase }];
    return [
      ...(popularTools.length ? [{ key: "popular", meta: POPULAR_GROUP_META, isPopular: true, tools: popularTools }] : []),
      ...CATEGORY_ORDER.map((cat) => ({ key: cat, meta: CATEGORY_META[cat], isPopular: false, tools: pick(cat) })).filter(
        (s) => s.tools.length > 0
      ),
    ];
  }, [activeCat, popularTools, query, visibleBase]);

  const navItem = (key: ToolCategory | "all" | "popular", label: string, count: number, icon?: React.ReactNode) => (
    <button
      key={key}
      type="button"
      aria-pressed={activeCat === key}
      aria-label={`${label} (${count})`}
      onClick={() => setActiveCat(key)}
      className={`flex h-9 w-auto shrink-0 cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-md px-2.5 text-left text-[12.5px] transition-colors lg:w-full ${
        activeCat === key ? "bg-surface-3 text-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg"
      }`}
    >
      <span className="flex items-center gap-2">
        {icon}
        {label}
      </span>
      <span className="font-mono text-[10.5px] text-fg-subtle">{count}</span>
    </button>
  );

  return (
    <section className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:px-8">
      <nav aria-label={locale === "id" ? "Kategori tool" : "Tool categories"} className="min-w-0 lg:sticky lg:top-20 lg:self-start">
        <p className="mb-2 hidden px-2.5 text-[12.5px] font-semibold text-fg-subtle lg:block">
          {locale === "id" ? "Kategori" : "Categories"}
        </p>
        <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0">
          {navItem("all", t.allCategories, visibleBase.length)}
          {navItem("popular", POPULAR_GROUP_META.label[locale], popularTools.length, <Flame className="h-3.5 w-3.5 text-warn" aria-hidden="true" />)}
          {CATEGORY_ORDER.map((cat) => navItem(cat, CATEGORY_META[cat].label[locale], countFor(cat)))}
        </div>
      </nav>

      <div className="min-w-0">
        <div className="mb-5 flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="h-9 w-full rounded-md border border-line bg-surface pl-8 pr-3 text-[13px] text-fg placeholder:text-fg-subtle hover:border-line-strong focus:border-accent focus:outline-none"
            />
          </div>
          <div className="flex rounded-md border border-line bg-surface p-0.5" role="group" aria-label={locale === "id" ? "Tampilan" : "View"}>
            {(["grid", "list"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                aria-label={v === "grid" ? (locale === "id" ? "Tampilan grid" : "Grid view") : locale === "id" ? "Tampilan daftar" : "List view"}
                onClick={() => changeView(v)}
                className={`inline-flex h-7 w-8 cursor-pointer items-center justify-center rounded-[4px] ${
                  view === v ? "bg-surface-3 text-fg" : "text-fg-subtle hover:text-fg"
                }`}
              >
                {v === "grid" ? <LayoutGrid className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
              </button>
            ))}
          </div>
        </div>

        {sections.every((s) => s.tools.length === 0) && (
          <p className="rounded-lg border border-dashed border-line px-4 py-10 text-center text-[13px] text-fg-muted">
            {locale === "id" ? "Tidak ada tool yang cocok." : "No matching tools."}
          </p>
        )}

        <div className="space-y-8">
          {sections.map(({ key, meta, isPopular, tools }) =>
            tools.length === 0 ? null : (
              <div key={key} data-category-section={activeCat === "all" && !query.trim() ? key : undefined}>
                {meta && (
                  <div className="mb-3 flex items-baseline gap-2.5">
                    <h2 className="text-[13px] font-semibold text-fg">{meta.label[locale]}</h2>
                    <span className="font-mono text-[11px] text-fg-subtle">{tools.length}</span>
                    <p className="hidden truncate text-[12px] text-fg-subtle md:block">{meta.subtitle[locale]}</p>
                  </div>
                )}
                {view === "grid" ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {tools.map((tool) => (
                      <ToolCard key={tool.slug} tool={tool} locale={locale} showPopularTag={!isPopular} />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-line bg-surface">
                    {tools.map((tool) => (
                      <ToolRow key={tool.slug} tool={tool} locale={locale} />
                    ))}
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </div>
    </section>
  );
}
