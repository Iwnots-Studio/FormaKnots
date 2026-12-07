"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, Download, FolderCog, Loader2, Share2, X } from "lucide-react";
import {
  canShareExportedFiles,
  clearAndroidDefaultSaveFolder,
  getAndroidDefaultSaveFolder,
  getPlatformKind,
  pickAndroidDefaultSaveFolder,
  saveExportedBlob,
  shareExportedBlob,
  type AndroidFolderPreference,
  type ExportOutcome,
} from "@/lib/platform/runtime";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";

export interface ExportActionsProps {
  blob?: Blob;
  filename: string;
  /** Optional lazy producer for batch ZIP packaging on click. */
  onPrepareExport?: () => Promise<{ blob: Blob; filename: string }>;
  downloadLabel?: string;
  downloadIcon?: ReactNode;
  primaryButtonClassName?: string;
  shareButtonClassName?: string;
  compact?: boolean;
}

export function ExportActions({
  blob,
  filename,
  onPrepareExport,
  downloadLabel,
  downloadIcon,
  primaryButtonClassName,
  shareButtonClassName,
  compact = false,
}: ExportActionsProps) {
  const { locale } = useAppPrefs();
  const [busyMode, setBusyMode] = useState<"save" | "share" | null>(null);
  const [outcomeMsg, setOutcomeMsg] = useState<string | null>(null);
  const [isAndroidCap, setIsAndroidCap] = useState(false);
  const [shareAvailable, setShareAvailable] = useState(false);
  const [savedFolder, setSavedFolder] = useState<AndroidFolderPreference | null>(null);

  useEffect(() => {
    const sync = () => {
      const kind = getPlatformKind();
      setIsAndroidCap(kind === "capacitor");
      setShareAvailable(canShareExportedFiles());
      if (kind === "capacitor") {
        setSavedFolder(getAndroidDefaultSaveFolder());
      }
    };
    sync();
    window.addEventListener("formaknot:android-folder-changed", sync);
    return () => window.removeEventListener("formaknot:android-folder-changed", sync);
  }, []);

  const resolvePayload = async (): Promise<{ blob: Blob; filename: string } | null> => {
    if (onPrepareExport) {
      return onPrepareExport();
    }
    if (!blob) return null;
    return { blob, filename };
  };

  const handleSave = async () => {
    setBusyMode("save");
    setOutcomeMsg(null);
    try {
      const payload = await resolvePayload();
      if (!payload) return;
      const res: ExportOutcome = await saveExportedBlob(payload.blob, payload.filename);
      if (res.status === "saved") {
        setOutcomeMsg(
          locale === "id"
            ? `Tersimpan${res.folder ? ` di ${res.folder}` : ""}: ${res.filename || payload.filename}`
            : `Saved${res.folder ? ` to ${res.folder}` : ""}: ${res.filename || payload.filename}`
        );
      } else if (res.status === "error") {
        setOutcomeMsg(
          locale === "id" ? "Gagal menyimpan file ke penyimpanan." : "Could not save file."
        );
      }
    } finally {
      setBusyMode(null);
    }
  };

  const handleShare = async () => {
    setBusyMode("share");
    setOutcomeMsg(null);
    try {
      const payload = await resolvePayload();
      if (!payload) return;
      const res = await shareExportedBlob(payload.blob, payload.filename);
      if (res.status === "error") {
        setOutcomeMsg(
          locale === "id" ? "Gagal membuka menu bagikan." : "Could not open share sheet."
        );
      }
    } finally {
      setBusyMode(null);
    }
  };

  const handleChooseFolder = async () => {
    const next = await pickAndroidDefaultSaveFolder();
    setSavedFolder(next);
  };

  const handleResetFolder = () => {
    clearAndroidDefaultSaveFolder();
    setSavedFolder(null);
  };

  const minH = compact ? "min-h-[40px]" : "min-h-[44px]";
  const basePrimary =
    primaryButtonClassName ||
    `inline-flex ${minH} cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition-colors duration-200 hover:bg-blue-700 disabled:opacity-60`;
  const baseShare =
    shareButtonClassName ||
    `inline-flex ${minH} cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-800 transition-colors duration-200 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800`;

  const resolvedDownloadLabel =
    downloadLabel || (locale === "id" ? "Unduh" : "Download");
  const resolvedShareLabel = locale === "id" ? "Bagikan" : "Share";

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busyMode !== null}
          onClick={() => void handleSave()}
          className={basePrimary}
        >
          {busyMode === "save" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            downloadIcon || <Download className="h-4 w-4" aria-hidden="true" />
          )}
          {resolvedDownloadLabel}
        </button>

        {shareAvailable && (
          <button
            type="button"
            disabled={busyMode !== null}
            onClick={() => void handleShare()}
            className={baseShare}
          >
            {busyMode === "share" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Share2 className="h-4 w-4" aria-hidden="true" />
            )}
            {resolvedShareLabel}
          </button>
        )}
      </div>

      {isAndroidCap && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
          <FolderCog className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>
            {savedFolder
              ? locale === "id"
                ? `Folder: ${savedFolder.label}`
                : `Folder: ${savedFolder.label}`
              : locale === "id"
                ? "Simpan: Pilih folder tiap unduh"
                : "Save: Ask folder each time"}
          </span>
          <button
            type="button"
            onClick={() => void handleChooseFolder()}
            className="cursor-pointer font-semibold text-blue-600 underline hover:text-blue-700 dark:text-blue-400"
          >
            {savedFolder
              ? locale === "id"
                ? "Ubah"
                : "Change"
              : locale === "id"
                ? "Atur Folder"
                : "Set Folder"}
          </button>
          {savedFolder && (
            <button
              type="button"
              onClick={handleResetFolder}
              aria-label={locale === "id" ? "Reset folder ke tanya tiap unduh" : "Reset to ask each time"}
              className="inline-flex cursor-pointer items-center rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {outcomeMsg && (
        <p className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {outcomeMsg}
        </p>
      )}
    </div>
  );
}
