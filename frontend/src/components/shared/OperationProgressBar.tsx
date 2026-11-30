"use client";

import { AlertCircle, CheckCircle2, Clock, Loader2 } from "lucide-react";

export type ProgressStage = "queued" | "uploading" | "processing" | "done" | "error";

export interface FileProgressState {
  percent: number;
  stage: ProgressStage;
  detail?: string;
}

export interface OverallOperationProgress {
  percent: number;
  currentFileIndex: number;
  totalFiles: number;
  activeLabel: string;
  stage: ProgressStage;
}

export function InlineFileProgress({
  state,
  locale,
}: {
  state: FileProgressState;
  locale: "en" | "id";
}) {
  const pct = Math.max(0, Math.min(100, Math.round(state.percent)));
  const stageText = (() => {
    if (state.detail) return state.detail;
    switch (state.stage) {
      case "queued":
        return locale === "id" ? "Antrean" : "Queued";
      case "uploading":
        return locale === "id" ? `Unggah ${pct}%` : `Uploading ${pct}%`;
      case "processing":
        return locale === "id" ? `Proses ${pct}%` : `Processing ${pct}%`;
      case "done":
        return locale === "id" ? "Selesai 100%" : "Done 100%";
      case "error":
        return locale === "id" ? "Gagal" : "Error";
    }
  })();

  const barColor =
    state.stage === "done"
      ? "bg-emerald-600"
      : state.stage === "error"
        ? "bg-red-600"
        : "bg-blue-600";

  return (
    <div
      className="flex shrink-0 flex-col items-end gap-1 min-w-[96px] sm:min-w-[128px]"
      aria-live="polite"
    >
      <div className="flex items-center gap-1.5 text-[11px] font-semibold leading-none text-slate-700 dark:text-slate-200">
        {state.stage === "done" ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
        ) : state.stage === "error" ? (
          <AlertCircle className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
        ) : state.stage === "queued" ? (
          <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        ) : (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" aria-hidden="true" />
        )}
        <span className="font-mono whitespace-nowrap">{stageText}</span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={stageText}
        className="h-1.5 w-24 sm:w-32 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-out ${barColor}`}
          style={{ width: `${state.stage === "queued" ? 6 : Math.max(4, pct)}%` }}
        />
      </div>
    </div>
  );
}

export function OperationProgressBanner({
  progress,
  locale,
}: {
  progress: OverallOperationProgress;
  locale: "en" | "id";
}) {
  const pct = Math.max(0, Math.min(100, Math.round(progress.percent)));
  const isDone = progress.stage === "done";
  const isError = progress.stage === "error";

  const wrapperClass = isDone
    ? "border-emerald-200 bg-emerald-50/80 dark:border-emerald-900 dark:bg-emerald-950/40"
    : isError
      ? "border-red-200 bg-red-50/80 dark:border-red-900 dark:bg-red-950/40"
      : "border-blue-200 bg-blue-50/80 dark:border-blue-900 dark:bg-blue-950/40";

  const textClass = isDone
    ? "text-emerald-900 dark:text-emerald-200"
    : isError
      ? "text-red-900 dark:text-red-200"
      : "text-blue-900 dark:text-blue-200";

  const trackClass = isDone
    ? "bg-emerald-200 dark:bg-emerald-900/60"
    : isError
      ? "bg-red-200 dark:bg-red-900/60"
      : "bg-blue-200 dark:bg-blue-900/60";

  const fillClass = isDone
    ? "bg-emerald-600"
    : isError
      ? "bg-red-600"
      : "bg-blue-600";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border p-3.5 ${wrapperClass}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className={`flex min-w-0 items-center gap-2 text-xs font-bold ${textClass}`}>
          {isDone ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : isError ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          ) : (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600" aria-hidden="true" />
          )}
          <span className="truncate">{progress.activeLabel}</span>
        </div>
        <div className={`flex shrink-0 items-center gap-2 font-mono text-xs font-bold ${textClass}`}>
          {progress.totalFiles > 1 && (
            <span>
              {Math.min(progress.currentFileIndex, progress.totalFiles)}/{progress.totalFiles}{" "}
              {locale === "id" ? "file" : "files"}
            </span>
          )}
          <span>{pct}%</span>
        </div>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`mt-2 h-2 w-full overflow-hidden rounded-full ${trackClass}`}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-100 ease-out ${fillClass}`}
          style={{ width: `${Math.max(4, pct)}%` }}
        />
      </div>
    </div>
  );
}
