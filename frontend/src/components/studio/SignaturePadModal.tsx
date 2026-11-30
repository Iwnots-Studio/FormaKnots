"use client";

import { useRef, useState } from "react";
import { Eraser, PenTool, RotateCcw, Upload, X } from "lucide-react";

export function SignaturePadModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (dataUrl: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [penColor, setPenColor] = useState("#0F172A");
  const [penWidth, setPenWidth] = useState(3);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    undoStackRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (undoStackRef.current.length > 25) undoStackRef.current.shift();
    const { x, y } = getCoords(e);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = penWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const snap = undoStackRef.current.pop();
    if (canvas && ctx && snap) {
      ctx.putImageData(snap, 0, 0);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const clearPad = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") onSave(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create digital signature"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-50">
            <PenTool className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Draw or Upload Signature (eSign)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature dialog"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <canvas
          ref={canvasRef}
          width={480}
          height={180}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDrawing(false)}
          onPointerLeave={() => setDrawing(false)}
          className="mt-4 w-full touch-none rounded-xl border border-slate-300 bg-white dark:border-slate-600"
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["#0F172A", "#2563EB", "#B91C1C"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setPenColor(c)}
                aria-label={`Ink color ${c}`}
                style={{ backgroundColor: c }}
                className={`h-7 w-7 cursor-pointer rounded-full border-2 ${
                  penColor === c ? "border-orange-500" : "border-slate-200"
                }`}
              />
            ))}
            <input
              type="color"
              value={penColor}
              onChange={(e) => setPenColor(e.target.value)}
              aria-label="Custom ink color"
              className="h-7 w-7 cursor-pointer rounded border border-slate-200 p-0.5"
            />
            <select
              value={penWidth}
              onChange={(e) => setPenWidth(Number(e.target.value))}
              aria-label="Pen thickness"
              className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value={2}>2px</option>
              <option value={3}>3px</option>
              <option value={5}>5px</option>
              <option value={8}>8px</option>
            </select>
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Undo
            </button>
            <button
              type="button"
              onClick={clearPad}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear
            </button>
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
              <Upload className="h-3.5 w-3.5" />
              Upload PNG
              <input type="file" accept="image/png,image/jpeg" onChange={handleUploadImage} className="sr-only" />
            </label>
          </div>

          <button
            type="button"
            onClick={() => {
              if (canvasRef.current) onSave(canvasRef.current.toDataURL("image/png"));
            }}
            className="min-h-[42px] cursor-pointer rounded-lg bg-blue-600 px-5 text-xs font-bold text-white hover:bg-blue-700"
          >
            Use Signature
          </button>
        </div>
      </div>
    </div>
  );
}
