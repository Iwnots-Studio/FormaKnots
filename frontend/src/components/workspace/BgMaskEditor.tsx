"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Eraser,
  Eye,
  Loader2,
  Move,
  Paintbrush,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { formatUserFriendlyError } from "@/lib/errors/humanizeError";
import { postWorkerForm } from "@/lib/api/client";
import { canvasToBlob, IMAGE_MIME_MAP } from "@/lib/client-engines/imageClient";
import { computeFittedBox } from "@/components/shared/ZoomablePreviewFrame";
import {
  applyMagicRegionMask,
  compositeAlphaMaskRgba,
  hexToRgbTuple,
  paintBrushMaskStroke,
  type BgEditToolMode,
} from "@/lib/tools/bgMaskRefine";

export interface BgRemoveEditConfig {
  bgMode: "transparent" | "solid" | "blur";
  bgColorHex: string;
  bgBlurRadius: number;
  featherPx: number;
  outputFormat: "png" | "webp" | "jpg";
}

export interface BgMaskEditorProps {
  originalFile: File;
  currentResultBlob: Blob;
  initialAlphaMask?: Uint8ClampedArray | null;
  config: BgRemoveEditConfig;
  locale: "en" | "id";
  strictBrowserOnly?: boolean;
  onResolveBaseCutout?: (file: File) => Promise<Blob>;
  onApplyEditedBlob: (
    nextBlob: Blob,
    engineTag: string,
    alphaSnapshot: Uint8ClampedArray
  ) => void;
  onCancel: () => void;
}

const MAX_UNDO_STEPS = 20;

async function encodeAlphaArrayToPngBlob(
  alpha: Uint8ClampedArray,
  width: number,
  height: number
): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable.");
  const imgData = ctx.createImageData(width, height);
  const d = imgData.data;
  for (let i = 0; i < width * height; i += 1) {
    const v = alpha[i];
    const p = i * 4;
    d[p] = v;
    d[p + 1] = v;
    d[p + 2] = v;
    d[p + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvasToBlob(c, "image/png", 1);
}

export function BgMaskEditor({
  originalFile,
  currentResultBlob,
  initialAlphaMask,
  config,
  locale,
  strictBrowserOnly = false,
  onResolveBaseCutout,
  onApplyEditedBlob,
  onCancel,
}: BgMaskEditorProps) {
  const { preferLocalEngine } = useAppPrefs();
  const [tool, setTool] = useState<BgEditToolMode>("magic-restore");
  const [brushRadius, setBrushRadius] = useState(24);
  const [magicTolerance, setMagicTolerance] = useState(34);
  const [edgeSoftness, setEdgeSoftness] = useState(1);
  const [ghostOpacity, setGhostOpacity] = useState(0.35);
  const [showBackdropPreview, setShowBackdropPreview] = useState(false);

  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [snapping, setSnapping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [engineTag, setEngineTag] = useState<string>("magic-mask-refined");

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [cursorInfo, setCursorInfo] = useState<{ x: number; y: number; diameterPx: number } | null>(
    null
  );
  const [historyTick, setHistoryTick] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const ghostCanvasRef = useRef<HTMLCanvasElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);

  const origRgbaRef = useRef<Uint8ClampedArray | null>(null);
  const blurredRgbaRef = useRef<Uint8ClampedArray | null>(null);
  const initialAlphaRef = useRef<Uint8ClampedArray | null>(null);
  const alphaMaskRef = useRef<Uint8ClampedArray | null>(null);
  const keepHintsRef = useRef<Uint8ClampedArray | null>(null);
  const eraseHintsRef = useRef<Uint8ClampedArray | null>(null);
  const undoStackRef = useRef<Uint8ClampedArray[]>([]);
  const redoStackRef = useRef<Uint8ClampedArray[]>([]);

  const strokeActiveRef = useRef(false);
  const strokeDidMutateRef = useRef(false);
  const lastImgPosRef = useRef<{ x: number; y: number } | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const pendingSnapshotRef = useRef<Uint8ClampedArray | null>(null);

  const redrawDisplay = useCallback(() => {
    const canvas = displayCanvasRef.current;
    const orig = origRgbaRef.current;
    const alpha = alphaMaskRef.current;
    if (!canvas || !orig || !alpha || dims.w <= 0 || dims.h <= 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const imgData = ctx.createImageData(dims.w, dims.h);
    compositeAlphaMaskRgba(orig, alpha, imgData.data, {
      bgMode: showBackdropPreview ? config.bgMode : "transparent",
      bgColorHex: config.bgColorHex,
      blurredRgba: blurredRgbaRef.current,
    });
    ctx.putImageData(imgData, 0, 0);
  }, [config.bgColorHex, config.bgMode, dims.h, dims.w, showBackdropPreview]);

  // Decode original image + initial alpha cutout on mount / file change
  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const origBmp = await createImageBitmap(originalFile);
        const w = origBmp.width;
        const h = origBmp.height;

        const origC = document.createElement("canvas");
        origC.width = w;
        origC.height = h;
        const origCtx = origC.getContext("2d");
        if (!origCtx) throw new Error("2D canvas unavailable.");
        origCtx.drawImage(origBmp, 0, 0);
        const origData = origCtx.getImageData(0, 0, w, h).data;

        // Precompute blurred background buffer when needed
        let blurData: Uint8ClampedArray | null = null;
        if (config.bgMode === "blur") {
          const blurC = document.createElement("canvas");
          blurC.width = w;
          blurC.height = h;
          const bCtx = blurC.getContext("2d");
          if (bCtx) {
            bCtx.filter = `blur(${config.bgBlurRadius}px)`;
            bCtx.drawImage(origBmp, 0, 0);
            blurData = bCtx.getImageData(0, 0, w, h).data;
          }
        }
        origBmp.close();

        // Determine starting alpha mask
        let seedAlpha: Uint8ClampedArray;
        if (initialAlphaMask && initialAlphaMask.length === w * h) {
          seedAlpha = initialAlphaMask.slice();
        } else {
          let sourceCutoutBlob = currentResultBlob;
          if (config.bgMode !== "transparent" && config.outputFormat === "jpg" && onResolveBaseCutout) {
            try {
              sourceCutoutBlob = await onResolveBaseCutout(originalFile);
            } catch {
              sourceCutoutBlob = currentResultBlob;
            }
          } else if (config.bgMode !== "transparent" && onResolveBaseCutout) {
            try {
              sourceCutoutBlob = await onResolveBaseCutout(originalFile);
            } catch {
              sourceCutoutBlob = currentResultBlob;
            }
          }

          const cutBmp = await createImageBitmap(sourceCutoutBlob);
          const cutC = document.createElement("canvas");
          cutC.width = w;
          cutC.height = h;
          const cutCtx = cutC.getContext("2d");
          if (!cutCtx) throw new Error("2D canvas unavailable.");
          cutCtx.drawImage(cutBmp, 0, 0, w, h);
          cutBmp.close();
          const cutPixels = cutCtx.getImageData(0, 0, w, h).data;
          seedAlpha = new Uint8ClampedArray(w * h);

          let hasTransparency = false;
          for (let i = 0; i < w * h; i += 1) {
            const a = cutPixels[i * 4 + 3];
            seedAlpha[i] = a;
            if (a < 250) hasTransparency = true;
          }

          // Fallback if opaque solid fill ended up here
          if (!hasTransparency && config.bgMode === "solid") {
            const [sr, sg, sb] = hexToRgbTuple(config.bgColorHex);
            for (let i = 0; i < w * h; i += 1) {
              const p = i * 4;
              const d = Math.hypot(cutPixels[p] - sr, cutPixels[p + 1] - sg, cutPixels[p + 2] - sb);
              seedAlpha[i] = d < 18 ? 0 : 255;
            }
          }
        }

        if (!active) return;

        origRgbaRef.current = new Uint8ClampedArray(origData);
        blurredRgbaRef.current = blurData ? new Uint8ClampedArray(blurData) : null;
        initialAlphaRef.current = seedAlpha.slice();
        alphaMaskRef.current = seedAlpha.slice();
        keepHintsRef.current = new Uint8ClampedArray(w * h);
        eraseHintsRef.current = new Uint8ClampedArray(w * h);
        undoStackRef.current = [];
        redoStackRef.current = [];

        setDims({ w, h });
        setCanUndo(false);
        setCanRedo(false);
        setHistoryTick((v) => v + 1);
      } catch (err) {
        if (active) {
          setErrorMsg(formatUserFriendlyError(err, locale, "image"));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [
    config.bgBlurRadius,
    config.bgColorHex,
    config.bgMode,
    config.outputFormat,
    currentResultBlob,
    initialAlphaMask,
    locale,
    onResolveBaseCutout,
    originalFile,
  ]);

  // Paint Ghost canvas & initial cutout canvas whenever `dims` or preview mode settles
  useEffect(() => {
    if (loading || dims.w <= 0 || dims.h <= 0) return;

    const gCanvas = ghostCanvasRef.current;
    const orig = origRgbaRef.current;
    if (gCanvas && orig) {
      const gCtx = gCanvas.getContext("2d");
      if (gCtx) {
        const gData = gCtx.createImageData(dims.w, dims.h);
        gData.data.set(orig);
        gCtx.putImageData(gData, 0, 0);
      }
    }

    redrawDisplay();
  }, [dims.h, dims.w, historyTick, loading, redrawDisplay]);

  const clampPan = useCallback((nx: number, ny: number, targetZoom: number) => {
    const el = stageRef.current;
    if (!el || targetZoom <= 1) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const maxX = Math.max(0, ((targetZoom - 1) * rect.width) / 2);
    const maxY = Math.max(0, ((targetZoom - 1) * rect.height) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  }, []);

  const applyZoom = (nextZoomRaw: number) => {
    const clampedZoom = Math.max(1, Math.min(5, Number(nextZoomRaw.toFixed(2))));
    setZoom(clampedZoom);
    if (clampedZoom <= 1) {
      setPan({ x: 0, y: 0 });
    } else {
      setPan((prev) => clampPan(prev.x, prev.y, clampedZoom));
    }
  };

  const clientToImageCoords = (clientX: number, clientY: number) => {
    const canvas = displayCanvasRef.current;
    if (!canvas || dims.w <= 0 || dims.h <= 0) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const imgX = ((clientX - rect.left) / rect.width) * dims.w;
    const imgY = ((clientY - rect.top) / rect.height) * dims.h;
    const scaleFactor = rect.width / dims.w;
    return { imgX, imgY, scaleFactor };
  };

  const updateHoverRing = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    const canvas = displayCanvasRef.current;
    if (!stage || !canvas || dims.w <= 0 || tool === "pan") {
      setCursorInfo(null);
      return;
    }
    const stageRect = stage.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const scale = canvasRect.width / dims.w;
    setCursorInfo({
      x: clientX - stageRect.left,
      y: clientY - stageRect.top,
      diameterPx: Math.max(8, brushRadius * 2 * scale),
    });
  };

  const runToolAtPoint = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    isInitialClick: boolean
  ) => {
    const orig = origRgbaRef.current;
    const alpha = alphaMaskRef.current;
    if (!orig || !alpha || dims.w <= 0 || dims.h <= 0) return 0;

    if (tool === "magic-restore" || tool === "magic-remove") {
      const hintTarget =
        tool === "magic-restore" ? keepHintsRef.current : eraseHintsRef.current;
      // Single click reaches slightly wider (~1.45x radius) to fill a collar/speck cleanly; drag stays tight
      const spread = isInitialClick ? Math.round(brushRadius * 1.45) : brushRadius;
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(dist / Math.max(3, brushRadius * 0.45)));
      let total = 0;
      for (let s = 0; s <= steps; s += 1) {
        const t = steps === 0 ? 1 : s / steps;
        const sx = x0 + (x1 - x0) * t;
        const sy = y0 + (y1 - y0) * t;
        total += applyMagicRegionMask({
          origRgba: orig,
          alphaMask: alpha,
          width: dims.w,
          height: dims.h,
          seedX: sx,
          seedY: sy,
          mode: tool,
          radius: spread,
          tolerance: magicTolerance,
          softnessPx: edgeSoftness,
          hintMask: hintTarget,
        });
      }
      return total;
    }

    const mode = tool === "brush-restore" ? "restore" : "remove";
    const hintTarget =
      mode === "restore" ? keepHintsRef.current : eraseHintsRef.current;
    return paintBrushMaskStroke({
      alphaMask: alpha,
      width: dims.w,
      height: dims.h,
      x0,
      y0,
      x1,
      y1,
      radius: brushRadius,
      mode,
      softnessPx: edgeSoftness,
      hintMask: hintTarget,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (loading || !alphaMaskRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === "pan" || e.button === 1) {
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      };
      return;
    }

    const mapped = clientToImageCoords(e.clientX, e.clientY);
    if (!mapped) return;

    pendingSnapshotRef.current = alphaMaskRef.current.slice();
    strokeActiveRef.current = true;
    strokeDidMutateRef.current = false;
    lastImgPosRef.current = { x: mapped.imgX, y: mapped.imgY };

    const mutated = runToolAtPoint(mapped.imgX, mapped.imgY, mapped.imgX, mapped.imgY, true);
    if (mutated > 0) {
      strokeDidMutateRef.current = true;
      redrawDisplay();
    }
    updateHoverRing(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    updateHoverRing(e.clientX, e.clientY);

    if (panDragRef.current) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      setPan(clampPan(panDragRef.current.origPanX + dx, panDragRef.current.origPanY + dy, zoom));
      return;
    }

    if (!strokeActiveRef.current || !lastImgPosRef.current) return;
    const mapped = clientToImageCoords(e.clientX, e.clientY);
    if (!mapped) return;

    const prev = lastImgPosRef.current;
    const mutated = runToolAtPoint(prev.x, prev.y, mapped.imgX, mapped.imgY, false);
    lastImgPosRef.current = { x: mapped.imgX, y: mapped.imgY };
    if (mutated > 0) {
      strokeDidMutateRef.current = true;
      redrawDisplay();
    }
  };

  const finishStroke = () => {
    panDragRef.current = null;
    if (strokeActiveRef.current && strokeDidMutateRef.current && pendingSnapshotRef.current) {
      undoStackRef.current.push(pendingSnapshotRef.current);
      if (undoStackRef.current.length > MAX_UNDO_STEPS) {
        undoStackRef.current.shift();
      }
      redoStackRef.current.length = 0;
      setCanUndo(true);
      setCanRedo(false);
      setHistoryTick((v) => v + 1);
    }
    strokeActiveRef.current = false;
    strokeDidMutateRef.current = false;
    pendingSnapshotRef.current = null;
    lastImgPosRef.current = null;
  };

  const handleUndo = () => {
    const prev = undoStackRef.current.pop();
    if (!prev || !alphaMaskRef.current) return;
    redoStackRef.current.push(alphaMaskRef.current.slice());
    alphaMaskRef.current = prev.slice();
    redrawDisplay();
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
    setHistoryTick((v) => v + 1);
  };

  const handleRedo = () => {
    const next = redoStackRef.current.pop();
    if (!next || !alphaMaskRef.current) return;
    undoStackRef.current.push(alphaMaskRef.current.slice());
    alphaMaskRef.current = next.slice();
    redrawDisplay();
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
    setHistoryTick((v) => v + 1);
  };

  const handleResetMask = () => {
    if (!initialAlphaRef.current || !alphaMaskRef.current) return;
    undoStackRef.current.push(alphaMaskRef.current.slice());
    redoStackRef.current.length = 0;
    alphaMaskRef.current = initialAlphaRef.current.slice();
    if (keepHintsRef.current) keepHintsRef.current.fill(0);
    if (eraseHintsRef.current) eraseHintsRef.current.fill(0);
    redrawDisplay();
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(false);
    setHistoryTick((v) => v + 1);
  };

  const handleAiGrabCutSnap = async () => {
    const alpha = alphaMaskRef.current;
    const orig = origRgbaRef.current;
    if (!alpha || !orig || dims.w <= 0 || dims.h <= 0) return;

    setSnapping(true);
    setErrorMsg(null);
    try {
      const maskBlob = await encodeAlphaArrayToPngBlob(alpha, dims.w, dims.h);
      const fd = new FormData();
      fd.append("file", originalFile);
      fd.append("mask_file", maskBlob, "mask.png");

      if (keepHintsRef.current && keepHintsRef.current.some((v) => v > 0)) {
        const keepBlob = await encodeAlphaArrayToPngBlob(keepHintsRef.current, dims.w, dims.h);
        fd.append("keep_mask_file", keepBlob, "keep.png");
      }
      if (eraseHintsRef.current && eraseHintsRef.current.some((v) => v > 0)) {
        const eraseBlob = await encodeAlphaArrayToPngBlob(eraseHintsRef.current, dims.w, dims.h);
        fd.append("erase_mask_file", eraseBlob, "erase.png");
      }
      fd.append(
        "options_json",
        JSON.stringify({
          mode: "grabcut_snap",
          feather_px: edgeSoftness,
          bg_mode: "transparent",
          output_format: "png",
        })
      );

      const workerRes = await postWorkerForm(
        "/api/v1/image/refine-bg",
        fd,
        `${originalFile.name.replace(/\.[^.]+$/, "")}_refined.png`,
        originalFile.size
      );
      const refinedBlob = workerRes.blob;
      const engineHdr = workerRes.engineUsed || "opencv-grabcut-refined";

      const bmp = await createImageBitmap(refinedBlob);
      const c = document.createElement("canvas");
      c.width = dims.w;
      c.height = dims.h;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("2D canvas unavailable.");
      ctx.drawImage(bmp, 0, 0, dims.w, dims.h);
      bmp.close();

      const data = ctx.getImageData(0, 0, dims.w, dims.h).data;
      const nextAlpha = new Uint8ClampedArray(dims.w * dims.h);
      for (let i = 0; i < dims.w * dims.h; i += 1) {
        nextAlpha[i] = data[i * 4 + 3];
      }

      undoStackRef.current.push(alpha.slice());
      redoStackRef.current.length = 0;
      alphaMaskRef.current = nextAlpha;
      setEngineTag(engineHdr);
      redrawDisplay();
      setCanUndo(undoStackRef.current.length > 0);
      setCanRedo(false);
      setHistoryTick((v) => v + 1);
    } catch (err) {
      setErrorMsg(formatUserFriendlyError(err, locale, "image"));
    } finally {
      setSnapping(false);
    }
  };

  const handleApplyFinal = async () => {
    const orig = origRgbaRef.current;
    const alpha = alphaMaskRef.current;
    if (!orig || !alpha || dims.w <= 0 || dims.h <= 0) return;

    setApplying(true);
    setErrorMsg(null);
    try {
      const outC = document.createElement("canvas");
      outC.width = dims.w;
      outC.height = dims.h;
      const outCtx = outC.getContext("2d");
      if (!outCtx) throw new Error("2D canvas unavailable.");

      const imgData = outCtx.createImageData(dims.w, dims.h);
      compositeAlphaMaskRgba(orig, alpha, imgData.data, {
        bgMode: config.bgMode,
        bgColorHex: config.bgColorHex,
        blurredRgba: blurredRgbaRef.current,
        forceOpaque: config.outputFormat === "jpg",
      });
      outCtx.putImageData(imgData, 0, 0);

      const mime = IMAGE_MIME_MAP[config.outputFormat] ?? "image/png";
      const outBlob = await canvasToBlob(outC, mime, 0.95);
      onApplyEditedBlob(outBlob, engineTag, alpha.slice());
    } catch (err) {
      setErrorMsg(formatUserFriendlyError(err, locale, "image"));
    } finally {
      setApplying(false);
    }
  };

  const fitted = computeFittedBox(dims.w || 360, dims.h || 260, 880, 700, 220);

  const toolButtons: Array<{
    id: BgEditToolMode;
    label: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }> = [
    {
      id: "magic-restore",
      label: "Magic Restore",
      hint:
        locale === "id"
          ? "Pulihkan area subjek sesuai warna & tepi"
          : "Smart edge-aware foreground restore",
      icon: Wand2,
      accent: "bg-emerald-600 text-white border-emerald-600",
    },
    {
      id: "magic-remove",
      label: "Magic Remove",
      hint:
        locale === "id"
          ? "Hapus sisa background di area yang diarahkan"
          : "Smart edge-aware background erase",
      icon: Sparkles,
      accent: "bg-rose-600 text-white border-rose-600",
    },
    {
      id: "brush-restore",
      label: locale === "id" ? "Kuas Pulihkan" : "Restore Brush",
      hint: locale === "id" ? "Pulihkan area kuas secara langsung" : "Direct soft restore brush",
      icon: Paintbrush,
      accent: "bg-blue-600 text-white border-blue-600",
    },
    {
      id: "brush-remove",
      label: locale === "id" ? "Kuas Hapus" : "Erase Brush",
      hint: locale === "id" ? "Hapus area kuas secara langsung" : "Direct soft erase brush",
      icon: Eraser,
      accent: "bg-orange-600 text-white border-orange-600",
    },
    {
      id: "pan",
      label: locale === "id" ? "Geser" : "Pan",
      hint: locale === "id" ? "Geser tampilan saat di-zoom" : "Drag view while zoomed in",
      icon: Move,
      accent: "bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900",
    },
  ];

  const activeHint = toolButtons.find((b) => b.id === tool)?.hint ?? "";

  return (
    <div
      data-testid="bg-mask-editor"
      className="mt-4 space-y-3 rounded-xl border border-blue-200 bg-slate-50/90 p-4 dark:border-blue-900/60 dark:bg-slate-950/70"
    >
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-50">
            <Wand2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            {locale === "id"
              ? "Editor Magic Restore & Hapus Area"
              : "Magic Restore & Selective Erase Studio"}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">{activeHint}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            aria-label="Undo mask edit"
            title="Undo"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            aria-label="Redo mask edit"
            title="Redo"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Redo2 className="h-3.5 w-3.5" />
            Redo
          </button>
          <button
            type="button"
            onClick={handleResetMask}
            aria-label="Reset mask edits"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Mode Selection Buttons */}
      <div className="flex flex-wrap gap-1.5">
        {toolButtons.map((b) => {
          const Icon = b.icon;
          const active = tool === b.id;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => setTool(b.id)}
              aria-pressed={active}
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                active
                  ? b.accent
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {b.label}
            </button>
          );
        })}
      </div>

      {/* Tuning Sliders & Helpers */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
        <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
          {locale === "id" ? `Ukuran Kuas (${brushRadius}px)` : `Brush Radius (${brushRadius}px)`}
          <input
            type="range"
            aria-label="Brush Radius"
            min={4}
            max={80}
            value={brushRadius}
            onChange={(e) => setBrushRadius(Number(e.target.value))}
            className="mt-1.5 w-full accent-blue-600"
          />
        </label>

        <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
          {locale === "id"
            ? `Toleransi Magic (${magicTolerance})`
            : `Magic Tolerance (${magicTolerance})`}
          <input
            type="range"
            aria-label="Magic Tolerance"
            min={8}
            max={85}
            value={magicTolerance}
            onChange={(e) => setMagicTolerance(Number(e.target.value))}
            className="mt-1.5 w-full accent-emerald-600"
          />
        </label>

        <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
          {locale === "id" ? `Halus Tepi (${edgeSoftness}px)` : `Edge Softness (${edgeSoftness}px)`}
          <input
            type="range"
            aria-label="Edge Softness"
            min={0}
            max={4}
            value={edgeSoftness}
            onChange={(e) => setEdgeSoftness(Number(e.target.value))}
            className="mt-1.5 w-full accent-blue-600"
          />
        </label>

        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setGhostOpacity((v) => (v === 0 ? 0.35 : v < 0.6 ? 0.65 : 0))}
            className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
              ghostOpacity > 0
                ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {locale === "id"
              ? `Intip Asli (${Math.round(ghostOpacity * 100)}%)`
              : `Ghost Orig (${Math.round(ghostOpacity * 100)}%)`}
          </button>

          {config.bgMode !== "transparent" && (
            <button
              type="button"
              onClick={() => setShowBackdropPreview((p) => !p)}
              className={`inline-flex h-8 cursor-pointer items-center rounded-lg border px-2.5 text-[11px] font-semibold ${
                showBackdropPreview
                  ? "border-purple-500 bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300"
                  : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              }`}
            >
              {showBackdropPreview
                ? locale === "id"
                  ? "Mode Latar Asli"
                  : "Final Backdrop"
                : locale === "id"
                  ? "Checkerboard"
                  : "Checkerboard"}
            </button>
          )}
        </div>
      </div>

      {/* Zoom & Optional GrabCut Edge Snap Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => applyZoom(zoom - 0.5)}
            disabled={zoom <= 1}
            aria-label="Zoom out mask editor"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[44px] text-center font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => applyZoom(zoom + 0.5)}
            disabled={zoom >= 5}
            aria-label="Zoom in mask editor"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          {(zoom > 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="px-2 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              Reset
            </button>
          )}
        </div>

        {!strictBrowserOnly && !preferLocalEngine && (
          <button
            type="button"
            onClick={handleAiGrabCutSnap}
            disabled={snapping || loading}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            {snapping ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {locale === "id" ? "AI GrabCut Snap Tepi" : "AI GrabCut Edge Snap"}
          </button>
        )}
      </div>

      {/* Interactive Aspect-Fitted Canvas Stage */}
      <div className="flex flex-col items-center">
        {loading ? (
          <div className="flex h-56 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            {locale === "id" ? "Memuat kanvas editor masker..." : "Initializing mask editor canvas..."}
          </div>
        ) : (
          <div
            ref={stageRef}
            data-testid="bg-editor-stage"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onPointerLeave={() => {
              setCursorInfo(null);
            }}
            onWheel={(e) => {
              if (e.ctrlKey || zoom > 1) {
                e.preventDefault();
                applyZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25));
              }
            }}
            style={{
              width: `${fitted.width}px`,
              maxWidth: "100%",
              aspectRatio: dims.w > 0 && dims.h > 0 ? `${dims.w} / ${dims.h}` : "4 / 3",
              backgroundColor: "#f1f5f9",
              backgroundImage:
                "linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)",
              backgroundSize: "16px 16px",
              backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
            }}
            className={`relative overflow-hidden rounded-lg border-2 border-blue-500/60 select-none touch-none ${
              tool === "pan" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"
            }`}
          >
            <div
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: "center center",
              }}
              className="relative h-full w-full"
            >
              <canvas
                ref={ghostCanvasRef}
                width={dims.w}
                height={dims.h}
                style={{ opacity: ghostOpacity }}
                className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              />
              <canvas
                ref={displayCanvasRef}
                data-testid="bg-editor-canvas"
                width={dims.w}
                height={dims.h}
                className="relative block h-full w-full object-contain"
              />
            </div>

            {cursorInfo && tool !== "pan" && (
              <div
                aria-hidden="true"
                style={{
                  left: `${cursorInfo.x}px`,
                  top: `${cursorInfo.y}px`,
                  width: `${cursorInfo.diameterPx}px`,
                  height: `${cursorInfo.diameterPx}px`,
                  transform: "translate(-50%, -50%)",
                }}
                className={`pointer-events-none absolute rounded-full border-2 shadow-[0_0_0_1px_rgba(255,255,255,0.85)] ${
                  tool === "magic-restore" || tool === "brush-restore"
                    ? "border-emerald-500 bg-emerald-500/10"
                    : "border-rose-500 bg-rose-500/10"
                }`}
              />
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {/* Footer Apply / Cancel */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-[11px] text-slate-600 dark:text-slate-400">
          {locale === "id"
            ? "Klik untuk mengisi area sewarna, atau seret kuas langsung pada gambar hasil."
            : "Click once to flood similar colors locally, or drag-paint directly over any region."}
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
            {locale === "id" ? "Tutup" : "Close"}
          </button>
          <button
            type="button"
            disabled={loading || applying}
            onClick={handleApplyFinal}
            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {applying ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            {locale === "id" ? "Terapkan ke Hasil" : "Apply Touch-Up"}
          </button>
        </div>
      </div>
    </div>
  );
}
