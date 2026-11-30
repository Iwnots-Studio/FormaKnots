"use client";

import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
} from "lucide-react";
import {
  renderPdfPageFromDoc,
  type RenderedPdfSlide,
} from "@/lib/tools/previewMedia";
import { ZoomablePreviewStage } from "./ZoomablePreviewFrame";

export interface PdfSlidesPreviewStageProps {
  blob: Blob;
  beforeBlob?: Blob | null;
  filename: string;
  showCompareSlider?: boolean;
  originalLabel?: string;
  outputLabel?: string;
  locale?: "en" | "id";
  maxBoxW?: number;
  maxBoxH?: number;
}

const MAX_RENDERED_SLIDES = 48;

export function PdfSlidesPreviewStage({
  blob,
  beforeBlob = null,
  filename,
  showCompareSlider = false,
  originalLabel = "Before",
  outputLabel = "After",
  locale = "en",
  maxBoxW = 920,
  maxBoxH = 740,
}: PdfSlidesPreviewStageProps) {
  const [slides, setSlides] = useState<RenderedPdfSlide[]>([]);
  const [beforeSlides, setBeforeSlides] = useState<Record<number, string>>({});
  const [totalPages, setTotalPages] = useState(0);
  const [activePage, setActivePage] = useState(1);
  const [viewMode, setViewMode] = useState<"focus" | "grid">("focus");
  const [compareOverride, setCompareOverride] = useState<boolean | null>(null);
  const compareActive = compareOverride ?? Boolean(showCompareSlider && beforeBlob);
  const [loading, setLoading] = useState(true);
  const [lockedOrErr, setLockedOrErr] = useState<string | null>(null);

  // Progressive rendering of ALL pages/slides in output PDF (plus optional Before pages)
  useEffect(() => {
    let active = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let outDoc: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let inDoc: any = null;

    (async () => {
      setLoading(true);
      setLockedOrErr(null);
      setSlides([]);
      setBeforeSlides({});
      setTotalPages(0);
      setActivePage(1);

      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        outDoc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
        if (!active) return;

        const pageCount: number = outDoc.numPages || 1;
        setTotalPages(pageCount);

        const cap = Math.min(pageCount, MAX_RENDERED_SLIDES);
        const first = await renderPdfPageFromDoc(outDoc, 1, 1.6);
        if (!active) return;
        if (first) {
          setSlides([first]);
        }
        setLoading(false);

        if (showCompareSlider && beforeBlob) {
          try {
            inDoc = await pdfjs.getDocument({ data: await beforeBlob.arrayBuffer() }).promise;
            const beforeFirst = await renderPdfPageFromDoc(inDoc, 1, 1.6);
            if (active && beforeFirst) {
              setBeforeSlides({ 1: beforeFirst.url });
            }
          } catch {
            // Original PDF unavailable or password-protected; skip compare silently
          }
        }

        // Render remaining slides 2..N seamlessly so every slide appears in the review section
        for (let p = 2; p <= cap; p += 1) {
          if (!active) break;
          const rendered = await renderPdfPageFromDoc(outDoc, p, 1.55);
          if (!active) break;
          if (rendered) {
            setSlides((prev) => [...prev, rendered]);
          }
          if (inDoc && p <= (inDoc.numPages || 0)) {
            const bRendered = await renderPdfPageFromDoc(inDoc, p, 1.55);
            if (active && bRendered) {
              setBeforeSlides((prev) => ({ ...prev, [p]: bRendered.url }));
            }
          }
        }
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "";
        if (/password/i.test(msg)) {
          setLockedOrErr(
            locale === "id"
              ? "PDF dilindungi kata sandi — unduh file ini dan masukkan kata sandi untuk membukanya."
              : "Password-protected PDF — download this file to open it with your password."
          );
        } else {
          setLockedOrErr(
            locale === "id"
              ? "Gagal memuat pratinjau halaman PDF."
              : "Unable to render PDF slide previews."
          );
        }
        setLoading(false);
      }
    })();

    return () => {
      active = false;
      try {
        outDoc?.destroy?.();
        inDoc?.destroy?.();
      } catch {
        // ignore pdf.js cleanup race
      }
    };
  }, [blob, beforeBlob, showCompareSlider, locale]);

  if (lockedOrErr) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-8 text-center dark:border-slate-800 dark:bg-slate-950/60">
        <Lock className="h-6 w-6 text-amber-600 dark:text-amber-400" />
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{filename}</p>
        <p className="max-w-md text-xs text-slate-600 dark:text-slate-400">{lockedOrErr}</p>
      </div>
    );
  }

  if (loading && slides.length === 0) {
    return (
      <div className="flex min-h-[360px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-8 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
        <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
        {locale === "id" ? "Merender seluruh halaman / slide PDF..." : "Rendering all PDF slides..."}
      </div>
    );
  }

  const currentSlide = slides.find((s) => s.pageNum === activePage) ?? slides[0];
  const canCompare = Boolean(showCompareSlider && beforeBlob && beforeSlides[activePage]);

  return (
    <div data-testid="pdf-slides-preview" className="space-y-3">
      {/* Top Slide Controls & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white px-2.5 py-1 text-xs font-bold text-slate-800 shadow-xs ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700">
            <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            {totalPages > 1
              ? locale === "id"
                ? `Halaman ${activePage} / ${totalPages}`
                : `Slide ${activePage} / ${totalPages}`
              : locale === "id"
                ? `1 Halaman`
                : `1 Page`}
          </span>

          {totalPages > 1 && viewMode === "focus" && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={activePage <= 1}
                onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                aria-label="Previous PDF slide"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={activePage >= totalPages}
                onClick={() => setActivePage((p) => Math.min(slides.length, p + 1))}
                aria-label="Next PDF slide"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {totalPages > MAX_RENDERED_SLIDES && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {locale === "id"
                ? `(Menampilkan ${MAX_RENDERED_SLIDES} slide pertama dari ${totalPages})`
                : `(Showing first ${MAX_RENDERED_SLIDES} of ${totalPages} slides)`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showCompareSlider && beforeBlob && (
            <button
              type="button"
              onClick={() => setCompareOverride(!compareActive)}
              aria-pressed={compareActive}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                compareActive
                  ? "border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              {compareActive
                ? locale === "id"
                  ? "Bandingkan Asli vs Hasil"
                  : "Before vs After Split"
                : locale === "id"
                  ? "Mode Bandingkan"
                  : "Enable Split Compare"}
            </button>
          )}

          {totalPages > 1 && (
            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setViewMode("focus")}
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs font-semibold ${
                  viewMode === "focus"
                    ? "bg-blue-600 text-white"
                    : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <Maximize2 className="h-3 w-3" />
                {locale === "id" ? "Fokus" : "Focus"}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs font-semibold ${
                  viewMode === "grid"
                    ? "bg-blue-600 text-white"
                    : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <LayoutGrid className="h-3 w-3" />
                {locale === "id" ? `Semua Slide (${totalPages})` : `All Slides (${totalPages})`}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mode 1: Large Aspect-Fitted Focus View + Visible Slide List */}
      {viewMode === "focus" && currentSlide && (
        <div
          className={
            totalPages > 1
              ? "grid grid-cols-1 gap-4 lg:grid-cols-12"
              : "rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/50"
          }
        >
          <div
            className={
              totalPages > 1
                ? "rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 lg:col-span-9 dark:border-slate-800 dark:bg-slate-950/50"
                : ""
            }
          >
            <ZoomablePreviewStage
              src={currentSlide.url}
              beforeSrc={compareActive && canCompare ? beforeSlides[activePage] : null}
              alt={`${filename} — Page ${currentSlide.pageNum}`}
              beforeAlt={`Original ${filename} — Page ${currentSlide.pageNum}`}
              originalLabel={originalLabel}
              outputLabel={outputLabel}
              locale={locale}
              maxBoxW={totalPages > 1 ? Math.min(maxBoxW, 820) : maxBoxW}
              maxBoxH={maxBoxH}
            />
          </div>

          {totalPages > 1 && (
            <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 lg:col-span-3 dark:border-slate-800 dark:bg-slate-950/50">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                {locale === "id" ? `Semua Slide (${slides.length})` : `All Slides (${slides.length})`}
              </p>
              <div className="grid max-h-[720px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 lg:grid-cols-1">
                {slides.map((s) => {
                  const selected = s.pageNum === activePage;
                  return (
                    <button
                      key={s.pageNum}
                      type="button"
                      data-pdf-slide-item={s.pageNum}
                      onClick={() => setActivePage(s.pageNum)}
                      className={`group flex flex-col items-center rounded-lg border p-2 transition-colors cursor-pointer ${
                        selected
                          ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-500 dark:bg-blue-950/50"
                          : "border-slate-200 bg-white hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900"
                      }`}
                    >
                      <div
                        style={{ aspectRatio: `${s.width} / ${s.height}` }}
                        className="w-full max-w-[170px] overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-700"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={s.url}
                          alt={`Slide #${s.pageNum}`}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <span
                        className={`mt-1.5 text-[11px] font-bold ${
                          selected
                            ? "text-blue-700 dark:text-blue-300"
                            : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {locale === "id" ? `Slide #${s.pageNum}` : `Slide #${s.pageNum}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Full Multi-Slide Grid */}
      {viewMode === "grid" && (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 md:grid-cols-2 xl:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/50">
          {slides.map((s) => (
            <button
              key={s.pageNum}
              type="button"
              data-pdf-slide-item={s.pageNum}
              onClick={() => {
                setActivePage(s.pageNum);
                setViewMode("focus");
              }}
              className={`flex flex-col items-center rounded-xl border p-3 text-left transition-shadow hover:shadow-md cursor-pointer ${
                s.pageNum === activePage
                  ? "border-blue-600 bg-white ring-1 ring-blue-500 dark:bg-slate-900"
                  : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
              }`}
            >
              <div className="mb-2 flex w-full items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>
                  {locale === "id" ? `Slide #${s.pageNum}` : `Slide #${s.pageNum}`}
                </span>
                <span className="font-mono text-[11px] font-normal text-slate-500">
                  {s.width}×{s.height}
                </span>
              </div>
              <div
                style={{ aspectRatio: `${s.width} / ${s.height}` }}
                className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={s.url}
                  alt={`Slide #${s.pageNum}`}
                  className="h-full w-full object-contain"
                />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
