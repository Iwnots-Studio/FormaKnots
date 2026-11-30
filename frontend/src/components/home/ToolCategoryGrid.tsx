"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Flame, Search, ShieldCheck, Server } from "lucide-react";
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

const POPULAR_SLUG_SET = new Set(POPULAR_TOOL_SLUGS);

function ToolCard({
  tool,
  locale,
  showPopularTag = false,
}: {
  tool: ToolDefinition;
  locale: "en" | "id";
  showPopularTag?: boolean;
}) {
  const catMeta = CATEGORY_META[tool.category];
  const href = tool.routeOverride || `/tools/${tool.slug}`;
  const isPopular = showPopularTag && POPULAR_SLUG_SET.has(tool.slug);

  return (
    <Link
      href={href}
      className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors duration-200 hover:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <span className={`flex h-11 w-11 items-center justify-center rounded-xl border ${catMeta.badgeClass}`}>
            <ToolIcon name={tool.iconName} className={`h-5 w-5 ${catMeta.iconColor}`} />
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {tool.executionMode === "browser" ? (
              <>
                <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                {locale === "id" ? "Lokal" : "Browser"}
              </>
            ) : (
              <>
                <Server className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                {tool.executionMode === "hybrid" ? "Hybrid" : "Worker"}
              </>
            )}
          </span>
        </div>

        <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-blue-600 dark:text-slate-50 dark:group-hover:text-blue-400">
          {tool.title[locale]}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          {tool.shortDesc[locale]}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
        <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${catMeta.badgeClass}`}>
          {catMeta.label[locale]}
        </span>
        {isPopular && (
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
            <Flame className="h-3 w-3" aria-hidden="true" />
            {locale === "id" ? "Populer" : "Popular"}
          </span>
        )}
        {tool.supportsTargetSize && (
          <span className="rounded-md bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
            Target KB/MB
          </span>
        )}
      </div>
    </Link>
  );
}

export function ToolCategoryGrid() {
  const { locale, t, strictBrowserOnly } = useAppPrefs();
  const [query, setQuery] = useState("");
  const [activeCat, setActiveCat] = useState<ToolCategory | "all" | "popular">("all");

  const visibleBase = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLS_REGISTRY.filter((tool) => {
      if (strictBrowserOnly && tool.executionMode === "server") return false;
      if (!q) return true;
      return (
        tool.title.en.toLowerCase().includes(q) ||
        tool.title.id.toLowerCase().includes(q) ||
        tool.shortDesc.en.toLowerCase().includes(q) ||
        tool.shortDesc.id.toLowerCase().includes(q) ||
        tool.acceptedExtensions.some((ext) => ext.includes(q))
      );
    });
  }, [query, strictBrowserOnly]);

  const categoryCounts = useMemo(() => {
    const counts: Record<ToolCategory, number> = {
      compress: 0,
      "organize-edit": 0,
      "to-pdf": 0,
      "from-pdf": 0,
      "media-image": 0,
      "video-audio": 0,
      "security-ocr": 0,
    };
    for (const tool of visibleBase) {
      counts[tool.category] += 1;
    }
    return counts;
  }, [visibleBase]);

  const popularTools = useMemo(() => getPopularTools(visibleBase), [visibleBase]);

  const filteredTools = useMemo(() => {
    if (activeCat === "all") return visibleBase;
    if (activeCat === "popular") return popularTools;
    return visibleBase.filter((tool) => tool.category === activeCat);
  }, [activeCat, popularTools, visibleBase]);

  const groupedSections = useMemo(() => {
    if (activeCat !== "all" || query.trim() !== "") return null;
    const sections: Array<{
      key: string;
      meta: { label: Record<"en" | "id", string>; subtitle: Record<"en" | "id", string>; badgeClass: string };
      isPopular: boolean;
      tools: ToolDefinition[];
    }> = [];

    if (popularTools.length > 0) {
      sections.push({
        key: "popular",
        meta: POPULAR_GROUP_META,
        isPopular: true,
        tools: popularTools,
      });
    }

    for (const cat of CATEGORY_ORDER) {
      const catTools = visibleBase.filter((tool) => tool.category === cat);
      if (catTools.length > 0) {
        sections.push({
          key: cat,
          meta: CATEGORY_META[cat],
          isPopular: false,
          tools: catTools,
        });
      }
    }

    return sections;
  }, [activeCat, popularTools, query, visibleBase]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      {/* Search + Category Filter Pills */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveCat("all")}
            className={`min-h-[38px] cursor-pointer rounded-full border px-3.5 text-xs font-semibold ${
              activeCat === "all"
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            }`}
          >
            {t.allCategories} ({visibleBase.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveCat("popular")}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold ${
              activeCat === "popular"
                ? "border-amber-700 bg-amber-700 text-white"
                : "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950/80"
            }`}
          >
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            {POPULAR_GROUP_META.label[locale]} ({popularTools.length})
          </button>
          {CATEGORY_ORDER.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCat(cat)}
              className={`min-h-[38px] cursor-pointer rounded-full border px-3.5 text-xs font-semibold ${
                activeCat === cat
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              {CATEGORY_META[cat].label[locale]} ({categoryCounts[cat]})
            </button>
          ))}
        </div>
      </div>

      {/* Grouped Category Sections (All View) or Flat Filtered Grid (Search / Category Tab) */}
      {groupedSections ? (
        <div className="mt-10 space-y-10">
          {groupedSections.map(({ key, meta, isPopular, tools }) => (
            <div key={key} data-category-section={key} className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2.5">
                    {isPopular && (
                      <Flame className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    )}
                    <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                      {meta.label[locale]}
                    </h2>
                    <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${meta.badgeClass}`}>
                      {tools.length}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {meta.subtitle[locale]}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {tools.map((tool) => (
                  <ToolCard key={tool.slug} tool={tool} locale={locale} showPopularTag={!isPopular} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTools.map((tool) => (
            <ToolCard
              key={tool.slug}
              tool={tool}
              locale={locale}
              showPopularTag={activeCat !== "popular"}
            />
          ))}
        </div>
      )}
    </section>
  );
}
