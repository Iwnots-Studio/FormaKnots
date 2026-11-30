"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Download, Eye, Info, Wand2 } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { formatBytes } from "@/lib/tools/autoDetect";
import { resolveBlobPreview, type ResolvedBlobPreview } from "@/lib/tools/previewMedia";
import { PdfSlidesPreviewStage } from "@/components/shared/PdfSlidesPreviewStage";
import { ZoomablePreviewStage } from "@/components/shared/ZoomablePreviewFrame";
import { BgMaskEditor, type BgRemoveEditConfig } from "./BgMaskEditor";

export interface ProcessedItemResult {
  id: string;
  originalFile: File;
  outputBlob: Blob;
  outputFilename: string;
  originalBytes: number;
  outputBytes: number;
  savedPercent: number;
  targetReached: boolean | null;
  engineUsed: string;
  removedFields?: number;
  metadataBefore?: Record<string, string>;
  textPreview?: string;
  bgRemoveConfig?: BgRemoveEditConfig;
  maskAlphaSnapshot?: Uint8ClampedArray;
  bgEdited?: boolean;
}

export interface BeforeAfterInspectorProps {
  item: ProcessedItemResult;
  showCompareSlider?: boolean;
  allowBgTouchUp?: boolean;
  strictBrowserOnly?: boolean;
  onResolveBaseCutout?: (file: File) => Promise<Blob>;
  onUpdateResult?: (
    id: string,
    nextBlob: Blob,
    engineTag: string,
    alphaSnapshot: Uint8ClampedArray
  ) => void;
}

export function BeforeAfterInspector({
  item,
  showCompareSlider = true,
  allowBgTouchUp = false,
  strictBrowserOnly = false,
  onResolveBaseCutout,
  onUpdateResult,
}: BeforeAfterInspectorProps) {
  const { t, locale } = useAppPrefs();
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterPreview, setAfterPreview] = useState<ResolvedBlobPreview>({
    kind: "none",
    url: null,
    revoke: false,
  });
  const [editingMask, setEditingMask] = useState(false);

  useEffect(() => {
    let active = true;
    const objUrls: string[] = [];
    (async () => {
      const bPrev = showCompareSlider
        ? await resolveBlobPreview(item.originalFile, item.originalFile.name)
        : { kind: "none" as const, url: null, revoke: false };
      const aPrev = await resolveBlobPreview(item.outputBlob, item.outputFilename);
      if (!active) {
        if (bPrev.revoke && bPrev.url) URL.revokeObjectURL(bPrev.url);
        if (aPrev.revoke && aPrev.url) URL.revokeObjectURL(aPrev.url);
        return;
      }
      if (bPrev.revoke && bPrev.url) objUrls.push(bPrev.url);
      if (aPrev.revoke && aPrev.url) objUrls.push(aPrev.url);
      setBeforeUrl(bPrev.kind === "image" ? bPrev.url : null);
      setAfterPreview(aPrev);
    })();
    return () => {
      active = false;
      objUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [item, showCompareSlider]);

  const downloadOne = () => {
    const url = URL.createObjectURL(item.outputBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = item.outputFilename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-50">
            <Eye className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            {showCompareSlider
              ? t.beforeAfterTitle
              : locale === "id"
                ? "Pratinjau Hasil"
                : "Result Preview"}
            : <span className="font-mono text-sm">{item.outputFilename}</span>
          </h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {t.engineLabel}: <span className="font-mono font-semibold">{item.engineUsed}</span>
            {item.bgEdited && (
              <span className="ml-2 inline-flex items-center rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                {locale === "id" ? "Area Diedit" : "Refined"}
              </span>
            )}
            {item.removedFields !== undefined &&
              ` • ${item.removedFields} ${locale === "id" ? "tag metadata dihapus" : "metadata fields stripped"}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowBgTouchUp && afterPreview.kind === "image" && (
            <button
              type="button"
              onClick={() => setEditingMask((v) => !v)}
              aria-pressed={editingMask}
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-sm font-semibold transition-colors duration-200 ${
                editingMask
                  ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
                  : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <Wand2 className="h-4 w-4" aria-hidden="true" />
              {editingMask
                ? locale === "id"
                  ? "Tutup Editor Area"
                  : "Close Touch-Up"
                : locale === "id"
                  ? "Magic Restore / Hapus"
                  : "Magic Restore / Erase"}
            </button>
          )}

          <button
            type="button"
            onClick={downloadOne}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-blue-700"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {locale === "id" ? "Unduh" : "Download"}
          </button>
        </div>
      </div>

      {/* Size Metrics Bar */}
      <div className="mt-4 grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center dark:border-slate-800 dark:bg-slate-950/60">
        <div>
          <p className="text-[11px] font-medium uppercase text-slate-500 dark:text-slate-400">
            {t.originalLabel}
          </p>
          <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-slate-50">
            {formatBytes(item.originalBytes)}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase text-slate-500 dark:text-slate-400">
            {t.outputLabel}
          </p>
          <p className="mt-0.5 font-mono text-sm font-bold text-blue-600 dark:text-blue-400">
            {formatBytes(item.outputBytes)}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase text-slate-500 dark:text-slate-400">
            {t.savedLabel}
          </p>
          <p className="mt-0.5 font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">
            -{item.savedPercent}%
          </p>
        </div>
      </div>

      {item.targetReached !== null && (
        <div
          className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
            item.targetReached
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
              : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
          }`}
        >
          {item.targetReached ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <Info className="h-4 w-4 shrink-0" />
          )}
          <span>{item.targetReached ? t.targetReachedYes : t.targetReachedNo}</span>
        </div>
      )}

      {/* Visual Aspect-Fitted Zoom/Pan Inspector & Media Previews or Magic Mask Editor */}
      {editingMask && allowBgTouchUp && afterPreview.kind === "image" && (
        <BgMaskEditor
          originalFile={item.originalFile}
          currentResultBlob={item.outputBlob}
          initialAlphaMask={item.maskAlphaSnapshot}
          config={
            item.bgRemoveConfig ?? {
              bgMode: "transparent",
              bgColorHex: "#FFFFFF",
              bgBlurRadius: 18,
              featherPx: 1,
              outputFormat: "png",
            }
          }
          locale={locale}
          strictBrowserOnly={strictBrowserOnly}
          onResolveBaseCutout={onResolveBaseCutout}
          onApplyEditedBlob={(nextBlob, engineTag, alphaSnapshot) => {
            onUpdateResult?.(item.id, nextBlob, engineTag, alphaSnapshot);
            setEditingMask(false);
          }}
          onCancel={() => setEditingMask(false)}
        />
      )}

      {!editingMask && afterPreview.kind === "pdf" && (
        <div className="mt-4">
          <PdfSlidesPreviewStage
            blob={item.outputBlob}
            beforeBlob={showCompareSlider ? item.originalFile : null}
            filename={item.outputFilename}
            showCompareSlider={showCompareSlider}
            originalLabel={t.originalLabel}
            outputLabel={t.outputLabel}
            locale={locale}
            maxBoxW={920}
            maxBoxH={740}
          />
        </div>
      )}

      {!editingMask && afterPreview.kind === "image" && afterPreview.url && (
        <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/50">
          <ZoomablePreviewStage
            src={afterPreview.url}
            beforeSrc={showCompareSlider ? beforeUrl : null}
            alt={`Processed output ${item.outputFilename}`}
            beforeAlt={`Original input ${item.originalFile.name}`}
            originalLabel={t.originalLabel}
            outputLabel={t.outputLabel}
            locale={locale}
            maxBoxW={920}
            maxBoxH={720}
            checkerboard
          />
        </div>
      )}

      {afterPreview.kind === "video" && afterPreview.url && (
        <div className="mt-4 flex justify-center">
          <video
            src={afterPreview.url}
            controls
            playsInline
            className="max-h-[380px] max-w-full rounded-lg border border-slate-200 bg-black dark:border-slate-700"
          />
        </div>
      )}

      {afterPreview.kind === "audio" && afterPreview.url && (
        <div className="mt-4">
          <audio src={afterPreview.url} controls className="w-full" />
        </div>
      )}

      {item.textPreview && (
        <div className="mt-4">
          <p className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            {locale === "id" ? "Pratinjau Teks Hasil:" : "Extracted Text Preview:"}
          </p>
          <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
            {item.textPreview.slice(0, 2000)}
          </pre>
        </div>
      )}

      {item.metadataBefore && Object.keys(item.metadataBefore).length > 0 && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {locale === "id" ? "Tag Metadata yang Dihapus:" : "Stripped Metadata Tags:"}
          </p>
          <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
            {Object.entries(item.metadataBefore)
              .slice(0, 8)
              .map(([k, v]) => (
                <div key={k} className="truncate font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{k}:</span> {v}
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
