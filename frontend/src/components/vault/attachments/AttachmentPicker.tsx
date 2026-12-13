"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_ITEM,
  sniffImageMime,
  type NewAttachment,
} from "@/lib/vault/domain/attachments";
import type { AttachmentRef } from "@/lib/vault/domain/types";
import { btn, ErrorText, useVaultCopy } from "../ui";
import { attachmentTileClass, StoredThumb } from "./AttachmentGallery";

const MB = Math.round(MAX_ATTACHMENT_BYTES / 1_048_576);

interface PendingImage extends NewAttachment {
  key: string;
  previewUrl: string;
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

/** Newly picked images, held only in memory until the item is saved. Preview URLs are revoked on removal/unmount. */
export function usePendingImages() {
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(new Set<string>());

  useEffect(() => {
    const urls = live.current;
    return () => {
      for (const u of urls) URL.revokeObjectURL(u);
      urls.clear();
    };
  }, []);

  const drop = (p: PendingImage) => {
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
    toUpload: (): NewAttachment[] => pending.map(({ name, bytes, width, height }) => ({ name, bytes, width, height })),
  };
}

type PendingImages = ReturnType<typeof usePendingImages>;

export function AttachmentPicker({
  kept,
  onRemoveKept,
  images,
}: {
  kept: AttachmentRef[];
  onRemoveKept: (id: string) => void;
  images: PendingImages;
}) {
  const c = useVaultCopy();
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const total = kept.length + images.pending.length;
  const { setPending, setError, live } = images;

  const addFiles = useCallback(
    async (files: File[]) => {
      setError(null);
      const errors: string[] = [];
      const added: PendingImage[] = [];
      let room = MAX_ATTACHMENTS_PER_ITEM - total;
      for (const file of files) {
        if (room <= 0) {
          errors.push(c.tooManyImages(MAX_ATTACHMENTS_PER_ITEM));
          break;
        }
        if (file.size > MAX_ATTACHMENT_BYTES) {
          errors.push(c.imageTooLarge(file.name, MB));
          continue;
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const mime = sniffImageMime(bytes);
        if (!mime) {
          errors.push(c.imageUnsupported(file.name));
          continue;
        }
        const blob = new Blob([bytes], { type: mime });
        const previewUrl = URL.createObjectURL(blob);
        live.current.add(previewUrl);
        added.push({ key: crypto.randomUUID(), name: file.name, bytes, previewUrl, ...(await readDimensions(blob)) });
        room -= 1;
      }
      if (added.length) setPending((list) => [...list, ...added]);
      if (errors.length) setError(errors.join(" "));
    },
    [c, total, setPending, setError, live]
  );

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
        {c.attachmentsLabel} <span className="font-mono font-medium text-slate-500">({total}/{MAX_ATTACHMENTS_PER_ITEM})</span>
      </span>

      {total > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {kept.map((a) => (
            <li key={a.id} className="relative">
              <div className={attachmentTileClass}>
                <StoredThumb attachment={a} />
              </div>
              <RemoveButton label={c.removeImage(a.name)} onClick={() => onRemoveKept(a.id)} />
            </li>
          ))}
          {images.pending.map((p) => (
            <li key={p.key} className="relative">
              <div className={attachmentTileClass}>
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob: preview */}
                <img src={p.previewUrl} alt={p.name} className="h-full w-full object-cover" />
              </div>
              <RemoveButton label={c.removeImage(p.name)} onClick={() => images.remove(p.key)} />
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
        <p className="hidden text-sm text-slate-600 sm:block dark:text-slate-300">{c.dropImages}</p>
        <label htmlFor={inputId} className={`${btn.secondary} ${total >= MAX_ATTACHMENTS_PER_ITEM ? "pointer-events-none opacity-60" : ""}`}>
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
          {c.pickImages}
        </label>
        <input
          id={inputId}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          multiple
          disabled={total >= MAX_ATTACHMENTS_PER_ITEM}
          className="sr-only"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = ""; // allow picking the same file again after removing it
            void addFiles(files);
          }}
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">{c.attachmentsHint(MAX_ATTACHMENTS_PER_ITEM, MB)}</p>
      </div>
      <ErrorText message={images.error} />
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
