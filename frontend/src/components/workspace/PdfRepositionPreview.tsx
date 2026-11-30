"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Move, RotateCcw } from "lucide-react";
import { renderPdfPageFromDoc } from "@/lib/tools/previewMedia";

export interface PdfRepositionPreviewProps {
  file: File | null;
  offsetXPt: number;
  offsetYPt: number;
  scalePercent: number;
  rotateDeg: 0 | 90 | 180 | 270;
  targetPageSize: "original" | "A4" | "Letter" | "Legal";
  orientation: "auto" | "portrait" | "landscape";
  align: "custom" | "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
  mirrorEvenPages: boolean;
  locale: "en" | "id";
  onDragOffset: (nextXPt: number, nextYPt: number) => void;
  onReset: () => void;
}

const SHEET_DIMS: Record<string, [number, number]> = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
  Legal: [612, 1008],
};

export function PdfRepositionPreview({
  file,
  offsetXPt,
  offsetYPt,
  scalePercent,
  rotateDeg,
  targetPageSize,
  orientation,
  align,
  mirrorEvenPages,
  locale,
  onDragOffset,
  onReset,
}: PdfRepositionPreviewProps) {
  const [pageNum, setPageNum] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [pageThumb, setPageThumb] = useState<{ url: string; ptW: number; ptH: number } | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfDocRef = useRef<any>(null);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let doc: any = null;

    if (!file) {
      return;
    }

    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
        if (!active) return;
        pdfDocRef.current = doc;
        setTotalPages(doc.numPages || 1);
        setPageNum(1);
        const page = await doc.getPage(1);
        const vp1 = page.getViewport({ scale: 1 });
        const rendered = await renderPdfPageFromDoc(doc, 1, 1.15);
        if (active && rendered) {
          setPageThumb({ url: rendered.url, ptW: vp1.width, ptH: vp1.height });
        }
      } catch {
        if (active) setPageThumb(null);
      }
    })();

    return () => {
      active = false;
      try {
        doc?.destroy?.();
      } catch {
        // ignore cleanup race
      }
    };
  }, [file]);

  useEffect(() => {
    let active = true;
    const doc = pdfDocRef.current;
    if (!doc || pageNum < 1 || pageNum > totalPages) return;
    (async () => {
      try {
        const page = await doc.getPage(pageNum);
        const vp1 = page.getViewport({ scale: 1 });
        const rendered = await renderPdfPageFromDoc(doc, pageNum, 1.15);
        if (active && rendered) {
          setPageThumb({ url: rendered.url, ptW: vp1.width, ptH: vp1.height });
        }
      } catch {
        // ignore page jump race
      }
    })();
    return () => {
      active = false;
    };
  }, [pageNum, totalPages]);

  const activeThumb = file ? pageThumb : null;
  const activeTotalPages = file ? totalPages : 0;
  const srcW = activeThumb?.ptW ?? 595.28;
  const srcH = activeThumb?.ptH ?? 841.89;
  const swapped = rotateDeg === 90 || rotateDeg === 270;
  const rotW = swapped ? srcH : srcW;
  const rotH = swapped ? srcW : srcH;

  let outW = rotW;
  let outH = rotH;
  if (SHEET_DIMS[targetPageSize]) {
    const [pw, ph] = SHEET_DIMS[targetPageSize];
    outW = rotH >= rotW ? pw : ph;
    outH = rotH >= rotW ? ph : pw;
  }
  if (orientation === "portrait") {
    [outW, outH] = [Math.min(outW, outH), Math.max(outW, outH)];
  } else if (orientation === "landscape") {
    [outW, outH] = [Math.max(outW, outH), Math.min(outW, outH)];
  }

  const fitScale = Math.min(outW / Math.max(1, rotW), outH / Math.max(1, rotH)) * (scalePercent / 100);
  const drawW = rotW * fitScale;
  const drawH = rotH * fitScale;

  const mirrored = mirrorEvenPages && pageNum % 2 === 0;
  let effAlign: string = align;
  if (mirrored) {
    if (effAlign === "top-left") effAlign = "top-right";
    else if (effAlign === "top-right") effAlign = "top-left";
    else if (effAlign === "bottom-left") effAlign = "bottom-right";
    else if (effAlign === "bottom-right") effAlign = "bottom-left";
  }

  let baseX = (outW - drawW) / 2;
  let baseY = (outH - drawH) / 2;
  if (effAlign === "top-left") {
    baseX = 0;
    baseY = 0;
  } else if (effAlign === "top-right") {
    baseX = outW - drawW;
    baseY = 0;
  } else if (effAlign === "bottom-left") {
    baseX = 0;
    baseY = outH - drawH;
  } else if (effAlign === "bottom-right") {
    baseX = outW - drawW;
    baseY = outH - drawH;
  }

  const effOffsetX = mirrored ? -offsetXPt : offsetXPt;
  const posX = baseX + effOffsetX;
  const posY = baseY + offsetYPt;

  const leftPct = (posX / outW) * 100;
  const topPct = (posY / outH) * 100;
  const widthPct = (drawW / outW) * 100;
  const heightPct = (drawH / outH) * 100;

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = sheetRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    e.preventDefault();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = offsetXPt;
    const origY = offsetYPt;
    const xSign = mirrored ? -1 : 1;

    const onMove = (ev: PointerEvent) => {
      const dxPt = ((ev.clientX - startClientX) / rect.width) * outW * xSign;
      const dyPt = ((ev.clientY - startClientY) / rect.height) * outH;
      onDragOffset(
        Math.max(-600, Math.min(600, Math.round(origX + dxPt))),
        Math.max(-600, Math.min(600, Math.round(origY + dyPt)))
      );
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
          <Move className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          {locale === "id"
            ? "Kanvas Reposisi (Seret halaman di bawah)"
            : "Interactive Reposition Canvas (Drag page below)"}
        </span>

        <div className="flex items-center gap-1.5">
          {activeTotalPages > 1 && (
            <div className="flex items-center gap-1 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                disabled={pageNum <= 1}
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                aria-label="Preview previous page"
                className="cursor-pointer p-0.5 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono text-[10px] font-bold">
                {pageNum}/{activeTotalPages}
              </span>
              <button
                type="button"
                disabled={pageNum >= activeTotalPages}
                onClick={() => setPageNum((p) => Math.min(activeTotalPages, p + 1))}
                aria-label="Preview next page"
                className="cursor-pointer p-0.5 disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>
      </div>

      <div className="flex justify-center">
        <div
          ref={sheetRef}
          data-testid="reposition-sheet-canvas"
          onPointerDown={handleDragStart}
          style={{
            aspectRatio: `${outW} / ${outH}`,
            maxHeight: "340px",
            backgroundImage:
              "linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)",
            backgroundSize: "16px 16px",
          }}
          className="relative w-full max-w-[300px] cursor-grab overflow-hidden rounded-lg border border-slate-300 bg-white shadow-inner select-none touch-none active:cursor-grabbing dark:border-slate-700"
        >
          {/* Center hairline guide */}
          <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px border-l border-dashed border-slate-300/80" />
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px border-t border-dashed border-slate-300/80" />

          {/* Positioned PDF Content */}
          <div
            data-testid="reposition-content-box"
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              width: `${widthPct}%`,
              height: `${heightPct}%`,
            }}
            className="pointer-events-none absolute overflow-hidden border-2 border-dashed border-blue-600 bg-blue-50/30 shadow-sm"
          >
            {activeThumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={activeThumb.url}
                alt={`PDF page ${pageNum}`}
                style={{
                  transform: rotateDeg ? `rotate(${rotateDeg}deg)` : undefined,
                }}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full w-full flex-col justify-center gap-1.5 p-3 opacity-50">
                <div className="h-2.5 w-3/4 rounded bg-slate-400" />
                <div className="h-2 w-full rounded bg-slate-300" />
                <div className="h-2 w-5/6 rounded bg-slate-300" />
                <div className="h-2 w-2/3 rounded bg-slate-300" />
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-center font-mono text-[10px] text-slate-500 dark:text-slate-400">
        {Math.round(outW)}×{Math.round(outH)} pt • X: {effOffsetX >= 0 ? `+${effOffsetX}` : effOffsetX}pt • Y:{" "}
        {offsetYPt >= 0 ? `+${offsetYPt}` : offsetYPt}pt • {scalePercent}% • {rotateDeg}°
      </p>
    </div>
  );
}
