"use client";

import { useEffect, useState } from "react";
import { FileAudio, FileText, Film } from "lucide-react";
import { renderPdfPageFromDoc } from "@/lib/tools/previewMedia";
import { formatBytes } from "@/lib/tools/autoDetect";

const MAX = 12;

type Thumb = { kind: "image" | "pdf"; url: string; pages?: number } | { kind: "video" | "audio" | "other" };

async function thumbFor(file: File): Promise<Thumb> {
  const name = file.name.toLowerCase();
  if (file.type.startsWith("image/") && !name.endsWith(".heic")) return { kind: "image", url: URL.createObjectURL(file) };
  if (file.type === "application/pdf" || name.endsWith(".pdf")) {
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const page = await renderPdfPageFromDoc(doc, 1, 0.5);
      const pages = doc.numPages;
      void doc.destroy();
      if (page) return { kind: "pdf", url: page.url, pages };
    } catch {
      // encrypted or broken PDF: show a plain tile
    }
    return { kind: "other" };
  }
  if (file.type.startsWith("video/")) return { kind: "video" };
  if (file.type.startsWith("audio/")) return { kind: "audio" };
  return { kind: "other" };
}

/** Thumbnails of what's queued, so step 1 shows the actual files rather than a count. */
export function InputPreview({ files, locale }: { files: File[]; locale: "en" | "id" }) {
  const [thumbs, setThumbs] = useState<Map<File, Thumb>>(new Map());

  useEffect(() => {
    let alive = true;
    const created: string[] = [];
    (async () => {
      const next = new Map<File, Thumb>();
      for (const f of files.slice(0, MAX)) {
        const t = await thumbFor(f);
        if (t.kind === "image") created.push(t.url);
        next.set(f, t);
        if (!alive) return;
        setThumbs(new Map(next));
      }
    })();
    return () => {
      alive = false;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [files]);

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {files.slice(0, MAX).map((f, i) => {
        const t = thumbs.get(f);
        return (
          <figure key={`${f.name}_${i}`} className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex aspect-[3/4] items-center justify-center bg-surface-2 p-2">
              {t && (t.kind === "image" || t.kind === "pdf") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={t.url} alt="" className="max-h-full max-w-full rounded-sm object-contain shadow-card" />
              ) : t?.kind === "video" ? (
                <Film className="h-8 w-8 text-fg-subtle" aria-hidden="true" />
              ) : t?.kind === "audio" ? (
                <FileAudio className="h-8 w-8 text-fg-subtle" aria-hidden="true" />
              ) : (
                <FileText className="h-8 w-8 text-fg-subtle" aria-hidden="true" />
              )}
            </div>
            <figcaption className="border-t border-line px-2.5 py-2">
              <p className="truncate text-[12.5px] font-medium text-fg" title={f.name}>
                {f.name}
              </p>
              <p className="text-[11.5px] text-fg-subtle">
                <span className="tabular">{formatBytes(f.size)}</span>
                {t?.kind === "pdf" && t.pages ? ` · ${t.pages} ${locale === "id" ? "hlm" : t.pages === 1 ? "page" : "pages"}` : ""}
              </p>
            </figcaption>
          </figure>
        );
      })}
      {files.length > MAX && (
        <p className="col-span-full text-center text-[13px] text-fg-muted">
          +{files.length - MAX} {locale === "id" ? "file lainnya" : "more files"}
        </p>
      )}
    </div>
  );
}
