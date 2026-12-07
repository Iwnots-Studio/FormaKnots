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
    <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-xs font-semibold text-blue-700 dark:border-blue-900 dark:bg-blue-950/70 dark:text-blue-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {locale === "id"
                ? "Zero Paywall • Target Ukuran File • Mode Khusus Browser"
                : "Zero Paywalls • Exact Target Size • Browser-First Privacy"}
            </span>
          </div>

          <h1 className="mx-auto max-w-3xl text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl dark:text-slate-50">
            {t.heroTitle}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
            {t.heroSubtitle}
          </p>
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
          className={`mt-8 rounded-2xl border-2 border-dashed p-6 text-center sm:p-10 ${
            dragging
              ? "border-blue-600 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/40"
              : "border-slate-300 bg-slate-50 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-500"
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

          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-blue-600 text-white">
            <FolderUp className="h-7 w-7" aria-hidden="true" />
          </div>

          <p className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-50">
            {t.dropzoneTitle}
          </p>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{t.dropzoneHint}</p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-orange-700 px-6 text-sm font-semibold text-white transition-colors duration-200 hover:bg-orange-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
            >
              <FolderUp className="h-4 w-4" aria-hidden="true" />
              {t.browseFiles}
            </button>
            <Link
              href="/pipeline"
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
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
