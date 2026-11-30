"use client";

import { useEffect, useState } from "react";
import { Download, History, ShieldCheck, Trash2 } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import {
  clearAllHistory,
  deleteHistoryEntry,
  listHistoryEntries,
  type HistoryRecord,
} from "@/lib/storage/historyDb";
import { formatBytes } from "@/lib/tools/autoDetect";
import { purgeServerTempFiles } from "@/lib/api/client";

export default function HistoryPage() {
  const { locale, t } = useAppPrefs();
  const [entries, setEntries] = useState<HistoryRecord[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = async () => {
    setEntries(await listHistoryEntries());
  };

  useEffect(() => {
    let active = true;
    void listHistoryEntries().then((items) => {
      if (active) setEntries(items);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleClearAll = async () => {
    await clearAllHistory();
    await load();
    try {
      await purgeServerTempFiles();
    } catch {
      // worker offline is safe to ignore
    }
    setStatusMsg(
      locale === "id"
        ? "Seluruh riwayat browser lokal dan temp worker dibersihkan."
        : "Cleared all local browser history and temporary worker files."
    );
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
            <History className="h-6 w-6 text-blue-600" aria-hidden="true" />
            {locale === "id" ? "Riwayat Lokal Tanpa Login" : "Zero-Login Local History"}
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            {locale === "id"
              ? "Disimpan murni di IndexedDB browser Anda, bukan di cloud."
              : "Stored exclusively inside your browser IndexedDB—never in the cloud."}
          </p>
        </div>

        <button
          type="button"
          onClick={handleClearAll}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 text-xs font-bold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
        >
          <Trash2 className="h-4 w-4" />
          {locale === "id" ? "Hapus Semua Riwayat" : "Wipe All History"}
        </button>
      </div>

      {statusMsg && (
        <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {statusMsg}
        </p>
      )}

      {entries.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          {locale === "id"
            ? "Belum ada riwayat pemrosesan lokal."
            : "No local processing history recorded yet."}
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {entries.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                  {item.fileName}
                </p>
                <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                  {item.toolTitle} • {formatBytes(item.originalBytes)} {"->"}{" "}
                  {formatBytes(item.outputBytes)} •{" "}
                  {item.executionMode === "browser" ? t.badgeBrowser : item.engineUsed}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const url = URL.createObjectURL(item.blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = item.fileName;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 2000);
                  }}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  {locale === "id" ? "Unduh" : "Download"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteHistoryEntry(item.id);
                    await load();
                  }}
                  aria-label={`Delete ${item.fileName}`}
                  className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-lg border border-slate-200 px-2.5 text-red-600 hover:bg-red-50 dark:border-slate-700 dark:hover:bg-red-950/50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
