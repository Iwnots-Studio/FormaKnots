"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { saveExportedBlob } from "@/lib/platform/runtime";
import type { AttachmentRef } from "@/lib/vault/domain/types";
import { btn, ErrorText, Spinner, useVaultCopy } from "../ui";
import { formatBytes, useAttachmentUrl } from "./useAttachmentUrl";

function FullImage({ attachment }: { attachment: AttachmentRef }) {
  const c = useVaultCopy();
  const { locale } = useAppPrefs();
  const { image, failed } = useAttachmentUrl(attachment.id);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Deliberately not addHistoryEntry(): history keeps output blobs in plain IndexedDB.
  const save = async () => {
    if (!image) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const out = await saveExportedBlob(image.blob, attachment.name);
      if (out.status === "error") setError(out.message || c.error);
      else if (out.status !== "cancelled") setMessage(c.imageSaved);
    } catch {
      setError(c.error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="flex min-h-[16rem] flex-1 items-center justify-center overflow-hidden bg-slate-100 dark:bg-slate-950">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- decrypted blob: URL, never optimisable
          <img src={image.url} alt={attachment.name} className="max-h-[70vh] max-w-full object-contain" />
        ) : failed ? (
          <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-400">{c.imageLoadFailed}</p>
        ) : (
          <p className="flex items-center gap-2 text-sm text-slate-500"><Spinner /> {c.imageLoading}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{attachment.name}</p>
          <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {formatBytes(attachment.size, locale)}
            {attachment.width && attachment.height ? ` · ${attachment.width}×${attachment.height}` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <button type="button" onClick={() => void save()} disabled={!image || saving} className={btn.secondary}>
            {saving ? <Spinner /> : <Download className="h-4 w-4" aria-hidden="true" />}
            {c.saveImage}
          </button>
          <p className="text-xs text-slate-500 dark:text-slate-400">{c.saveImageNote}</p>
        </div>
      </div>
      <div aria-live="polite" className="px-5 pb-3 empty:hidden">
        {message && <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{message}</p>}
        <ErrorText message={error} />
      </div>
    </>
  );
}

/** Modal viewer for an item's images, with previous/next (buttons and arrow keys). */
export function AttachmentViewer({
  attachments,
  index,
  onIndexChange,
  onClose,
}: {
  attachments: AttachmentRef[];
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
}) {
  const c = useVaultCopy();
  const ref = useRef<HTMLDialogElement>(null);
  const current = attachments[index];
  const many = attachments.length > 1;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const go = (delta: number) => onIndexChange((index + delta + attachments.length) % attachments.length);

  if (!current) return null;
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onKeyDown={(e) => {
        if (!many) return;
        if (e.key === "ArrowLeft") go(-1);
        if (e.key === "ArrowRight") go(1);
      }}
      aria-labelledby="vault-image-title"
      className="m-auto flex w-[min(100%-2rem,56rem)] max-h-[calc(100%-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/70 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-50"
    >
      <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-2 dark:border-slate-800">
        <h2 id="vault-image-title" className="flex-1 text-base font-bold">
          {c.attachmentsLabel}
          {many && <span className="ml-2 font-mono text-xs font-medium text-slate-500">{index + 1}/{attachments.length}</span>}
        </h2>
        {many && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label={c.prevImage} className={btn.icon}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label={c.nextImage} className={btn.icon}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </>
        )}
        <button type="button" onClick={() => ref.current?.close()} aria-label={c.close} className={btn.icon}>
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <FullImage key={current.id} attachment={current} />
    </dialog>
  );
}
