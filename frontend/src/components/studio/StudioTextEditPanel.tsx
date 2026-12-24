"use client";

import { useEffect, useRef } from "react";
import { Check, Info, Loader2, Undo2 } from "lucide-react";
import { findUnsupportedChars, type PdfTextEdit } from "@/lib/pdf-edit/textRuns";

interface StudioTextEditPanelProps {
  locale: string;
  loading: boolean;
  runCount: number;
  changedCount: number;
  extractFailed: boolean;
  edit: PdfTextEdit | null;
  onChange: (runId: string, patch: Partial<PdfTextEdit>) => void;
  onRevert: (runId: string) => void;
  onDone: () => void;
}

const inputCls =
  "min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950";

/** Controls for the "Edit Text" tool: hints, then fields for the selected line. */
export function StudioTextEditPanel({
  locale,
  loading,
  runCount,
  changedCount,
  extractFailed,
  edit,
  onChange,
  onRevert,
  onDone,
}: StudioTextEditPanelProps) {
  const id = locale === "id";
  const textRef = useRef<HTMLInputElement>(null);
  const editId = edit?.id;

  useEffect(() => {
    if (editId) textRef.current?.focus();
  }, [editId]);

  if (!edit) {
    return (
      <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        {loading ? (
          <p className="flex items-center gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
            {id ? "Membaca teks di halaman ini..." : "Reading text on this page..."}
          </p>
        ) : extractFailed ? (
          <p role="alert">
            {id ? "Teks di halaman ini tidak bisa dibaca." : "Could not read text on this page."}
          </p>
        ) : runCount === 0 ? (
          <p>
            {id
              ? "Tidak ada teks yang bisa diedit di halaman ini. Kalau PDF hasil scan, jalankan OCR dulu."
              : "No editable text on this page. If this is a scanned PDF, run OCR first."}
          </p>
        ) : (
          <p>
            {id
              ? "Klik baris teks bergaris putus-putus untuk mengubahnya."
              : "Click any dashed line of text to change it."}
            {changedCount > 0 && (
              <span className="ml-1 font-semibold">
                {id ? `${changedCount} teks diubah.` : `${changedCount} text edits.`}
              </span>
            )}
          </p>
        )}
        <p className="flex items-start gap-1.5 text-amber-800/90 dark:text-amber-300/90">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {id
            ? "Teks lama ditutup warna latar lalu ditulis ulang dengan font standar terdekat. Teks lama masih ada di dalam file; untuk menghapusnya permanen, pakai Permanent Redact."
            : "Old text is covered with the background colour and rewritten in the closest standard font. The old text still exists inside the file; to remove it for good, use Permanent Redact."}
        </p>
      </div>
    );
  }

  const unsupported = findUnsupportedChars(edit.newText);

  return (
    <div
      aria-label={id ? "Kontrol edit teks" : "Text edit controls"}
      className="space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900 dark:bg-blue-950/40"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
          {id ? "Edit Teks Asli PDF" : "Editing Original PDF Text"}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onRevert(edit.id)}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Undo2 className="h-3 w-3" />
            {id ? "Kembalikan" : "Revert"}
          </button>
          <button
            type="button"
            onClick={onDone}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Check className="h-3 w-3" />
            {id ? "Selesai" : "Done"}
          </button>
        </div>
      </div>

      <p className="truncate text-[11px] text-slate-600 dark:text-slate-400">
        {id ? "Asli: " : "Original: "}
        <span className="font-mono">{edit.text}</span>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={textRef}
          type="text"
          aria-label={id ? "Teks baru" : "New text"}
          value={edit.newText}
          onChange={(e) => onChange(edit.id, { newText: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") onDone();
          }}
          className={`${inputCls} min-w-[200px] flex-1`}
        />
        <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
          {id ? "Ukuran" : "Size"}
          <input
            type="number"
            min={4}
            max={144}
            step={0.5}
            value={Math.round(edit.newFontSize * 10) / 10}
            onChange={(e) =>
              onChange(edit.id, {
                newFontSize: Math.max(4, Math.min(144, Number(e.target.value) || edit.fontSize)),
              })
            }
            className={`${inputCls} w-20 font-mono text-xs`}
          />
        </label>
        <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
          {id ? "Warna" : "Color"}
          <input
            type="color"
            value={edit.colorHex}
            onChange={(e) => onChange(edit.id, { colorHex: e.target.value.toUpperCase() })}
            className="h-11 w-11 cursor-pointer rounded border border-slate-300"
          />
        </label>
        <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
          {id ? "Latar" : "Background"}
          <input
            type="color"
            value={edit.bgHex}
            onChange={(e) => onChange(edit.id, { bgHex: e.target.value.toUpperCase() })}
            className="h-11 w-11 cursor-pointer rounded border border-slate-300"
          />
        </label>
      </div>

      {unsupported.length > 0 && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {id
            ? "Karakter ini tidak didukung font standar PDF dan akan dihilangkan: "
            : "These characters are not supported by standard PDF fonts and will be dropped: "}
          <span className="font-mono">{unsupported.join(" ")}</span>
        </p>
      )}
    </div>
  );
}
