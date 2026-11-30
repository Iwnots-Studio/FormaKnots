"use client";

import { CheckCircle2, FileSearch, Loader2, XCircle } from "lucide-react";
import type {
  MediaJobProgressEvent,
  PdfCompareResult,
  PdfFormFieldInfo,
} from "@/lib/api/client";
import { ZoomablePreviewStage } from "@/components/shared/ZoomablePreviewFrame";

export function MediaSseProgressCard({
  progress,
  locale,
  onCancel,
}: {
  progress: MediaJobProgressEvent;
  locale: "en" | "id";
  onCancel: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900 dark:bg-blue-950/40"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-blue-900 dark:text-blue-200">
          {progress.status === "done" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          ) : (
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          )}
          <span>
            {progress.job_id === "wasm"
              ? locale === "id"
                ? "FFmpeg Browser WASM"
                : "Browser FFmpeg WASM"
              : locale === "id"
                ? "Streaming Progress Worker FFmpeg"
                : "Live Worker FFmpeg Progress"}{" "}
            — {Math.round(progress.progress)}%
          </span>
        </div>
        <div className="flex items-center gap-3">
          {progress.eta_sec !== null && progress.eta_sec > 0 && (
            <span className="font-mono text-xs text-blue-800 dark:text-blue-300">
              ETA ~{progress.eta_sec.toFixed(1)}s
            </span>
          )}
          {progress.job_id !== "wasm" && progress.status === "running" && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
            >
              <XCircle className="h-3.5 w-3.5" />
              {locale === "id" ? "Batalkan" : "Cancel"}
            </button>
          )}
        </div>
      </div>
      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-blue-200 dark:bg-blue-900/60">
        <div
          className="h-full rounded-full bg-blue-600 transition-all duration-200"
          style={{ width: `${Math.max(4, Math.min(100, progress.progress))}%` }}
        />
      </div>
    </div>
  );
}

export function PdfCompareResultPanel({
  result,
  locale,
}: {
  result: PdfCompareResult;
  locale: "en" | "id";
}) {
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
            {locale === "id" ? "Laporan Perbandingan PDF" : "PDF Comparison Report"}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            PDF A: {result.page_count_a} {locale === "id" ? "hal." : "pgs"} • PDF B:{" "}
            {result.page_count_b} {locale === "id" ? "hal." : "pgs"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-mono text-xs font-bold text-blue-800 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300">
            {result.similarity_percent.toFixed(1)}% {locale === "id" ? "Kemiripan" : "Match"}
          </span>
          <span
            className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-bold ${
              result.changed_pages.length === 0
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900 dark:bg-orange-950/60 dark:text-orange-300"
            }`}
          >
            {result.changed_pages.length === 0
              ? locale === "id"
                ? "Identik"
                : "Identical"
              : `${result.changed_pages.length} ${locale === "id" ? "Hal. Berbeda" : "Changed Page(s)"}`}
          </span>
        </div>
      </div>

      {result.visual_diffs.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {result.visual_diffs.map((vd) => (
            <div
              key={vd.page}
              className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-xs font-semibold dark:border-slate-800">
                <span>
                  {locale === "id" ? `Halaman #${vd.page}` : `Page #${vd.page}`}
                </span>
                <span
                  className={
                    vd.changed
                      ? "text-red-600 dark:text-red-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }
                >
                  {vd.changed
                    ? locale === "id"
                      ? "Piksel Berubah (Disorot Merah)"
                      : "Visual Diff Detected"
                    : locale === "id"
                      ? "Piksel Identik"
                      : "No Pixel Change"}
                </span>
              </div>
              <div className="p-3">
                <ZoomablePreviewStage
                  src={`data:image/png;base64,${vd.image_b64}`}
                  alt={`Visual pixel diff page ${vd.page}`}
                  locale={locale}
                  maxBoxW={560}
                  maxBoxH={660}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {result.text_diffs.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {locale === "id" ? "Diff Teks" : "Line-Level Text Diffs"}
          </p>
          {result.text_diffs.map((td) => (
            <pre
              key={td.page}
              className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-slate-100 dark:border-slate-700"
            >
              {`--- Page ${td.page} ---\n${td.diff}`}
            </pre>
          ))}
        </div>
      )}
    </div>
  );
}

export function PdfFormFieldsEditor({
  fields,
  values,
  flatten,
  inspecting,
  locale,
  onInspect,
  onChangeValue,
  onToggleFlatten,
}: {
  fields: PdfFormFieldInfo[];
  values: Record<string, string | boolean>;
  flatten: boolean;
  inspecting: boolean;
  locale: "en" | "id";
  onInspect: () => void;
  onChangeValue: (name: string, val: string | boolean) => void;
  onToggleFlatten: (next: boolean) => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
          {locale === "id" ? "Field AcroForm" : "AcroForm Fields"} ({fields.length})
        </span>
        <button
          type="button"
          onClick={onInspect}
          disabled={inspecting}
          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300"
        >
          {inspecting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileSearch className="h-3.5 w-3.5" />
          )}
          {locale === "id" ? "Pindai Field PDF" : "Scan PDF Form Fields"}
        </button>
      </div>

      {fields.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {locale === "id"
            ? "Klik 'Pindai Field PDF' untuk memuat kotak input AcroForm interaktif."
            : "Click 'Scan PDF Form Fields' to inspect fillable text, checkbox, and dropdown widgets."}
        </p>
      ) : (
        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
          {fields.map((field) => {
            const cur = values[field.name] ?? field.value ?? "";
            const isCheck = field.field_type.toLowerCase().includes("check");
            return (
              <div
                key={`${field.page}_${field.name}`}
                className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span className="truncate">{field.name}</span>
                  <span className="font-mono text-slate-400">
                    p.{field.page} • {field.field_type}
                  </span>
                </div>
                {isCheck ? (
                  <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(cur)}
                      onChange={(e) => onChangeValue(field.name, e.target.checked)}
                    />
                    {locale === "id" ? "Centang / Aktif" : "Checked"}
                  </label>
                ) : field.options.length > 0 ? (
                  <select
                    value={String(cur)}
                    onChange={(e) => onChangeValue(field.name, e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="">-- Select --</option>
                    {field.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={String(cur)}
                    onChange={(e) => onChangeValue(field.name, e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
        <input
          type="checkbox"
          checked={flatten}
          onChange={(e) => onToggleFlatten(e.target.checked)}
        />
        {locale === "id"
          ? "Flatten formulir (kunci isi agar tidak dapat diubah lagi)"
          : "Flatten filled widgets into non-editable PDF content"}
      </label>
    </div>
  );
}
