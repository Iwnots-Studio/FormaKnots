"use client";

import { useRef } from "react";

export function WatermarkPlacementPreview({
  text,
  position,
  customX,
  customY,
  angle,
  opacity,
  fontSize,
  colorHex,
  onDragPosition,
}: {
  text: string;
  position: "center" | "tiled" | "top-right" | "bottom-right" | "custom";
  customX: number;
  customY: number;
  angle: number;
  opacity: number;
  fontSize: number;
  colorHex: string;
  onDragPosition: (x: number, y: number) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0.05, Math.min(0.95, (clientX - rect.left) / rect.width));
    const y = Math.max(0.05, Math.min(0.95, (clientY - rect.top) / rect.height));
    onDragPosition(Number(x.toFixed(3)), Number(y.toFixed(3)));
  };

  const resolvedX =
    position === "custom"
      ? customX
      : position === "top-right" || position === "bottom-right"
        ? 0.72
        : 0.5;
  const resolvedY =
    position === "custom"
      ? customY
      : position === "top-right"
        ? 0.14
        : position === "bottom-right"
          ? 0.88
          : 0.5;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
        <span>Interactive Watermark Canvas (Drag or Click to Move)</span>
        <span className="font-mono text-slate-500">
          {Math.round(resolvedX * 100)}%, {Math.round(resolvedY * 100)}% • {angle}°
        </span>
      </div>
      <div
        ref={boxRef}
        onPointerDown={(e) => {
          updateFromPointer(e.clientX, e.clientY);
          const onMove = (ev: PointerEvent) => updateFromPointer(ev.clientX, ev.clientY);
          const onUp = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
          };
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
        }}
        className="relative mx-auto aspect-[3/4] max-h-48 w-full cursor-crosshair overflow-hidden rounded-lg border border-slate-300 bg-white p-3 select-none touch-none dark:border-slate-700"
      >
        <div className="space-y-2 opacity-20">
          <div className="h-2.5 w-2/3 rounded bg-slate-400" />
          <div className="h-2 w-full rounded bg-slate-300" />
          <div className="h-2 w-5/6 rounded bg-slate-300" />
          <div className="h-2 w-4/5 rounded bg-slate-300" />
          <div className="h-2 w-full rounded bg-slate-300" />
        </div>

        {position === "tiled" ? (
          <div className="pointer-events-none absolute inset-0 grid grid-cols-2 grid-rows-3 place-items-center p-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                style={{
                  color: colorHex,
                  opacity,
                  transform: `rotate(${angle}deg)`,
                  fontSize: `${Math.max(9, Math.min(16, fontSize * 0.28))}px`,
                }}
                className="font-bold whitespace-nowrap"
              >
                {text || "WATERMARK"}
              </span>
            ))}
          </div>
        ) : (
          <span
            style={{
              left: `${resolvedX * 100}%`,
              top: `${resolvedY * 100}%`,
              color: colorHex,
              opacity,
              transform: `translate(-50%, -50%) rotate(${angle}deg)`,
              fontSize: `${Math.max(10, Math.min(26, fontSize * 0.38))}px`,
            }}
            className="pointer-events-none absolute whitespace-nowrap rounded border border-dashed border-blue-400/70 px-1 font-bold"
          >
            {text || "WATERMARK"}
          </span>
        )}
      </div>
    </div>
  );
}
