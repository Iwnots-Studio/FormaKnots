"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, FolderUp, ShieldCheck, Server, Trash2, Workflow } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { detectSmartSuggestions, formatBytes } from "@/lib/tools/autoDetect";
import { useStagedFiles } from "@/lib/tools/StagedFilesContext";
import { ToolIcon } from "@/components/tools/ToolIcon";

export function HeroSmartDropzone() {
  const { locale, t, strictBrowserOnly } = useAppPrefs();
  const { stagedFiles, setStagedFiles, clearStagedFiles } = useStagedFiles();
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setStagedFiles(Array.from(list));
  };

  const detected = stagedFiles.length > 0 ? detectSmartSuggestions(stagedFiles) : null;

  return (
    <section className="border-b border-line bg-surface">
      <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="mb-3 inline-flex items-center gap-1.5 font-mono text-[11px] text-fg-subtle">
              <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
              {locale === "id"
                ? "Zero Paywall • Target Ukuran File • Mode Khusus Browser"
                : "Zero Paywalls • Exact Target Size • Browser-First Privacy"}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px] sm:leading-[1.15]">{t.heroTitle}</h1>
            <p className="mt-2 text-[14px] leading-relaxed text-fg-muted">{t.heroSubtitle}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-fg-subtle">
            <span>{locale === "id" ? "Tekan" : "Press"}</span>
            <kbd className="rounded border border-line bg-surface-3 px-1.5 py-0.5 text-fg-muted">Ctrl K</kbd>
            <span>{locale === "id" ? "untuk lompat ke tool mana pun" : "to jump to any tool"}</span>
          </div>
        </div>

        {/* Universal Auto-Detect Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`mt-6 flex flex-col gap-4 rounded-xl border border-dashed p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 ${
            dragging ? "border-accent bg-accent-soft/50" : "border-line-strong bg-canvas hover:border-accent"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            aria-label={t.browseFiles}
            className="sr-only"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-fg-muted">
              <FolderUp className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-fg">{t.dropzoneTitle}</p>
              <p className="mt-0.5 truncate font-mono text-[11px] text-fg-subtle">{t.dropzoneHint}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-medium text-accent-fg transition-colors hover:bg-accent-hover"
            >
              <FolderUp className="h-4 w-4" aria-hidden="true" />
              {t.browseFiles}
            </button>
            <Link
              href="/pipeline"
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 text-[13px] font-medium text-fg hover:border-line-strong"
            >
              <Workflow className="h-4 w-4" aria-hidden="true" />
              {t.sendToPipeline}
            </Link>
          </div>
        </div>

        {/* Smart Auto-Detected Recommendations */}
        {detected && (
          <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50/60 p-5 dark:border-blue-900 dark:bg-blue-950/30">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  {t.smartDetectedHeading}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {detected.summary.count}{" "}
                  {locale === "id" ? "file dipilih" : "file(s) staged"} •{" "}
                  <span className="font-mono font-semibold">
                    {formatBytes(detected.summary.totalBytes)}
                  </span>{" "}
                  • {detected.summary.extensions.join(", ")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/pipeline"
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.sendToPipeline}
                </Link>
                <button
                  type="button"
                  onClick={clearStagedFiles}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.clearFiles}
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {detected.suggestions.map(({ tool, reasonEn, reasonId }) => {
                const blockedByStrict = strictBrowserOnly && tool.executionMode === "server";
                const href = tool.routeOverride || `/tools/${tool.slug}`;
                return (
                  <Link
                    key={tool.slug}
                    href={blockedByStrict ? "#" : href}
                    aria-disabled={blockedByStrict}
                    onClick={(e) => {
                      if (blockedByStrict) e.preventDefault();
                    }}
                    className={`group flex flex-col justify-between rounded-xl border p-4 transition-colors duration-200 ${
                      blockedByStrict
                        ? "cursor-not-allowed border-slate-200 bg-slate-100/70 opacity-60 dark:border-slate-800 dark:bg-slate-900/50"
                        : "cursor-pointer border-slate-200 bg-white hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-400"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-50">
                          <ToolIcon name={tool.iconName} className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                          {tool.title[locale]}
                        </span>
                        {tool.executionMode === "browser" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            <ShieldCheck className="h-3 w-3" />
                            Local
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            <Server className="h-3 w-3" />
                            {tool.executionMode === "hybrid" ? "Hybrid" : "Worker"}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                        {locale === "id" ? reasonId : reasonEn}
                      </p>
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 group-hover:underline dark:text-blue-400">
                      {blockedByStrict
                        ? locale === "id"
                          ? "Nonaktif di Mode Khusus Browser"
                          : "Disabled in Browser-Only Mode"
                        : locale === "id"
                          ? "Buka dengan file ini"
                          : "Open with staged file(s)"}
                      {!blockedByStrict && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
