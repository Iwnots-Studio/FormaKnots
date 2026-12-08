"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatUserFriendlyError } from "@/lib/errors/humanizeError";
import { ExportActions } from "@/components/shared/ExportActions";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Check,
  FolderUp,
  Loader2,
  Play,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { useStagedFiles } from "@/lib/tools/StagedFilesContext";
import { formatBytes } from "@/lib/tools/autoDetect";
import { resolveBlobPreview, type ResolvedBlobPreview } from "@/lib/tools/previewMedia";
import { WorkerApiError, postWorkerForm, type WorkerProcessedResult } from "@/lib/api/client";
import { runPipelineInBrowser } from "@/lib/client-engines/pipelineClient";
import { setCachedWorkerReachable } from "@/lib/platform/runtime";
import { addHistoryEntry } from "@/lib/storage/historyDb";
import { buildShareableConfigUrl, decodeShareConfig } from "@/lib/tools/shareConfig";
import {
  OperationProgressBanner,
  type OverallOperationProgress,
} from "@/components/shared/OperationProgressBar";
import { PdfSlidesPreviewStage } from "@/components/shared/PdfSlidesPreviewStage";
import { ZoomablePreviewStage } from "@/components/shared/ZoomablePreviewFrame";
import {
  PIPELINE_RECIPES,
  PIPELINE_STEP_CATALOG,
  PIPELINE_STEP_LABELS,
  type StepCategory,
  type StepConfig,
  type StepOp,
} from "./pipelineCatalog";
import { PipelineStepParamsEditor } from "./PipelineStepParams";

interface SavedPipeline {
  id: string;
  name: string;
  steps: StepConfig[];
}

const STEP_CATEGORY_TABS: Array<{ key: StepCategory; en: string; id: string }> = [
  { key: "all", en: "All", id: "Semua" },
  { key: "pdf", en: "PDF Tools", id: "Tool PDF" },
  { key: "convert", en: "Convert & OCR", id: "Konversi & OCR" },
  { key: "image", en: "Image & AI", id: "Gambar & AI" },
  { key: "media-archive", en: "Media & Archive", id: "Media & Arsip" },
];

const PIPELINE_STORAGE = "formaknot_saved_pipelines_v1";

export function PipelineBuilder() {
  const { locale, preferLocalEngine } = useAppPrefs();
  const { stagedFiles, clearStagedFiles } = useStagedFiles();
  const [files, setFiles] = useState<File[]>(() => stagedFiles);
  const [stepCat, setStepCat] = useState<StepCategory>("all");
  const [steps, setSteps] = useState<StepConfig[]>([
    { id: "s1", operation: "images_to_pdf", params: { page_size: "A4", margin_mm: 10 } },
    { id: "s2", operation: "watermark_pdf", params: { text: "CONFIDENTIAL", opacity: 0.25 } },
    { id: "s3", operation: "compress_pdf", params: { mode: "target_size", target_bytes: 512000 } },
    { id: "s4", operation: "strip_metadata", params: {} },
  ]);
  const [savedPipelines, setSavedPipelines] = useState<SavedPipeline[]>([]);
  const [pipelineName, setPipelineName] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [running, setRunning] = useState(false);
  const [pipelineProgress, setPipelineProgress] = useState<OverallOperationProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [output, setOutput] = useState<{
    blob: Blob;
    filename: string;
    report?: Array<{
      step_index: number;
      operation: string;
      input_bytes: number;
      output_bytes: number;
      duration_ms: number;
      notes: string;
    }>;
  } | null>(null);
  const [outputPreview, setOutputPreview] = useState<ResolvedBlobPreview>({
    kind: "none",
    url: null,
    revoke: false,
  });
  const previewUrlRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (stagedFiles.length > 0) {
      clearStagedFiles();
    }
    queueMicrotask(() => {
      try {
        const raw = localStorage.getItem(PIPELINE_STORAGE);
        if (raw) setSavedPipelines(JSON.parse(raw) as SavedPipeline[]);
        if (typeof window !== "undefined") {
          const encoded = new URLSearchParams(window.location.search).get("config");
          if (encoded) {
            const decoded = decodeShareConfig<StepConfig[]>(encoded);
            if (Array.isArray(decoded) && decoded.length > 0) {
              setSteps(decoded);
            }
          }
        }
      } catch {
        // ignore invalid JSON
      }
    });
  }, [stagedFiles.length, clearStagedFiles]);

  const copySharePipelineUrl = async () => {
    if (typeof window === "undefined") return;
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = buildShareableConfigUrl(base, steps);
    await navigator.clipboard?.writeText(url);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const addStep = (op: StepOp) => {
    const meta = PIPELINE_STEP_CATALOG.find((m) => m.op === op);
    setSteps((prev) => [
      ...prev,
      {
        id: `${Date.now()}_${Math.random()}`,
        operation: op,
        params: meta ? { ...meta.defaultParams } : {},
      },
    ]);
  };

  const applyRecipe = (recipeId: string) => {
    const found = PIPELINE_RECIPES.find((r) => r.id === recipeId);
    if (!found) return;
    setSteps(
      found.steps.map((s, idx) => ({
        id: `${Date.now()}_${idx}_${Math.random()}`,
        operation: s.operation,
        params: { ...s.params },
      }))
    );
  };

  const moveStep = (idx: number, delta: -1 | 1) => {
    const next = idx + delta;
    if (next < 0 || next >= steps.length) return;
    const copy = [...steps];
    const [picked] = copy.splice(idx, 1);
    copy.splice(next, 0, picked);
    setSteps(copy);
  };

  const updateParam = (id: string, key: string, value: unknown) => {
    setSteps((prev) =>
      prev.map((s) => (s.id === id ? { ...s, params: { ...s.params, [key]: value } } : s))
    );
  };

  const savePipelineTemplate = () => {
    if (!pipelineName.trim()) return;
    const item: SavedPipeline = { id: `${Date.now()}`, name: pipelineName.trim(), steps };
    const next = [item, ...savedPipelines];
    setSavedPipelines(next);
    localStorage.setItem(PIPELINE_STORAGE, JSON.stringify(next));
    setPipelineName("");
  };

  const handleExecute = async () => {
    if (files.length === 0 || steps.length === 0) return;
    setRunning(true);
    setErrorMsg(null);
    setOutput(null);
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setOutputPreview({ kind: "none", url: null, revoke: false });
    setPipelineProgress({
      percent: 5,
      currentFileIndex: 1,
      totalFiles: steps.length,
      activeLabel: preferLocalEngine
        ? locale === "id"
          ? "Menjalankan Pipeline langsung di perangkat..."
          : "Running Pipeline directly on device..."
        : locale === "id"
          ? "Mengunggah file ke Pipeline Worker..."
          : "Uploading files to Pipeline Worker...",
      stage: preferLocalEngine ? "processing" : "uploading",
    });

    const executeLocal = () =>
      runPipelineInBrowser(files, steps, (info) =>
        setPipelineProgress({
          percent: info.percent,
          currentFileIndex:
            info.stage === "done"
              ? steps.length
              : Math.min(steps.length, Math.max(1, Math.ceil((info.percent / 100) * steps.length))),
          totalFiles: steps.length,
          activeLabel:
            info.stage === "done"
              ? locale === "id"
                ? `Pipeline ${steps.length} langkah selesai`
                : `All ${steps.length} pipeline steps complete`
              : locale === "id"
                ? `Menjalankan ${steps.length} langkah pipeline di perangkat...`
                : `Running ${steps.length} pipeline steps on device...`,
          stage: info.stage,
        })
      );

    try {
      const totalIn = files.reduce((s, f) => s + f.size, 0);
      let res: WorkerProcessedResult;

      // Print imposition runs in the browser only (the worker renders plans, not specs).
      if (preferLocalEngine || steps.some((s) => s.operation === "print_impose")) {
        res = await executeLocal();
      } else {
        const fd = new FormData();
        files.forEach((f) => fd.append("files", f));
        fd.append(
          "steps_json",
          JSON.stringify(steps.map(({ operation, params }) => ({ operation, params })))
        );
        try {
          res = await postWorkerForm(
            "/api/v1/pipeline/execute",
            fd,
            "formaknot_pipeline_result",
            totalIn,
            (info) =>
              setPipelineProgress({
                percent: info.percent,
                currentFileIndex:
                  info.stage === "done"
                    ? steps.length
                    : Math.min(steps.length, Math.max(1, Math.ceil((info.percent / 100) * steps.length))),
                totalFiles: steps.length,
                activeLabel:
                  info.stage === "done"
                    ? locale === "id"
                      ? `Pipeline ${steps.length} langkah selesai`
                      : `All ${steps.length} pipeline steps complete`
                    : info.stage === "uploading"
                      ? locale === "id"
                        ? "Mengunggah sumber pipeline..."
                        : "Uploading pipeline files..."
                      : locale === "id"
                        ? `Menjalankan ${steps.length} langkah pipeline...`
                        : `Executing ${steps.length} pipeline steps...`,
                stage: info.stage,
              })
          );
        } catch (workerErr) {
          if (
            workerErr instanceof WorkerApiError &&
            (workerErr.code === "network_unreachable" ||
              workerErr.code === "desktop_worker_warming_up")
          ) {
            setCachedWorkerReachable(false);
            res = await executeLocal();
          } else {
            throw workerErr;
          }
        }
      }
      const prevRes = await resolveBlobPreview(res.blob, res.filename);
      if (prevRes.revoke && prevRes.url) {
        previewUrlRef.current = prevRes.url;
      }
      setOutputPreview(prevRes);
      setOutput({ blob: res.blob, filename: res.filename, report: res.pipelineReport });
      await addHistoryEntry({
        toolSlug: "pipeline",
        toolTitle: "Workflow Pipeline",
        fileName: res.filename,
        originalBytes: totalIn,
        outputBytes: res.outputBytes,
        executionMode: res.engineUsed.startsWith("browser") ? "browser" : "server",
        engineUsed: res.engineUsed,
        blob: res.blob,
      });
    } catch (err) {
      setErrorMsg(formatUserFriendlyError(err, locale, "pipeline"));
      setPipelineProgress(null);
    } finally {
      setRunning(false);
    }
  };

  const visibleCatalogSteps =
    stepCat === "all"
      ? PIPELINE_STEP_CATALOG
      : PIPELINE_STEP_CATALOG.filter((m) => m.category === stepCat);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
              <Workflow className="h-6 w-6 text-blue-600" aria-hidden="true" />
              Workflow Pipeline Builder
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {locale === "id"
                ? `Rangkai ${PIPELINE_STEP_CATALOG.length} operasi PDF, OCR, Gambar AI, Video/Audio, eBook, dan Arsip ZIP dalam 1 klik tanpa download-upload berulang.`
                : `Chain ${PIPELINE_STEP_CATALOG.length} modular PDF, OCR, AI Image, Media, eBook, and Archive operations into a single 1-click automation.`}
            </p>
          </div>
          <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 font-mono text-xs font-bold text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300">
            {PIPELINE_STEP_CATALOG.length} {locale === "id" ? "Operasi Tersedia" : "Modular Operations"}
          </span>
        </div>
      </div>

      {preferLocalEngine && (
        <div
          className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {locale === "id"
            ? "Mode On-Device aktif: alur kerja PDF, Gambar, OCR, eBook, Video/Audio, & Arsip ZIP langsung diproses di perangkat tanpa perlu server."
            : "On-Device Mode active: PDF, Image, OCR, eBook, Media & ZIP pipeline steps run directly on your device with no worker server required."}
        </div>
      )}

      {preferLocalEngine &&
        steps.some((s) => {
          if (s.operation === "protect_pdf" || s.operation === "unlock_pdf") return true;
          if (s.operation === "convert_document") {
            const fmt = String(s.params?.target_format || "docx").toLowerCase();
            return ["docx", "xlsx", "pptx"].includes(fmt);
          }
          return false;
        }) && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
          >
            <span>
              {locale === "id"
                ? "Salah satu langkah di atas (Kunci/Buka PDF AES-256 atau konversi DOCX/XLSX/PPTX) membutuhkan Worker PC/Docker. Hapus langkah tersebut untuk proses offline penuh, atau sambungkan Worker."
                : "One of your selected steps (AES-256 Protect/Unlock PDF or DOCX/XLSX/PPTX conversion) requires a PC/Docker Worker. Remove that step to run offline, or connect a Worker."}
            </span>
            <Link
              href="/privacy"
              className="inline-flex min-h-[32px] shrink-0 items-center rounded-lg bg-amber-600 px-3 text-[11px] font-bold text-white hover:bg-amber-700"
            >
              {locale === "id" ? "Hubungkan Worker →" : "Connect Worker →"}
            </Link>
          </div>
        )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Input Files + Quick Starter Recipes + Saved Templates */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <input
              ref={inputRef}
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files) setFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
              }}
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <FolderUp className="h-4 w-4" />
                Add Source Files ({files.length})
              </button>
              {files.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFiles([])}
                  aria-label="Clear source files"
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg border border-slate-300 px-3 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  Clear
                </button>
              )}
            </div>

            {files.length > 0 && (
              <ul className="mt-3 space-y-1.5 text-xs">
                {files.map((f, i) => (
                  <li
                    key={`${f.name}_${i}`}
                    className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <span className="truncate font-medium">{f.name}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-slate-500">{formatBytes(f.size)}</span>
                      <button
                        type="button"
                        onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
                        aria-label={`Remove ${f.name}`}
                        className="cursor-pointer rounded p-0.5 text-slate-400 hover:text-red-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              {locale === "id" ? "Resep Workflow Siap Pakai" : "1-Click Starter Recipes"}
            </h2>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {PIPELINE_RECIPES.map((recipe) => (
                <button
                  key={recipe.id}
                  type="button"
                  onClick={() => applyRecipe(recipe.id)}
                  className="cursor-pointer rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-left text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/50"
                >
                  {locale === "id" ? recipe.labelId : recipe.labelEn}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Save / Load Custom Pipeline
            </h2>
            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={pipelineName}
                onChange={(e) => setPipelineName(e.target.value)}
                placeholder="Pipeline name..."
                className="min-h-[40px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={savePipelineTemplate}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white dark:bg-blue-600"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={copySharePipelineUrl}
                title="Copy shareable pipeline link"
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Share2 className="h-3.5 w-3.5" />}
                {copiedUrl ? "Copied" : "Share"}
              </button>
            </div>
            {savedPipelines.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {savedPipelines.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSteps(p.steps)}
                    className="cursor-pointer rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                  >
                    {p.name} ({p.steps.length} steps)
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Categorized Step Library + Ordered Steps Builder */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Pipeline Steps ({steps.length})
              </h2>
              {steps.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSteps([])}
                  className="cursor-pointer text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  {locale === "id" ? "Kosongkan Semua Langkah" : "Clear All Steps"}
                </button>
              )}
            </div>

            {/* Category Tabs for 22 Operations */}
            <div className="flex flex-wrap gap-1.5">
              {STEP_CATEGORY_TABS.map((tab) => {
                const cnt =
                  tab.key === "all"
                    ? PIPELINE_STEP_CATALOG.length
                    : PIPELINE_STEP_CATALOG.filter((m) => m.category === tab.key).length;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStepCat(tab.key)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold ${
                      stepCat === tab.key
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    }`}
                  >
                    {locale === "id" ? tab.id : tab.en} ({cnt})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {visibleCatalogSteps.map((meta) => (
                <button
                  key={meta.op}
                  type="button"
                  onClick={() => addStep(meta.op)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold hover:border-blue-500 dark:border-slate-700 dark:bg-slate-800"
                >
                  <Plus className="h-3 w-3 text-blue-600" />
                  {meta.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {steps.length === 0 && (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                {locale === "id"
                  ? "Belum ada langkah. Klik operasi di atas atau pilih resep workflow di sebelah kiri."
                  : "No steps added yet. Click any operation above or pick a starter recipe on the left."}
              </p>
            )}

            {steps.map((step, idx) => (
              <div
                key={step.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {idx + 1}. {PIPELINE_STEP_LABELS[step.operation]}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveStep(idx, -1)}
                      aria-label="Move step up"
                      className="cursor-pointer rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStep(idx, 1)}
                      aria-label="Move step down"
                      className="cursor-pointer rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSteps((prev) => prev.filter((s) => s.id !== step.id))}
                      aria-label="Delete step"
                      className="cursor-pointer rounded p-1 text-red-600 hover:bg-red-100 dark:hover:bg-red-950"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <PipelineStepParamsEditor step={step} onUpdateParam={updateParam} />
              </div>
            ))}
          </div>

          {pipelineProgress && (
            <OperationProgressBanner progress={pipelineProgress} locale={locale} />
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={files.length === 0 || steps.length === 0 || running}
            onClick={handleExecute}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? "Executing Pipeline..." : "Execute Full Pipeline"}
          </button>

          {output && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                    {output.filename} ({formatBytes(output.blob.size)})
                  </p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    All {output.report?.length || steps.length} steps completed sequentially.
                  </p>
                </div>
                <ExportActions
                  blob={output.blob}
                  filename={output.filename}
                  downloadLabel="Download Output"
                  compact
                  primaryButtonClassName="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                />
              </div>
              {output.report && (
                <ul className="mt-3 space-y-1 font-mono text-[11px] text-emerald-900 dark:text-emerald-200">
                  {output.report.map((r) => (
                    <li key={r.step_index}>
                      #{r.step_index} {r.operation}: {formatBytes(r.input_bytes)} {"->"} {formatBytes(r.output_bytes)} ({r.duration_ms}ms) {r.notes}
                    </li>
                  ))}
                </ul>
              )}
              {outputPreview.kind === "pdf" && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-white p-3.5 dark:border-emerald-800 dark:bg-slate-900">
                  <PdfSlidesPreviewStage
                    blob={output.blob}
                    filename={output.filename}
                    showCompareSlider={false}
                    locale={locale}
                    maxBoxW={840}
                    maxBoxH={700}
                  />
                </div>
              )}
              {outputPreview.kind === "image" && outputPreview.url && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-white p-4 dark:border-emerald-800 dark:bg-slate-900">
                  <ZoomablePreviewStage
                    src={outputPreview.url}
                    alt={`Pipeline output ${output.filename}`}
                    locale={locale}
                    maxBoxW={840}
                    maxBoxH={700}
                    checkerboard
                  />
                </div>
              )}
              {outputPreview.kind === "video" && outputPreview.url && (
                <div className="mt-4 flex justify-center">
                  <video
                    src={outputPreview.url}
                    controls
                    playsInline
                    className="max-h-[340px] max-w-full rounded-lg border border-emerald-300 bg-black"
                  />
                </div>
              )}
              {outputPreview.kind === "audio" && outputPreview.url && (
                <div className="mt-4">
                  <audio src={outputPreview.url} controls className="w-full" />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
