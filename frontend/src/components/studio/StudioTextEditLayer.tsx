"use client";

import { useEffect, useState, type RefObject } from "react";
import { cssFontStack, type PdfTextEdit, type PdfTextRun } from "@/lib/pdf-edit/textRuns";
import type { RunDisplayGeometry } from "@/lib/pdf-edit/pageText";

interface StudioTextEditLayerProps {
  canvasRef: RefObject<HTMLDivElement | null>;
  runs: PdfTextRun[];
  geometry: Record<string, RunDisplayGeometry>;
  edits: Record<string, PdfTextEdit>;
  isChanged: (edit: PdfTextEdit) => boolean;
  selectedRunId: string | null;
  /** When false, only edited text previews show and nothing is clickable. */
  interactive: boolean;
  locale: string;
  onSelectRun: (run: PdfTextRun) => void;
}

function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/**
 * Overlay over the rendered page: outlines every editable line of original
 * text in edit mode, and always shows edited text on top of the old one.
 */
export function StudioTextEditLayer({
  canvasRef,
  runs,
  geometry,
  edits,
  isChanged,
  selectedRunId,
  interactive,
  locale,
  onSelectRun,
}: StudioTextEditLayerProps) {
  const boxWidth = useElementWidth(canvasRef);
  if (boxWidth <= 0) return null;

  return (
    <div className={`absolute inset-0 ${interactive ? "" : "pointer-events-none"}`}>
      {runs.map((run) => {
        const geo = geometry[run.id];
        if (!geo) return null;
        const edit = edits[run.id];
        const changed = edit ? isChanged(edit) : false;
        const selected = selectedRunId === run.id;
        if (!interactive && !changed) return null;

        const widthPx = geo.w * boxWidth;
        const heightPx = geo.h * boxWidth;
        const sizeRatio = edit ? edit.newFontSize / run.fontSize : 1;
        const fontPx = geo.fontSize * boxWidth * sizeRatio;
        const showText = changed || selected;
        const boxHeight = Math.max(heightPx, fontPx * 1.15);

        // A zero-size anchor at the run centre carries the page rotation; the
        // button hangs off its left edge so longer text grows in reading direction.
        return (
          <div
            key={run.id}
            className="absolute h-0 w-0"
            style={{
              left: `${geo.cx * 100}%`,
              top: `${geo.cy * 100}%`,
              transform: `rotate(${geo.rotation}deg)`,
            }}
          >
          <button
            type="button"
            aria-label={
              locale === "id" ? `Edit teks: ${edit?.newText ?? run.text}` : `Edit text: ${edit?.newText ?? run.text}`
            }
            aria-pressed={selected}
            tabIndex={interactive ? 0 : -1}
            onClick={(e) => {
              e.stopPropagation();
              if (interactive) onSelectRun(run);
            }}
            style={{
              left: `${-widthPx / 2}px`,
              top: `${-boxHeight / 2}px`,
              minWidth: `${widthPx}px`,
              height: `${boxHeight}px`,
              backgroundColor: showText && edit ? edit.bgHex : undefined,
              color: edit?.colorHex,
              fontFamily: cssFontStack(run.family),
              fontWeight: run.bold ? 700 : 400,
              fontStyle: run.italic ? "italic" : "normal",
              fontSize: `${fontPx}px`,
              lineHeight: 1,
            }}
            className={`absolute flex items-center whitespace-nowrap rounded-[2px] p-0 text-left ${
              interactive ? "cursor-text" : ""
            } ${
              selected
                ? "z-20 outline outline-2 outline-offset-1 outline-blue-600"
                : interactive
                  ? "z-10 outline outline-1 outline-dashed outline-amber-500/70 hover:bg-amber-200/30 hover:outline-amber-600 focus-visible:outline-2 focus-visible:outline-blue-600"
                  : "z-10"
            }`}
          >
            {showText && edit ? <span className="block">{edit.newText || " "}</span> : null}
          </button>
          </div>
        );
      })}
    </div>
  );
}
