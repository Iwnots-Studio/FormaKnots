"use client";

import { useState } from "react";
import { Check, Download, FileText } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { saveExportedBlob } from "@/lib/platform/runtime";
import { useVaultSession } from "@/lib/vault/VaultSessionContext";
import type { AttachmentRef } from "@/lib/vault/domain/types";
import { btn, ErrorText, Spinner, useVaultCopy, vaultErrorText } from "../ui";
import { formatBytes } from "./useAttachmentUrl";

/** Square tile content for a non-image file (editor grid). The file itself is never opened or previewed. */
export function FileTile({ name, size }: { name: string; size: number }) {
  const { locale } = useAppPrefs();
  return (
    <span className="flex h-full w-full flex-col items-center justify-end gap-1 p-2 text-center">
      <FileText className="h-7 w-7 flex-1 text-slate-500 dark:text-slate-400" aria-hidden="true" />
      <span className="line-clamp-2 w-full break-all text-[11px] font-medium leading-tight text-slate-700 dark:text-slate-200">
        {name}
      </span>
      <span className="font-mono text-[10px] text-slate-500">{formatBytes(size, locale)}</span>
    </span>
  );
}

function FileRow({ file }: { file: AttachmentRef }) {
  const c = useVaultCopy();
  const { locale } = useAppPrefs();
  const { getAttachment } = useVaultSession();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Decrypt only on this explicit action; the plaintext Blob lives just long enough to be handed over.
  // Deliberately not addHistoryEntry(): history keeps output blobs in plain IndexedDB.
  const save = async () => {
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const a = await getAttachment(file.id);
      const out = await saveExportedBlob(new Blob([a.bytes as Uint8Array<ArrayBuffer>], { type: a.mime }), a.name);
      if (out.status === "error") setError(out.message || c.error);
      else if (out.status !== "cancelled") setSaved(true);
    } catch (err) {
      setError(vaultErrorText(err, c));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col gap-1 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <FileText className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{file.name}</p>
          <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
            {formatBytes(file.size, locale)} · {file.mime}
          </p>
        </div>
        <button type="button" onClick={() => void save()} disabled={busy} aria-label={c.saveFile(file.name)} className={btn.icon}>
          {busy ? <Spinner /> : saved ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
      <div aria-live="polite" className="empty:hidden">
        {saved && <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{c.fileSaved}</p>}
        <ErrorText message={error} />
      </div>
    </li>
  );
}

/** Read-only list of an item's non-image attachments; each can only be saved back out as a copy. */
export function AttachmentFileList({ files }: { files: AttachmentRef[] }) {
  const c = useVaultCopy();
  if (files.length === 0) return null;
  return (
    <section aria-label={c.filesHeading} className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        {c.filesHeading} <span className="font-mono">({files.length})</span>
      </h3>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-4 dark:divide-slate-800 dark:border-slate-800">
        {files.map((f) => (
          <FileRow key={f.id} file={f} />
        ))}
      </ul>
      <p className="text-xs text-slate-500 dark:text-slate-400">{c.saveImageNote}</p>
    </section>
  );
}
