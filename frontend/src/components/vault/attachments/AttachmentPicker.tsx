"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ImagePlus, Paperclip, X } from "lucide-react";
import {
  ACCEPTED_IMAGE_TYPES,
  isImageAttachment,
  MAX_ATTACHMENTS_PER_ITEM,
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  sniffImageMime,
  type NewAttachment,
} from "@/lib/vault/domain/attachments";
import type { AttachmentRef } from "@/lib/vault/domain/types";
import { btn, ErrorText, useVaultCopy } from "../ui";
import { attachmentTileClass, StoredThumb } from "./AttachmentGallery";
import { FileTile } from "./AttachmentFileList";

const IMAGE_MB = Math.round(MAX_IMAGE_BYTES / 1_048_576);
const FILE_MB = Math.round(MAX_FILE_BYTES / 1_048_576);

/** "images": Image items (gallery only). "any": every other item, documents and images alike. */
export type PickerMode = "images" | "any";

interface PendingFile extends NewAttachment {
  key: string;
  /** Only for sniffed images; other files are never rendered. */
  previewUrl?: string;
}

async function readDimensions(blob: Blob): Promise<{ width?: number; height?: number }> {
  try {
    const bmp = await createImageBitmap(blob);
    const out = { width: bmp.width, height: bmp.height };
    bmp.close();
    return out;
  } catch {
    return {}; // e.g. AVIF on an engine without a decoder: still stored, just without dimensions
  }
}

/** Newly picked files, held only in memory until the item is saved. Preview URLs are revoked on removal/unmount. */
export function usePendingFiles() {
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(new Set<string>());

  useEffect(() => {
    const urls = live.current;
    return () => {
      for (const u of urls) URL.revokeObjectURL(u);
      urls.clear();
    };
  }, []);

  const drop = (p: PendingFile) => {
    if (!p.previewUrl) return;
    URL.revokeObjectURL(p.previewUrl);
    live.current.delete(p.previewUrl);
  };

  const remove = (key: string) => {
    const gone = pending.find((p) => p.key === key);
    if (gone) drop(gone);
    setPending((list) => list.filter((p) => p.key !== key));
  };

  const clear = () => {
    pending.forEach(drop);
    setPending([]);
  };

  return {
    pending,
    error,
    setError,
    setPending,
    live,
    remove,
    clear,
    /** Payload for upsert(): bytes + metadata, no preview URLs. */
    toUpload: (): NewAttachment[] =>
      pending.map(({ name, bytes, mime, width, height }) => ({ name, bytes, mime, width, height })),
  };
}

type PendingFiles = ReturnType<typeof usePendingFiles>;

export function AttachmentPicker({
  mode,
  kept,
  onRemoveKept,
  files,
}: {
  mode: PickerMode;
  kept: AttachmentRef[];
  onRemoveKept: (id: string) => void;
  files: PendingFiles;
}) {
  const c = useVaultCopy();
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const total = kept.length + files.pending.length;
  const full = total >= MAX_ATTACHMENTS_PER_ITEM;
  const imagesOnly = mode === "images";
  const { setPending, setError, live } = files;

  const addFiles = useCallback(
    async (picked: File[]) => {
      setError(null);
      const errors: string[] = [];
      const added: PendingFile[] = [];
      let room = MAX_ATTACHMENTS_PER_ITEM - total;
      for (const file of picked) {
        if (room <= 0) {
          errors.push(c.tooManyFiles(MAX_ATTACHMENTS_PER_ITEM));
          break;
        }
        if (file.size === 0) {
          errors.push(c.emptyFile(file.name));
          continue;
        }
        if (file.size > (imagesOnly ? MAX_IMAGE_BYTES : MAX_FILE_BYTES)) {
          errors.push(c.fileTooLarge(file.name, imagesOnly ? IMAGE_MB : FILE_MB));
          continue;
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const image = sniffImageMime(bytes);
        if (!image && imagesOnly) {
          errors.push(c.imageUnsupported(file.name));
          continue;
        }
        if (image && bytes.length > MAX_IMAGE_BYTES) {
          errors.push(c.imageTooLarge(file.name, IMAGE_MB));
          continue;
        }
        const entry: PendingFile = { key: crypto.randomUUID(), name: file.name, bytes, mime: image ?? file.type };
        if (image) {
          const blob = new Blob([bytes], { type: image });
          entry.previewUrl = URL.createObjectURL(blob);
          live.current.add(entry.previewUrl);
          Object.assign(entry, await readDimensions(blob));
        }
        added.push(entry);
        room -= 1;
      }
      if (added.length) setPending((list) => [...list, ...added]);
      if (errors.length) setError(errors.join(" "));
    },
    [c, total, imagesOnly, setPending, setError, live]
  );

  const PickIcon = imagesOnly ? ImagePlus : Paperclip;

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
        {imagesOnly ? c.attachmentsLabel : c.filesLabel}{" "}
        <span className="font-mono font-medium text-slate-500">({total}/{MAX_ATTACHMENTS_PER_ITEM})</span>
      </span>

      {total > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {kept.map((a) => (
            <li key={a.id} className="relative">
              <div className={attachmentTileClass}>
                {isImageAttachment(a) ? <StoredThumb attachment={a} /> : <FileTile name={a.name} size={a.size} />}
              </div>
              <RemoveButton label={c.removeFile(a.name)} onClick={() => onRemoveKept(a.id)} />
            </li>
          ))}
          {files.pending.map((p) => (
            <li key={p.key} className="relative">
              <div className={attachmentTileClass}>
                {p.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local blob: preview
                  <img src={p.previewUrl} alt={p.name} className="h-full w-full object-cover" />
                ) : (
                  <FileTile name={p.name} size={p.bytes.length} />
                )}
              </div>
              <RemoveButton label={c.removeFile(p.name)} onClick={() => files.remove(p.key)} />
            </li>
          ))}
        </ul>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void addFiles(Array.from(e.dataTransfer.files));
        }}
        className={`flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-4 text-center transition-colors duration-200 ${
          dragging
            ? "border-blue-400 bg-blue-50 dark:border-blue-700 dark:bg-blue-950/40"
            : "border-slate-300 dark:border-slate-700"
        }`}
      >
        <p className="hidden text-sm text-slate-600 sm:block dark:text-slate-300">
          {imagesOnly ? c.dropImages : c.dropFiles}
        </p>
        <label htmlFor={inputId} className={`${btn.secondary} ${full ? "pointer-events-none opacity-60" : ""}`}>
          <PickIcon className="h-4 w-4" aria-hidden="true" />
          {imagesOnly ? c.pickImages : c.pickFiles}
        </label>
        <input
          id={inputId}
          type="file"
          accept={imagesOnly ? ACCEPTED_IMAGE_TYPES.join(",") : undefined}
          multiple
          disabled={full}
          className="sr-only"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            e.target.value = ""; // allow picking the same file again after removing it
            void addFiles(picked);
          }}
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {imagesOnly
            ? c.attachmentsHint(MAX_ATTACHMENTS_PER_ITEM, IMAGE_MB)
            : c.filesHint(MAX_ATTACHMENTS_PER_ITEM, IMAGE_MB, FILE_MB)}
        </p>
      </div>
      <ErrorText message={files.error} />
    </div>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="absolute right-1 top-1 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-slate-900/70 text-white transition-colors duration-200 hover:bg-rose-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
    >
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
