"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { isImageAttachment } from "@/lib/vault/domain/attachments";
import type { AttachmentRef } from "@/lib/vault/domain/types";
import { Spinner, useVaultCopy } from "../ui";
import { AttachmentFileList } from "./AttachmentFileList";
import { AttachmentViewer } from "./AttachmentViewer";
import { useAttachmentUrl } from "./useAttachmentUrl";

const tile =
  "relative flex aspect-square w-full cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 transition-colors duration-200 hover:border-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-800";

/** Decrypted preview of one stored image (used by the detail view and the editor). */
export function StoredThumb({ attachment }: { attachment: AttachmentRef }) {
  const c = useVaultCopy();
  const { image, failed } = useAttachmentUrl(attachment.id);
  if (image) {
    // eslint-disable-next-line @next/next/no-img-element -- decrypted blob: URL, never optimisable
    return <img src={image.url} alt={attachment.name} className="h-full w-full object-cover" />;
  }
  if (failed) return <ImageOff className="h-5 w-5 text-rose-500" aria-label={c.imageLoadFailed} />;
  return <Spinner />;
}

/** Read-only image grid; a tap opens the full-size viewer. */
function ImageGrid({ images }: { images: AttachmentRef[] }) {
  const c = useVaultCopy();
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0) return null;
  return (
    <section aria-label={c.attachmentsLabel} className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
        {c.attachmentsLabel} <span className="font-mono">({images.length})</span>
      </h3>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {images.map((a, i) => (
          <li key={a.id}>
            <button type="button" onClick={() => setOpen(i)} aria-label={c.openImage(a.name)} className={tile}>
              <StoredThumb attachment={a} />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <AttachmentViewer attachments={images} index={open} onIndexChange={setOpen} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}

/** An item's attachments: renderable images as a gallery, every other file as a save-only list. */
export function AttachmentGallery({ attachments }: { attachments: AttachmentRef[] }) {
  const images = attachments.filter(isImageAttachment);
  const files = attachments.filter((a) => !isImageAttachment(a));
  return (
    <>
      <ImageGrid images={images} />
      <AttachmentFileList files={files} />
    </>
  );
}

export { tile as attachmentTileClass };
