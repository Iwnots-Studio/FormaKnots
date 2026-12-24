"use client";

import { useEffect, useState } from "react";
import { FolderOpen, FolderX } from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import {
  OUTPUT_FOLDER_EVENT,
  canPickOutputFolder,
  clearOutputFolder,
  getOutputFolderLabel,
  pickOutputFolder,
} from "@/lib/platform/outputFolder";

/** Hook: current output folder label (null = browser downloads). */
export function useOutputFolder(): string | null {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    const refresh = () => void getOutputFolderLabel().then(setLabel);
    refresh();
    window.addEventListener(OUTPUT_FOLDER_EVENT, refresh);
    window.addEventListener("formaknot:android-folder-changed", refresh);
    return () => {
      window.removeEventListener(OUTPUT_FOLDER_EVENT, refresh);
      window.removeEventListener("formaknot:android-folder-changed", refresh);
    };
  }, []);
  return label;
}

export function OutputFolderChip() {
  const { locale } = useAppPrefs();
  const label = useOutputFolder();
  const [supported, setSupported] = useState(false);
  useEffect(() => queueMicrotask(() => setSupported(canPickOutputFolder())), []);
  if (!supported) return null;

  const id = locale === "id";
  const title = label
    ? `${id ? "Folder output" : "Output folder"}: ${label} — ${id ? "klik untuk ganti" : "click to change"}`
    : id
      ? "Pilih folder output — hasil langsung masuk ke folder itu"
      : "Choose an output folder (results save straight into it)";

  return (
    <span className="hidden items-center md:inline-flex">
      <button
        type="button"
        onClick={() => void pickOutputFolder()}
        title={title}
        aria-label={title}
        className={`inline-flex h-8 max-w-44 cursor-pointer items-center gap-1.5 border border-line px-2 font-mono text-[11px] transition-colors hover:border-line-strong hover:text-fg ${
          label ? "rounded-l-md border-r-0 text-fg" : "rounded-md text-fg-muted"
        }`}
      >
        <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{label ?? (id ? "Unduhan" : "Downloads")}</span>
      </button>
      {label && (
        <button
          type="button"
          onClick={() => void clearOutputFolder()}
          aria-label={id ? "Kembali ke unduhan browser" : "Back to browser downloads"}
          title={id ? "Kembali ke unduhan browser" : "Back to browser downloads"}
          className="inline-flex h-8 w-7 cursor-pointer items-center justify-center rounded-r-md border border-line text-fg-subtle transition-colors hover:text-danger"
        >
          <FolderX className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
