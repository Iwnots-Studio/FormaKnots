"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import type { StudioAnnotationItem } from "@/lib/client-engines/pdfClient";

export interface StudioRedactionBox {
  id: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StudioSelection {
  kind: "annotation" | "redact";
  id: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function StudioCanvasOverlays({
  pageNumber,
  canvasRef,
  annotations,
  redactions,
  selection,
  previewScale = 1,
  onSelect,
  onUpdateAnnotation,
  onUpdateRedaction,
}: {
  pageNumber: number;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  annotations: StudioAnnotationItem[];
  redactions: StudioRedactionBox[];
  selection: StudioSelection | null;
  previewScale?: number;
  onSelect: (sel: StudioSelection | null) => void;
  onUpdateAnnotation: (id: string, patch: Partial<StudioAnnotationItem>) => void;
  onUpdateRedaction: (id: string, patch: Partial<StudioRedactionBox>) => void;
}) {
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inlineEditingId) {
      inlineInputRef.current?.focus();
      inlineInputRef.current?.select();
    }
  }, [inlineEditingId]);

  const startMove = (
    e: React.PointerEvent,
    kind: "annotation" | "redact",
    item: { id: string; x: number; y: number; width: number; height: number }
  ) => {
    e.stopPropagation();
    onSelect({ kind, id: item.id });
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / box.width;
      const dy = (ev.clientY - startY) / box.height;
      const nextX = clamp(origX + dx, 0, Math.max(0, 1 - item.width));
      const nextY = clamp(origY + dy, 0, Math.max(0, 1 - item.height));
      if (kind === "annotation") {
        onUpdateAnnotation(item.id, { x: nextX, y: nextY });
      } else {
        onUpdateRedaction(item.id, { x: nextX, y: nextY });
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startResize = (
    e: React.PointerEvent,
    kind: "annotation" | "redact",
    item: { id: string; x: number; y: number; width: number; height: number; type?: string; fontSize?: number }
  ) => {
    e.stopPropagation();
    onSelect({ kind, id: item.id });
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const origW = item.width;
    const origH = item.height;
    const origFont = item.fontSize || 14;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / box.width;
      const dy = (ev.clientY - startY) / box.height;
      const nextW = clamp(origW + dx, 0.05, Math.max(0.05, 1 - item.x));
      const nextH = clamp(origH + dy, 0.035, Math.max(0.035, 1 - item.y));

      if (kind === "annotation") {
        const patch: Partial<StudioAnnotationItem> = { width: nextW, height: nextH };
        if (item.type === "text") {
          const ratio = nextH / Math.max(0.01, origH);
          patch.fontSize = Math.round(clamp(origFont * ratio, 8, 96));
          patch.width = clamp(Math.max(nextW, origW * ratio), 0.08, Math.max(0.08, 1 - item.x));
        }
        onUpdateAnnotation(item.id, patch);
      } else {
        onUpdateRedaction(item.id, { width: nextW, height: nextH });
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startRotate = (e: React.PointerEvent, item: StudioAnnotationItem) => {
    e.stopPropagation();
    onSelect({ kind: "annotation", id: item.id });
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return;

    const cx = box.left + (item.x + item.width / 2) * box.width;
    const cy = box.top + (item.y + item.height / 2) * box.height;

    const onMove = (ev: PointerEvent) => {
      const rad = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      let deg = Math.round((rad * 180) / Math.PI + 90);
      if (deg > 180) deg -= 360;
      if (deg < -180) deg += 360;
      onUpdateAnnotation(item.id, { rotateDeg: deg });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <>
      {annotations
        .filter((a) => a.page === pageNumber)
        .map((a) => {
          const isSelected = selection?.kind === "annotation" && selection.id === a.id;
          const isInline = inlineEditingId === a.id;
          return (
            <div
              key={a.id}
              data-studio-overlay-id={a.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelect({ kind: "annotation", id: a.id });
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (a.type === "text") {
                  onSelect({ kind: "annotation", id: a.id });
                  setInlineEditingId(a.id);
                }
              }}
              onPointerDown={(e) => {
                if (!isInline) startMove(e, "annotation", a);
              }}
              style={{
                left: `${a.x * 100}%`,
                top: `${a.y * 100}%`,
                width: `${a.width * 100}%`,
                minWidth: a.type === "text" ? "max-content" : undefined,
                height: `${a.height * 100}%`,
                transform: `rotate(${a.rotateDeg || 0}deg)`,
                transformOrigin: "center center",
              }}
              className={`absolute select-none touch-none ${
                isInline ? "cursor-text" : "cursor-move"
              } ${
                isSelected
                  ? "z-20 rounded border-2 border-dashed border-blue-600 bg-blue-500/5"
                  : "z-10 hover:rounded hover:border hover:border-dashed hover:border-blue-400"
              }`}
            >
              {isSelected && (
                <button
                  type="button"
                  onPointerDown={(e) => startRotate(e, a)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label="Drag to rotate element"
                  title="Drag to rotate"
                  className="absolute -top-7 left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border border-blue-600 bg-white text-blue-600 shadow-sm active:cursor-grabbing"
                >
                  <RotateCw className="h-3 w-3" />
                </button>
              )}

              {a.type === "text" ? (
                isInline ? (
                  <input
                    ref={inlineInputRef}
                    type="text"
                    value={a.text || ""}
                    onChange={(e) => onUpdateAnnotation(a.id, { text: e.target.value })}
                    onBlur={() => setInlineEditingId(null)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === "Escape") {
                        setInlineEditingId(null);
                      }
                    }}
                    style={{
                      color: a.colorHex,
                      fontSize: `${(a.fontSize || 14) * previewScale}px`,
                    }}
                    className="h-full w-full bg-white/90 px-1 font-semibold outline-none"
                  />
                ) : (
                  <div
                    style={{
                      color: a.colorHex,
                      fontSize: `${(a.fontSize || 14) * previewScale}px`,
                    }}
                    className="flex h-full w-full items-center overflow-visible whitespace-nowrap px-1 font-semibold leading-tight"
                  >
                    {a.text}
                  </div>
                )
              ) : (
                a.imageDataUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={a.imageDataUrl}
                    alt="Signature stamp"
                    draggable={false}
                    className="h-full w-full object-contain pointer-events-none"
                  />
                )
              )}

              {isSelected && (
                <div
                  role="slider"
                  aria-label="Drag to resize element"
                  aria-valuenow={Math.round(a.width * 100)}
                  tabIndex={0}
                  onPointerDown={(e) => startResize(e, "annotation", a)}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-blue-600 shadow"
                />
              )}
            </div>
          );
        })}

      {redactions
        .filter((r) => r.page === pageNumber)
        .map((r) => {
          const isSelected = selection?.kind === "redact" && selection.id === r.id;
          return (
            <div
              key={r.id}
              data-studio-overlay-id={r.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelect({ kind: "redact", id: r.id });
              }}
              onPointerDown={(e) => startMove(e, "redact", r)}
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.width * 100}%`,
                height: `${r.height * 100}%`,
              }}
              className={`absolute cursor-move select-none touch-none bg-black/90 ${
                isSelected ? "z-20 ring-2 ring-orange-500 ring-offset-1" : "z-10"
              }`}
            >
              {isSelected && (
                <div
                  role="slider"
                  aria-label="Drag to resize redaction"
                  aria-valuenow={Math.round(r.width * 100)}
                  tabIndex={0}
                  onPointerDown={(e) => startResize(e, "redact", r)}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-orange-500 shadow"
                />
              )}
            </div>
          );
        })}
    </>
  );
}
