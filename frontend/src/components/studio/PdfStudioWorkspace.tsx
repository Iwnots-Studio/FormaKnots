"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatUserFriendlyError } from "@/lib/errors/humanizeError";
import { ExportActions } from "@/components/shared/ExportActions";
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  Eraser,
  FolderUp,
  Loader2,
  MousePointer2,
  PenTool,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  TextCursorInput,
  Trash2,
  Type,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { useStagedFiles } from "@/lib/tools/StagedFilesContext";
import {
  exportStudioPdfInBrowser,
  type StudioAnnotationItem,
} from "@/lib/client-engines/pdfClient";
import { exportStudioPdfWithRedactionsInBrowser } from "@/lib/client-engines/pdfExtendedClient";
import { WorkerApiError, postWorkerForm } from "@/lib/api/client";
import { setCachedWorkerReachable } from "@/lib/platform/runtime";
import { addHistoryEntry } from "@/lib/storage/historyDb";
import { SignaturePadModal } from "./SignaturePadModal";
import {
  StudioCanvasOverlays,
  type StudioRedactionBox,
  type StudioSelection,
} from "./StudioCanvasOverlays";
import {
  OperationProgressBanner,
  type OverallOperationProgress,
} from "@/components/shared/OperationProgressBar";
import { PdfSlidesPreviewStage } from "@/components/shared/PdfSlidesPreviewStage";
import { computeFittedBox } from "@/components/shared/ZoomablePreviewFrame";
import { applyTextEditsToFile } from "@/lib/pdf-edit/applyTextEdits";
import { usePdfTextEdits } from "./usePdfTextEdits";
import { StudioTextEditLayer } from "./StudioTextEditLayer";
import { StudioTextEditPanel } from "./StudioTextEditPanel";

interface PageThumb {
  origPageNum: number;
  baseRotate: number;
  dataUrl: string;
}

export function PdfStudioWorkspace() {
  const { locale, preferLocalEngine } = useAppPrefs();
  const { stagedFiles, clearStagedFiles } = useStagedFiles();
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [thumbs, setThumbs] = useState<PageThumb[]>([]);
  const [rotations, setRotations] = useState<Record<number, number>>({});
  const [activeSlot, setActiveSlot] = useState(0);
  const [activeTool, setActiveTool] = useState<
    "select" | "text" | "editText" | "sign" | "redact"
  >("text");
  const [textInput, setTextInput] = useState("Approved by FormaKnot");
  const [textSize, setTextSize] = useState(14);
  const [textColor, setTextColor] = useState("#2563EB");
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [showSignModal, setShowSignModal] = useState(false);
  const [annotations, setAnnotations] = useState<StudioAnnotationItem[]>([]);
  const [redactions, setRedactions] = useState<StudioRedactionBox[]>([]);
  const [selection, setSelection] = useState<StudioSelection | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [studioProgress, setStudioProgress] = useState<OverallOperationProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [canvasZoom, setCanvasZoom] = useState(1);
  const [dragThumbIdx, setDragThumbIdx] = useState<number | null>(null);
  const [activeImgNat, setActiveImgNat] = useState<{ src: string; w: number; h: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfDocRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [pdfDocForEdit, setPdfDocForEdit] = useState<any>(null);
  const activeOrigPage = thumbs[activeSlot]?.origPageNum ?? null;
  const textEdits = usePdfTextEdits(
    thumbs.length > 0 ? pdfDocForEdit : null,
    activeOrigPage,
    activeOrigPage !== null ? rotations[activeOrigPage] || 0 : 0
  );
  const resetTextEdits = textEdits.reset;

  const renderPageToDataUrl = async (origPageNum: number, extraRotation: number): Promise<string> => {
    const doc = pdfDocRef.current;
    if (!doc) return "";
    const page = await doc.getPage(origPageNum);
    const effectiveRotation = ((page.rotate + extraRotation) % 360 + 360) % 360;
    const vp = page.getViewport({ scale: 1.25, rotation: effectiveRotation });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return canvas.toDataURL("image/png");
  };

  const loadPdfFile = useCallback(async (file: File) => {
    setPdfFile(file);
    setLoadingPdf(true);
    setErrorMsg(null);
    setOutputBlob(null);
    setAnnotations([]);
    setRedactions([]);
    setSelection(null);
    setRotations({});
    resetTextEdits();
    setStudioProgress({
      percent: 8,
      currentFileIndex: 1,
      totalFiles: 1,
      activeLabel: locale === "id" ? `Memuat ${file.name}...` : `Loading ${file.name}...`,
      stage: "processing",
    });
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      pdfDocRef.current = doc;
      setPdfDocForEdit(doc);
      const items: PageThumb[] = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale: 1.25 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext("2d");
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          items.push({
            origPageNum: p,
            baseRotate: page.rotate || 0,
            dataUrl: canvas.toDataURL("image/png"),
          });
        }
        const pct = Math.round((p / Math.max(1, doc.numPages)) * 100);
        setStudioProgress({
          percent: pct,
          currentFileIndex: p,
          totalFiles: doc.numPages,
          activeLabel:
            locale === "id"
              ? `Merender halaman ${p} / ${doc.numPages}`
              : `Rendering page ${p} / ${doc.numPages}`,
          stage: p === doc.numPages ? "done" : "processing",
        });
      }
      setThumbs(items);
      setActiveSlot(0);
      setStudioProgress(null);
    } catch (err) {
      setErrorMsg(formatUserFriendlyError(err, locale, "studio"));
      setStudioProgress(null);
    } finally {
      setLoadingPdf(false);
    }
  }, [locale, resetTextEdits]);

  useEffect(() => {
    const firstPdf = stagedFiles.find((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (firstPdf) {
      clearStagedFiles();
      queueMicrotask(() => {
        void loadPdfFile(firstPdf);
      });
    }
  }, [stagedFiles, clearStagedFiles, loadPdfFile]);

  const moveThumb = (idx: number, delta: -1 | 1) => {
    const next = idx + delta;
    if (next < 0 || next >= thumbs.length) return;
    const copy = [...thumbs];
    const [picked] = copy.splice(idx, 1);
    copy.splice(next, 0, picked);
    setThumbs(copy);
    setActiveSlot(next);
  };

  const reorderThumbDrop = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= thumbs.length || toIdx >= thumbs.length) {
      return;
    }
    const copy = [...thumbs];
    const [picked] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, picked);
    setThumbs(copy);
    setActiveSlot(toIdx);
  };

  const duplicateThumb = (idx: number) => {
    const src = thumbs[idx];
    if (!src) return;
    const copy = [...thumbs];
    copy.splice(idx + 1, 0, { ...src });
    setThumbs(copy);
    setActiveSlot(idx + 1);
  };

  const reverseAllThumbs = () => {
    if (thumbs.length < 2) return;
    setThumbs((prev) => [...prev].reverse());
    setActiveSlot(0);
  };

  const rotateThumb = async (origPageNum: number) => {
    const nextRot = ((rotations[origPageNum] || 0) + 90) % 360;
    setRotations((prev) => ({
      ...prev,
      [origPageNum]: nextRot,
    }));
    const newDataUrl = await renderPageToDataUrl(origPageNum, nextRot);
    if (newDataUrl) {
      setThumbs((prev) =>
        prev.map((item) =>
          item.origPageNum === origPageNum ? { ...item, dataUrl: newDataUrl } : item
        )
      );
    }
  };

  const deleteThumb = (idx: number) => {
    if (thumbs.length <= 1) return;
    setThumbs((prev) => prev.filter((_, i) => i !== idx));
    setActiveSlot((prev) => Math.max(0, Math.min(prev, thumbs.length - 2)));
  };

  const updateAnnotation = (id: string, patch: Partial<StudioAnnotationItem>) => {
    setAnnotations((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const updateRedaction = (id: string, patch: Partial<StudioRedactionBox>) => {
    setRedactions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const deleteSelection = () => {
    if (!selection) return;
    if (selection.kind === "annotation") {
      setAnnotations((prev) => prev.filter((a) => a.id !== selection.id));
    } else {
      setRedactions((prev) => prev.filter((r) => r.id !== selection.id));
    }
    setSelection(null);
  };

  const duplicateSelection = () => {
    if (!selection) return;
    if (selection.kind === "annotation") {
      const src = annotations.find((a) => a.id === selection.id);
      if (!src) return;
      const copyId = `${Date.now()}_dup`;
      setAnnotations((prev) => [
        ...prev,
        {
          ...src,
          id: copyId,
          x: Math.min(0.85, src.x + 0.03),
          y: Math.min(0.9, src.y + 0.03),
        },
      ]);
      setSelection({ kind: "annotation", id: copyId });
    } else {
      const src = redactions.find((r) => r.id === selection.id);
      if (!src) return;
      const copyId = `${Date.now()}_dup_r`;
      setRedactions((prev) => [
        ...prev,
        {
          ...src,
          id: copyId,
          x: Math.min(0.85, src.x + 0.03),
          y: Math.min(0.9, src.y + 0.03),
        },
      ]);
      setSelection({ kind: "redact", id: copyId });
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!selection) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (selection.kind === "annotation") {
          setAnnotations((prev) => prev.filter((a) => a.id !== selection.id));
        } else {
          setRedactions((prev) => prev.filter((r) => r.id !== selection.id));
        }
        setSelection(null);
      } else if (e.key === "Escape") {
        setSelection(null);
      } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 0.02 : 0.005;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        if (selection.kind === "annotation") {
          setAnnotations((prev) =>
            prev.map((a) =>
              a.id === selection.id
                ? {
                    ...a,
                    x: Math.max(0, Math.min(1 - a.width, a.x + dx)),
                    y: Math.max(0, Math.min(1 - a.height, a.y + dy)),
                  }
                : a
            )
          );
        } else {
          setRedactions((prev) =>
            prev.map((r) =>
              r.id === selection.id
                ? {
                    ...r,
                    x: Math.max(0, Math.min(1 - r.width, r.x + dx)),
                    y: Math.max(0, Math.min(1 - r.height, r.y + dy)),
                  }
                : r
            )
          );
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool === "select") {
      setSelection(null);
      return;
    }
    if (activeTool === "editText") {
      void textEdits.selectRun(null);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0.02, Math.min(0.85, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.02, Math.min(0.90, (e.clientY - rect.top) / rect.height));
    const targetPage = activeSlot + 1;

    if (activeTool === "text") {
      if (!textInput.trim()) return;
      const newId = `${Date.now()}_txt`;
      const estW = Math.max(0.18, Math.min(0.75, textInput.length * 0.015));
      const estH = Math.max(0.055, (textSize * 1.45) / 560);
      setAnnotations((prev) => [
        ...prev,
        {
          id: newId,
          type: "text",
          page: targetPage,
          x: Math.min(x, 1 - estW),
          y: Math.min(y, 1 - estH),
          width: estW,
          height: estH,
          text: textInput,
          fontSize: textSize,
          colorHex: textColor,
          rotateDeg: 0,
        },
      ]);
      setSelection({ kind: "annotation", id: newId });
      setActiveTool("select");
    } else if (activeTool === "sign") {
      if (!signatureDataUrl) {
        setShowSignModal(true);
        return;
      }
      const newId = `${Date.now()}_sig`;
      setAnnotations((prev) => [
        ...prev,
        {
          id: newId,
          type: "image",
          page: targetPage,
          x: Math.min(x, 0.76),
          y: Math.min(y, 0.88),
          width: 0.24,
          height: 0.1,
          imageDataUrl: signatureDataUrl,
          rotateDeg: 0,
        },
      ]);
      setSelection({ kind: "annotation", id: newId });
      setActiveTool("select");
    } else if (activeTool === "redact") {
      const newId = `${Date.now()}_red`;
      setRedactions((prev) => [
        ...prev,
        { id: newId, page: targetPage, x: Math.min(x, 0.72), y: Math.min(y, 0.94), width: 0.28, height: 0.05 },
      ]);
      setSelection({ kind: "redact", id: newId });
      setActiveTool("select");
    }
  };

  const handleExport = async () => {
    if (!pdfFile || thumbs.length === 0) return;
    setExporting(true);
    setErrorMsg(null);
    setStudioProgress({
      percent: 15,
      currentFileIndex: 1,
      totalFiles: 1,
      activeLabel: locale === "id" ? "Menyiapkan ekspor PDF Studio..." : "Preparing PDF Studio export...",
      stage: "processing",
    });
    try {
      const pageOrder = thumbs.map((t) => t.origPageNum);
      // Original-text edits are baked into the source first, so reorder,
      // rotation, annotations and redactions all apply on top of them.
      const sourceFile = await applyTextEditsToFile(pdfFile, textEdits.changedEdits);
      let finalBlob: Blob;
      let engine = "browser-pdf-lib";

      const runLocalExport = async () => {
        setStudioProgress({
          percent: 55,
          currentFileIndex: 1,
          totalFiles: 1,
          activeLabel:
            locale === "id"
              ? "Memproses ekspor PDF Studio langsung di perangkat..."
              : "Rendering PDF Studio export on device...",
          stage: "processing",
        });
        const blob =
          redactions.length > 0
            ? await exportStudioPdfWithRedactionsInBrowser(
                sourceFile,
                pageOrder,
                rotations,
                annotations,
                redactions
              )
            : await exportStudioPdfInBrowser(sourceFile, pageOrder, rotations, annotations);
        setStudioProgress({
          percent: 100,
          currentFileIndex: 1,
          totalFiles: 1,
          activeLabel: locale === "id" ? "Ekspor PDF Studio selesai" : "Studio PDF export complete",
          stage: "done",
        });
        return blob;
      };

      if (redactions.length > 0 && !preferLocalEngine) {
        const fd = new FormData();
        fd.append("file", sourceFile);
        fd.append("page_order_json", JSON.stringify(pageOrder));
        fd.append("rotations_json", JSON.stringify(rotations));
        fd.append(
          "redactions_json",
          JSON.stringify(
            redactions.map(({ page, x, y, width, height }) => ({ page, x, y, width, height }))
          )
        );

        const mappedAnns = await Promise.all(
          annotations.map(async (ann, idx) => {
            if (ann.type === "image" && ann.imageDataUrl) {
              const key = `stamp_${idx}.png`;
              const imgBlob = await (await fetch(ann.imageDataUrl)).blob();
              fd.append("stamp_files", imgBlob, key);
              return { ...ann, imageKey: key, imageDataUrl: undefined };
            }
            return ann;
          })
        );
        fd.append("annotations_json", JSON.stringify(mappedAnns));

        try {
          const res = await postWorkerForm(
            "/api/v1/pdf/studio-export",
            fd,
            `${pdfFile.name.replace(/\.pdf$/i, "")}_edited.pdf`,
            sourceFile.size,
            (info) =>
              setStudioProgress({
                percent: info.percent,
                currentFileIndex: 1,
                totalFiles: 1,
                activeLabel:
                  info.stage === "uploading"
                    ? locale === "id"
                      ? "Mengunggah PDF & redaksi ke worker..."
                      : "Uploading PDF & redactions..."
                    : locale === "id"
                      ? "Menerapkan redaksi permanen di worker..."
                      : "Applying permanent redactions...",
                stage: info.stage,
              })
          );
          finalBlob = res.blob;
          engine = "pymupdf-studio";
        } catch (workerErr) {
          if (
            workerErr instanceof WorkerApiError &&
            (workerErr.code === "network_unreachable" ||
              workerErr.code === "desktop_worker_warming_up")
          ) {
            setCachedWorkerReachable(false);
            finalBlob = await runLocalExport();
            engine = "browser-pdf-lib";
          } else {
            throw workerErr;
          }
        }
      } else {
        finalBlob = await runLocalExport();
      }

      setOutputBlob(finalBlob);
      await addHistoryEntry({
        toolSlug: "organize-pdf",
        toolTitle: "Interactive PDF Studio",
        fileName: `${pdfFile.name.replace(/\.pdf$/i, "")}_studio.pdf`,
        originalBytes: pdfFile.size,
        outputBytes: finalBlob.size,
        executionMode: engine === "browser-pdf-lib" ? "browser" : "server",
        engineUsed: engine,
        blob: finalBlob,
      });
    } catch (err) {
      setErrorMsg(formatUserFriendlyError(err, locale, "studio"));
      setStudioProgress(null);
    } finally {
      setExporting(false);
    }
  };

  const activeThumb = thumbs[activeSlot];
  const selectedAnn =
    selection?.kind === "annotation"
      ? annotations.find((a) => a.id === selection.id && a.page === activeSlot + 1) ?? null
      : null;
  const selectedRed =
    selection?.kind === "redact"
      ? redactions.find((r) => r.id === selection.id && r.page === activeSlot + 1) ?? null
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
              Interactive PDF Studio
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              {redactions.length > 0 ? "Worker Redact" : "100% Local Browser"}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {locale === "id"
              ? "Atur urutan halaman, putar, hapus, edit teks asli, tambah teks, tanda tangan digital (eSign), dan redaksi permanen."
              : "Reorder pages, rotate, delete, edit existing text, place text, draw/upload eSign signatures, and permanently redact regions."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadPdfFile(f);
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <FolderUp className="h-4 w-4" />
            {pdfFile ? "Change PDF" : "Open PDF"}
          </button>

          {pdfFile && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleExport}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Export PDF
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {studioProgress && (
        <OperationProgressBanner progress={studioProgress} locale={locale} />
      )}

      {outputBlob && pdfFile && (
        <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
              Studio PDF ready ({(outputBlob.size / 1024).toFixed(1)} KB).
            </span>
            <ExportActions
              blob={outputBlob}
              filename={`${pdfFile.name.replace(/\.pdf$/i, "")}_studio.pdf`}
              downloadLabel="Download Edited PDF"
              compact
              primaryButtonClassName="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            />
          </div>
          <div className="rounded-xl border border-emerald-200 bg-white p-4 dark:border-emerald-800 dark:bg-slate-900">
            <PdfSlidesPreviewStage
              blob={outputBlob}
              filename={`${pdfFile.name.replace(/\.pdf$/i, "")}_studio.pdf`}
              showCompareSlider={false}
              locale={locale}
              maxBoxW={880}
              maxBoxH={720}
            />
          </div>
        </div>
      )}

      {loadingPdf && (
        <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        </div>
      )}

      {!loadingPdf && thumbs.length > 0 && activeThumb && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Thumbnail Grid */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Pages ({thumbs.length})
              </h2>
              {thumbs.length > 1 && (
                <button
                  type="button"
                  onClick={reverseAllThumbs}
                  className="cursor-pointer rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {locale === "id" ? "Balik Urutan" : "Reverse Order"}
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {locale === "id"
                ? "Seret & lepas kartu halaman untuk mereposisi urutannya."
                : "Drag and drop page cards to reposition order."}
            </p>
            <div className="grid max-h-[600px] grid-cols-2 gap-3 overflow-y-auto pr-1">
              {thumbs.map((thumb, idx) => {
                const selected = idx === activeSlot;
                return (
                  <div
                    key={`${thumb.origPageNum}_${idx}`}
                    draggable
                    onDragStart={() => setDragThumbIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragThumbIdx !== null) reorderThumbDrop(dragThumbIdx, idx);
                      setDragThumbIdx(null);
                    }}
                    onDragEnd={() => setDragThumbIdx(null)}
                    onClick={() => setActiveSlot(idx)}
                    className={`cursor-grab rounded-xl border p-2 transition-colors active:cursor-grabbing ${
                      dragThumbIdx === idx
                        ? "opacity-50 border-blue-400"
                        : selected
                          ? "border-blue-600 bg-blue-50/70 dark:bg-blue-950/40"
                          : "border-slate-200 bg-slate-50 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-950"
                    }`}
                  >
                    <div className="flex h-36 items-center justify-center overflow-hidden rounded bg-white p-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={thumb.dataUrl}
                        alt={`Page ${idx + 1}`}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] font-semibold">
                      <span>#{idx + 1}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveThumb(idx, -1);
                          }}
                          aria-label="Move page earlier"
                          className="cursor-pointer rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveThumb(idx, 1);
                          }}
                          aria-label="Move page later"
                          className="cursor-pointer rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void rotateThumb(thumb.origPageNum);
                          }}
                          aria-label="Rotate page 90 degrees"
                          className="cursor-pointer rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                        >
                          <RotateCw className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateThumb(idx);
                          }}
                          aria-label="Clone page"
                          className="cursor-pointer rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteThumb(idx);
                          }}
                          aria-label="Delete page"
                          className="cursor-pointer rounded p-1 text-red-600 hover:bg-red-100 dark:hover:bg-red-950"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Page Overlay Editor */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTool("select")}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                  activeTool === "select"
                    ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              >
                <MousePointer2 className="h-3.5 w-3.5" />
                Select / Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTool("editText");
                  setSelection(null);
                }}
                aria-pressed={activeTool === "editText"}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                  activeTool === "editText"
                    ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              >
                <TextCursorInput className="h-3.5 w-3.5" />
                {locale === "id" ? "Edit Teks" : "Edit Text"}
              </button>
              <button
                type="button"
                onClick={() => setActiveTool("text")}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                  activeTool === "text"
                    ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                Add Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTool("sign");
                  if (!signatureDataUrl) setShowSignModal(true);
                }}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                  activeTool === "sign"
                    ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                eSign Stamp
              </button>
              <button
                type="button"
                onClick={() => setActiveTool("redact")}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                  activeTool === "redact"
                    ? "border-red-600 bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Permanent Redact
              </button>
              <button
                type="button"
                onClick={() => void rotateThumb(activeThumb.origPageNum)}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate 90°
              </button>
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1 py-0.5 dark:border-slate-700 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setCanvasZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                  disabled={canvasZoom <= 0.75}
                  aria-label="Zoom out Studio canvas"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded text-slate-700 hover:bg-white disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCanvasZoom(1)}
                  title="Reset Studio zoom"
                  className="min-w-[44px] cursor-pointer font-mono text-xs font-bold text-slate-800 dark:text-slate-100"
                >
                  {Math.round(canvasZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setCanvasZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  disabled={canvasZoom >= 2.5}
                  aria-label="Zoom in Studio canvas"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded text-slate-700 hover:bg-white disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAnnotations((prev) => prev.filter((a) => a.page !== activeSlot + 1));
                  setRedactions((prev) => prev.filter((r) => r.page !== activeSlot + 1));
                  textEdits.clearPageEdits(activeThumb.origPageNum);
                  setSelection(null);
                }}
                className="ml-auto inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                <Eraser className="h-3.5 w-3.5" />
                Clear Page Edits
              </button>
            </div>

            {selectedAnn && (
              <div
                aria-label="Selected element controls"
                className="space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900 dark:bg-blue-950/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
                    {selectedAnn.type === "text"
                      ? locale === "id"
                        ? "Edit Teks Terpilih"
                        : "Editing Selected Text"
                      : locale === "id"
                        ? "Edit Stempel Tanda Tangan"
                        : "Editing Selected eSign Stamp"}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={duplicateSelection}
                      className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Copy className="h-3 w-3" />
                      Duplicate
                    </button>
                    {selectedAnn.type === "image" && (
                      <button
                        type="button"
                        onClick={() => setShowSignModal(true)}
                        className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-blue-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300"
                      >
                        Swap Stamp
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={deleteSelection}
                      aria-label="Delete selected item"
                      className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                </div>

                {selectedAnn.type === "text" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label="Edit selected text"
                      value={selectedAnn.text || ""}
                      onChange={(e) => updateAnnotation(selectedAnn.id, { text: e.target.value })}
                      className="min-h-[38px] min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                    <label className="flex items-center gap-1 text-xs font-semibold">
                      Size
                      <input
                        type="number"
                        min={8}
                        max={96}
                        aria-label="Selected font size"
                        value={selectedAnn.fontSize || 14}
                        onChange={(e) =>
                          updateAnnotation(selectedAnn.id, {
                            fontSize: Math.max(8, Math.min(96, Number(e.target.value) || 14)),
                          })
                        }
                        className="min-h-[38px] w-16 rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <input
                      type="color"
                      aria-label="Selected text color"
                      value={selectedAnn.colorHex || "#2563EB"}
                      onChange={(e) =>
                        updateAnnotation(selectedAnn.id, { colorHex: e.target.value })
                      }
                      className="h-9 w-10 cursor-pointer rounded border border-slate-300"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Rotate ({selectedAnn.rotateDeg || 0}°):
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateAnnotation(selectedAnn.id, {
                        rotateDeg: ((selectedAnn.rotateDeg || 0) - 15 + 540) % 360 - 180,
                      })
                    }
                    className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 font-mono font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <RotateCcw className="h-3 w-3" />
                    -15°
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateAnnotation(selectedAnn.id, {
                        rotateDeg: ((selectedAnn.rotateDeg || 0) + 15 + 540) % 360 - 180,
                      })
                    }
                    className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 font-mono font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <RotateCw className="h-3 w-3" />
                    +15°
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateAnnotation(selectedAnn.id, {
                        rotateDeg: ((selectedAnn.rotateDeg || 0) + 90 + 540) % 360 - 180,
                      })
                    }
                    className="min-h-[30px] cursor-pointer rounded border border-slate-300 bg-white px-2 font-mono font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                  >
                    +90°
                  </button>
                  <button
                    type="button"
                    onClick={() => updateAnnotation(selectedAnn.id, { rotateDeg: 0 })}
                    className="min-h-[30px] cursor-pointer rounded border border-slate-300 bg-white px-2 font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                  >
                    0°
                  </button>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    aria-label="Selected element rotation angle"
                    value={selectedAnn.rotateDeg || 0}
                    onChange={(e) =>
                      updateAnnotation(selectedAnn.id, { rotateDeg: Number(e.target.value) })
                    }
                    className="min-w-[110px] flex-1 accent-blue-600"
                  />
                  <label className="flex items-center gap-1 font-semibold">
                    W%
                    <input
                      type="number"
                      min={5}
                      max={95}
                      aria-label="Selected element width percent"
                      value={Math.round(selectedAnn.width * 100)}
                      onChange={(e) => {
                        const nw = Math.max(0.05, Math.min(1 - selectedAnn.x, (Number(e.target.value) || 20) / 100));
                        updateAnnotation(selectedAnn.id, { width: nw });
                      }}
                      className="min-h-[30px] w-14 rounded border border-slate-300 bg-white px-1.5 font-mono dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                </div>
              </div>
            )}

            {selectedRed && (
              <div
                aria-label="Selected redaction controls"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-300 bg-orange-50/70 p-3 text-xs dark:border-orange-900 dark:bg-orange-950/40"
              >
                <span className="font-bold text-orange-900 dark:text-orange-200">
                  Redaction Box ({Math.round(selectedRed.width * 100)}% × {Math.round(selectedRed.height * 100)}%)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={duplicateSelection}
                    className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Copy className="h-3 w-3" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={deleteSelection}
                    aria-label="Delete selected redaction"
                    className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                </div>
              </div>
            )}

            {activeTool === "text" && !selectedAnn && (
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Text to stamp..."
                  className="min-h-[40px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={8}
                  max={96}
                  value={textSize}
                  onChange={(e) => setTextSize(Number(e.target.value) || 14)}
                  aria-label="Font size"
                  className="min-h-[40px] w-20 rounded-lg border border-slate-300 bg-white px-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="color"
                  value={textColor}
                  onChange={(e) => setTextColor(e.target.value)}
                  aria-label="Text color"
                  className="h-10 w-12 cursor-pointer rounded border border-slate-300"
                />
              </div>
            )}

            {activeTool === "sign" && !selectedAnn && (
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950">
                <span>
                  {signatureDataUrl
                    ? "Signature ready — click anywhere on the page below to stamp it."
                    : "Draw or upload a signature first."}
                </span>
                <button
                  type="button"
                  onClick={() => setShowSignModal(true)}
                  className="cursor-pointer font-semibold text-blue-600 underline dark:text-blue-400"
                >
                  {signatureDataUrl ? "Redraw Signature" : "Open Signature Pad"}
                </button>
              </div>
            )}

            {activeTool === "editText" && !selectedAnn && (
              <StudioTextEditPanel
                locale={locale}
                loading={textEdits.loading}
                runCount={textEdits.runs.length}
                changedCount={textEdits.changedEdits.length}
                extractFailed={textEdits.extractError !== null}
                edit={textEdits.selectedEdit}
                onChange={textEdits.updateEdit}
                onRevert={textEdits.revertEdit}
                onDone={() => void textEdits.selectRun(null)}
              />
            )}

            <p className={`text-xs text-slate-500 dark:text-slate-400 ${activeTool === "editText" ? "hidden" : ""}`}>
              {activeTool === "select"
                ? locale === "id"
                  ? "Klik item untuk pilih, seret untuk pindah, tarik sudut untuk resize, tarik tombol atas untuk rotate, atau klik 2x teks untuk edit langsung."
                  : "Click any item to select, drag to move, drag corner handle to resize, drag top knob to rotate, or double-click text to edit inline."
                : locale === "id"
                  ? `Klik area kosong halaman #${activeSlot + 1} untuk menaruh item (langsung terpilih & bisa digeser/resize/rotate).`
                  : `Click anywhere on page #${activeSlot + 1} to place item (auto-selects so you can immediately move, resize, rotate, or edit).`}
            </p>

            {/* Page Canvas */}
            <div className="max-h-[760px] overflow-auto rounded-xl bg-slate-100 p-4 sm:p-6 dark:bg-slate-950">
              <div className="mx-auto w-max">
                <div
                  ref={canvasBoxRef}
                  onClick={handleCanvasClick}
                  className={`relative inline-block rounded border border-slate-300 bg-white shadow-sm ${
                    activeTool === "select" || activeTool === "editText"
                    ? "cursor-default"
                    : "cursor-crosshair"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeThumb.dataUrl}
                    alt={`Active page ${activeSlot + 1}`}
                    draggable={false}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        setActiveImgNat({ src: activeThumb.dataUrl, w: img.naturalWidth, h: img.naturalHeight });
                      }
                    }}
                    style={
                      activeImgNat && activeImgNat.src === activeThumb.dataUrl
                        ? (() => {
                            const fit = computeFittedBox(activeImgNat.w, activeImgNat.h, 860, 700, 220);
                            return {
                              width: `${Math.round(fit.width * canvasZoom)}px`,
                              height: `${Math.round(fit.height * canvasZoom)}px`,
                            };
                          })()
                        : undefined
                    }
                    className={
                      activeImgNat && activeImgNat.src === activeThumb.dataUrl
                        ? "block max-w-none select-none object-contain"
                        : "block max-h-[700px] max-w-full h-auto w-auto select-none object-contain"
                    }
                  />

                  <StudioTextEditLayer
                    canvasRef={canvasBoxRef}
                    runs={textEdits.runs}
                    geometry={textEdits.geometry}
                    edits={textEdits.edits}
                    isChanged={textEdits.isChanged}
                    selectedRunId={textEdits.selectedRunId}
                    interactive={activeTool === "editText"}
                    locale={locale}
                    onSelectRun={(run) => void textEdits.selectRun(run)}
                  />

                  <StudioCanvasOverlays
                    pageNumber={activeSlot + 1}
                    canvasRef={canvasBoxRef}
                    annotations={annotations}
                    redactions={redactions}
                    selection={selection}
                    previewScale={canvasZoom}
                    onSelect={setSelection}
                    onUpdateAnnotation={updateAnnotation}
                    onUpdateRedaction={updateRedaction}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showSignModal && (
        <SignaturePadModal
          onClose={() => setShowSignModal(false)}
          onSave={(url) => {
            setSignatureDataUrl(url);
            if (selectedAnn?.type === "image") {
              updateAnnotation(selectedAnn.id, { imageDataUrl: url });
            }
            setShowSignModal(false);
          }}
        />
      )}
    </div>
  );
}
