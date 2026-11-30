"use client";

import { useRef, useState } from "react";
import { Maximize2, Minimize2, Move, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";

export interface FittedBoxDimensions {
  width: number;
  height: number;
}

/**
 * Compute a snug container size matching natural orientation & aspect ratio
 * without stretching small images across full section width or clipping portraits.
 */
export function computeFittedBox(
  natW: number,
  natH: number,
  maxBoxW = 760,
  maxBoxH = 420,
  minSide = 140
): FittedBoxDimensions {
  if (natW <= 0 || natH <= 0) {
    return { width: 320, height: 220 };
  }
  let w = natW;
  let h = natH;
  const shrinkScale = Math.min(1, maxBoxW / w, maxBoxH / h);
  w *= shrinkScale;
  h *= shrinkScale;

  const longest = Math.max(w, h);
  if (longest < minSide) {
    const upScale = Math.min(2.5, minSide / longest, maxBoxW / w, maxBoxH / h);
    w *= upScale;
    h *= upScale;
  }

  return {
    width: Math.max(88, Math.round(w)),
    height: Math.max(88, Math.round(h)),
  };
}

function orientationLabel(w: number, h: number, locale: "en" | "id"): string {
  if (w <= 0 || h <= 0) return "";
  const ratio = w / h;
  if (Math.abs(ratio - 1) <= 0.08) return locale === "id" ? "Persegi" : "Square";
  return ratio > 1 ? "Landscape" : "Portrait";
}

export interface ZoomablePreviewStageProps {
  src: string;
  beforeSrc?: string | null;
  alt: string;
  beforeAlt?: string;
  originalLabel?: string;
  outputLabel?: string;
  locale?: "en" | "id";
  maxBoxW?: number;
  maxBoxH?: number;
  checkerboard?: boolean;
}

export function ZoomablePreviewStage(props: ZoomablePreviewStageProps) {
  return <ZoomablePreviewInner key={`${props.src}::${props.beforeSrc ?? ""}`} {...props} />;
}

function ZoomablePreviewInner({
  src,
  beforeSrc,
  alt,
  beforeAlt = "Original preview",
  originalLabel = "Before",
  outputLabel = "After",
  locale = "en",
  maxBoxW = 920,
  maxBoxH = 720,
  checkerboard = false,
}: ZoomablePreviewStageProps) {
  const [afterDims, setAfterDims] = useState<{ w: number; h: number } | null>(null);
  const [beforeDims, setBeforeDims] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [sliderPos, setSliderPos] = useState(50);
  const stageRef = useRef<HTMLDivElement>(null);

  const clampPan = (nx: number, ny: number, targetZoom: number) => {
    const el = stageRef.current;
    if (!el || targetZoom <= 1) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const maxX = Math.max(0, ((targetZoom - 1) * rect.width) / 2);
    const maxY = Math.max(0, ((targetZoom - 1) * rect.height) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  };

  const applyZoom = (nextZoomRaw: number) => {
    const clampedZoom = Math.max(1, Math.min(5, Number(nextZoomRaw.toFixed(2))));
    setZoom(clampedZoom);
    if (clampedZoom <= 1) {
      setPan({ x: 0, y: 0 });
    } else {
      setPan((prev) => clampPan(prev.x, prev.y, clampedZoom));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origPan = { ...pan };
    setDragging(true);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      setPan(clampPan(origPan.x + dx, origPan.y + dy, zoom));
    };

    const onUp = () => {
      setDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const refW = afterDims?.w || beforeDims?.w || 0;
  const refH = afterDims?.h || beforeDims?.h || 0;
  const effectiveMaxW = expanded ? Math.max(maxBoxW, 1100) : maxBoxW;
  const effectiveMaxH = expanded ? Math.max(maxBoxH, 860) : maxBoxH;
  const fitted = computeFittedBox(refW, refH, effectiveMaxW, effectiveMaxH, 140);

  const orient = refW > 0 && refH > 0 ? orientationLabel(refW, refH, locale) : "";
  const dimsText =
    beforeDims && afterDims && (beforeDims.w !== afterDims.w || beforeDims.h !== afterDims.h)
      ? `${beforeDims.w}×${beforeDims.h} → ${afterDims.w}×${afterDims.h} px`
      : refW > 0
        ? `${refW}×${refH} px`
        : "";

  return (
    <div className="space-y-2">
      {/* Compact Metadata + Zoom Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5 text-slate-600 dark:text-slate-400">
          {dimsText && (
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {dimsText}
            </span>
          )}
          {orient && (
            <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              {orient}
            </span>
          )}
          {zoom > 1 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400">
              <Move className="h-3 w-3" aria-hidden="true" />
              {locale === "id" ? "Seret gambar untuk menggeser" : "Drag image to pan"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => applyZoom(zoom - 0.5)}
            disabled={zoom <= 1}
            aria-label="Zoom out preview"
            title="Zoom Out"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-slate-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span
            aria-label="Preview zoom level"
            className="min-w-[44px] text-center font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100"
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => applyZoom(zoom + 0.5)}
            disabled={zoom >= 5}
            aria-label="Zoom in preview"
            title="Zoom In"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-slate-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-label={expanded ? "Shrink preview box" : "Expand preview box"}
            title={expanded ? "Compact View" : "Expand View"}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          {(zoom > 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              aria-label="Reset zoom and pan"
              title="Reset"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-blue-600 hover:bg-white dark:text-blue-400 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Aspect-Fitted Compact Stage Centered Without Empty Space Waste */}
      <div className="flex flex-col items-center">
        <div
          ref={stageRef}
          data-preview-stage="true"
          onPointerDown={handlePointerDown}
          onDoubleClick={() => applyZoom(zoom > 1 ? 1 : 2)}
          onWheel={(e) => {
            if (e.ctrlKey || zoom > 1) {
              e.preventDefault();
              applyZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25));
            }
          }}
          style={{
            width: `${fitted.width}px`,
            maxWidth: "100%",
            aspectRatio: refW > 0 && refH > 0 ? `${refW} / ${refH}` : "16 / 10",
            ...(checkerboard
              ? {
                  backgroundColor: "#f1f5f9",
                  backgroundImage:
                    "linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)",
                  backgroundSize: "16px 16px",
                  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
                }
              : {}),
          }}
          className={`relative overflow-hidden rounded-lg border border-slate-200 select-none dark:border-slate-700 ${
            checkerboard ? "" : "bg-slate-100 dark:bg-slate-950"
          } ${zoom > 1 ? (dragging ? "cursor-grabbing touch-none" : "cursor-grab touch-none") : "cursor-zoom-in"}`}
        >
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "center center",
            }}
            className="relative h-full w-full transition-transform duration-75"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt}
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setAfterDims({ w: img.naturalWidth, h: img.naturalHeight });
                }
              }}
              className="h-full w-full object-contain"
            />

            {beforeSrc && (
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={beforeSrc}
                  alt={beforeAlt}
                  draggable={false}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                      setBeforeDims({ w: img.naturalWidth, h: img.naturalHeight });
                    }
                  }}
                  className="h-full w-full object-contain"
                />
              </div>
            )}
          </div>

          {beforeSrc && (
            <div
              className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-orange-500 shadow-[0_0_0_1px_rgba(255,255,255,0.5)]"
              style={{ left: `${sliderPos}%` }}
            />
          )}
        </div>

        {beforeSrc && (
          <div style={{ width: `${Math.max(220, fitted.width)}px`, maxWidth: "100%" }} className="mt-2">
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400">
              <span>{originalLabel}</span>
              <span>{locale === "id" ? "Geser untuk bandingkan" : "Slide to compare"}</span>
              <span>{outputLabel}</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={sliderPos}
              onChange={(e) => setSliderPos(Number(e.target.value))}
              aria-label="Before and after visual split comparison slider"
              className="w-full cursor-pointer accent-orange-600"
            />
          </div>
        )}
      </div>
    </div>
  );
}
