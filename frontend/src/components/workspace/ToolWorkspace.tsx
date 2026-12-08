"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatUserFriendlyError } from "@/lib/errors/humanizeError";
import { ExportActions } from "@/components/shared/ExportActions";
import { StepTrail } from "./StepTrail";
import { InputPreview } from "./InputPreview";
import { GeneratorReady } from "@/components/kit/GeneratorReady";
import { intentForSlug } from "@/lib/tools/intents";
import { getKit } from "@/lib/kit";
import { KitError, defaultParams, type KitParams } from "@/lib/kit/types";
import { KitInspector } from "@/components/kit/KitInspector";
import { saveExportedBlob, setCachedWorkerReachable } from "@/lib/platform/runtime";
import {
  AlertCircle,
  Archive,
  ArrowDown,
  ArrowUp,
  Check,
  FolderDown,
  FolderPlus,
  PanelLeft,
  PanelRight,
  Loader2,
  Play,
  Server,
  Share2,
  ShieldCheck,
  Sliders,
  Trash2,
  Zap,
} from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { Badge, Button, IconButton, Kbd, buttonClass } from "@/components/ui/Button";
import { useOutputFolder } from "@/components/layout/OutputFolderChip";
import {
  TOOLS_REGISTRY,
  type ToolDefinition,
} from "@/lib/tools/registry";
import { formatBytes } from "@/lib/tools/autoDetect";
import { useStagedFiles } from "@/lib/tools/StagedFilesContext";
import {
  WorkerApiError,
  cancelMediaJob,
  comparePdfsOnWorker,
  downloadMediaJob,
  inspectFileMetadataOnWorker,
  inspectPdfFormsOnWorker,
  postWorkerForm,
  purgeServerTempFiles,
  startMediaJob,
  subscribeMediaJobEvents,
  type MediaJobProgressEvent,
  type PdfCompareResult,
  type PdfFormFieldInfo,
} from "@/lib/api/client";
import {
  imagesToPdfInBrowser,
  mergePdfsInBrowser,
  repositionPdfInBrowser,
  splitPdfInBrowser,
  stripPdfMetadataInBrowser,
  watermarkPdfInBrowser,
} from "@/lib/client-engines/pdfClient";
import {
  addPageNumbersInBrowser,
  comparePdfsInBrowser,
  compressPdfInBrowser,
  extractPdfTextInBrowser,
  fillPdfFormsInBrowser,
  inspectPdfFormsInBrowser,
  layoutPdfInBrowser,
  pdfToImagesInBrowser,
  upscalePdfInBrowser,
} from "@/lib/client-engines/pdfExtendedClient";
import {
  faviconPackInBrowser,
  processImageInBrowser,
  removeBackgroundInBrowser,
  stripImageMetadataInBrowser,
} from "@/lib/client-engines/imageClient";
import {
  convertTabularInBrowser,
  ebookConvertInBrowser,
  textDocumentToPdfInBrowser,
} from "@/lib/client-engines/dataClient";
import { optimizeZipInBrowser, packZipInBrowser } from "@/lib/client-engines/archiveClient";
import { runOcrInBrowser } from "@/lib/client-engines/ocrClient";
import { processMediaInBrowser } from "@/lib/client-engines/mediaClient";
import { addHistoryEntry } from "@/lib/storage/historyDb";
import { buildShareableConfigUrl, decodeShareConfig } from "@/lib/tools/shareConfig";
import { ToolIcon } from "@/components/tools/ToolIcon";
import {
  InlineFileProgress,
  OperationProgressBanner,
  type FileProgressState,
  type OverallOperationProgress,
} from "@/components/shared/OperationProgressBar";
import { supportsVisualCompareSlider } from "@/lib/tools/previewMedia";
import { CustomPresetManager } from "./CustomPresetManager";
import {
  BeforeAfterInspector,
  type ProcessedItemResult,
} from "./BeforeAfterInspector";
import {
  MediaSseProgressCard,
  PdfCompareResultPanel,
  PdfFormFieldsEditor,
} from "./ToolSpecialResults";
import { WatermarkPlacementPreview } from "./WatermarkPlacementPreview";
import { PdfRepositionPreview } from "./PdfRepositionPreview";

type ControlValues = {
  presetTab: "preset" | "custom";
  compressionMode: "basic" | "strong" | "target_size" | "custom";
  targetSizeKb: number;
  dpi: number;
  quality: number;
  grayscale: boolean;
  stripMetadata: boolean;
  flatten: boolean;
  outputImageFormat: "webp" | "jpg" | "png" | "avif" | "gif" | "bmp" | "tiff" | "ico";
  resizeWidth: string;
  resizeHeight: string;
  keepAspectRatio: boolean;
  rotateDeg: number;
  mediaFormat: "mp4" | "webm" | "mov" | "mkv" | "gif" | "mp3" | "wav" | "m4a" | "ogg" | "flac" | "opus";
  mediaMode: "balanced" | "small" | "whatsapp" | "target_size" | "custom";
  crf: number;
  videoBitrateKbps: string;
  resolution: "original" | "2160p" | "1440p" | "1080p" | "720p" | "480p" | "360p" | "custom";
  customWidth: string;
  customHeight: string;
  fps: string;
  audioBitrateKbps: number;
  muteAudio: boolean;
  trimStartSec: string;
  trimEndSec: string;
  upscaleFactor: 1 | 1.5 | 2 | 3 | 4;
  upscaleMode: "lanczos_sharp" | "detail_denoise" | "pixel_art";
  sharpenAmount: number;
  upscaleContrast: boolean;
  upscaleSharpen: boolean;
  audioSampleRate: 0 | 44100 | 48000 | 96000;
  audioEnhance: boolean;
  docTargetFormat: "pdf" | "docx" | "xlsx" | "pptx" | "epub" | "txt" | "md" | "html" | "csv" | "json";
  pageSize: "A4" | "Letter" | "Legal";
  orientation: "portrait" | "landscape";
  marginMm: number;
  pageRange: string;
  splitEveryN: number;
  watermarkText: string;
  watermarkOpacity: number;
  watermarkAngle: number;
  watermarkFontSize: number;
  watermarkColorHex: string;
  watermarkPosition: "center" | "tiled" | "top-right" | "bottom-right" | "custom";
  watermarkCustomX: number;
  watermarkCustomY: number;
  pdfPassword: string;
  allowPrint: boolean;
  allowCopy: boolean;
  ocrLanguage: "eng" | "ind" | "eng+ind";
  ocrOutputFormat: "txt" | "md" | "docx" | "searchable_pdf";
  archiveImageQuality: number;
  archiveConvertImages: "keep" | "webp" | "jpg";
  archivePdfMode: "none" | "basic" | "strong" | "upscale";
  faviconAppName: string;
  faviconShortName: string;
  faviconThemeColor: string;
  faviconBgColor: string;
  pageNumPosition: "bottom-center" | "bottom-right" | "bottom-left" | "top-right";
  pageNumTemplate: string;
  pageNumStart: number;
  pageNumFontSize: number;
  pageNumColorHex: string;
  pageNumMarginPt: number;
  cropLeftPt: number;
  cropRightPt: number;
  cropTopPt: number;
  cropBottomPt: number;
  layoutNup: 1 | 2 | 4;
  bgRemoveModel: "auto" | "u2netp" | "u2net" | "isnet-general-use" | "isnet-anime" | "silueta" | "grabcut_fast";
  bgRemoveMode: "transparent" | "solid" | "blur";
  bgRemoveColorHex: string;
  bgRemoveBlurRadius: number;
  bgRemoveFeatherPx: number;
  bgRemoveAlphaMatting: boolean;
  bgRemoveTolerance: number;
  repoOffsetXPt: number;
  repoOffsetYPt: number;
  repoScalePercent: number;
  repoRotateDeg: 0 | 90 | 180 | 270;
  repoTargetPageSize: "original" | "A4" | "Letter" | "Legal";
  repoOrientation: "auto" | "portrait" | "landscape";
  repoAlign: "custom" | "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
  repoMirrorEvenPages: boolean;
};

function initialControlsForTool(slug: string): ControlValues {
  const defaultMediaFmt: ControlValues["mediaFormat"] =
    slug === "video-to-gif"
      ? "gif"
      : slug === "compress-audio" || slug === "audio-converter" || slug === "extract-audio"
        ? "mp3"
        : "mp4";

  const defaultDocFmt: ControlValues["docTargetFormat"] =
    slug === "pdf-to-word"
      ? "docx"
      : slug === "pdf-to-excel"
        ? "xlsx"
        : slug === "pdf-to-ppt"
          ? "pptx"
          : slug === "pdf-to-text"
            ? "txt"
            : slug === "data-to-pdf"
              ? "json"
              : "pdf";

  const isUpscalerTool = slug === "universal-upscaler" || slug === "upscale-pdf";

  return {
    presetTab: slug === "target-size-pdf" || isUpscalerTool ? "custom" : "preset",
    compressionMode: slug === "target-size-pdf" ? "target_size" : "strong",
    targetSizeKb: 500,
    dpi: slug === "upscale-pdf" || slug === "universal-upscaler" ? 300 : 144,
    quality: isUpscalerTool ? 92 : 80,
    grayscale: false,
    stripMetadata: true,
    flatten: false,
    outputImageFormat: slug === "remove-background" ? "png" : "webp",
    resizeWidth: "",
    resizeHeight: "",
    keepAspectRatio: true,
    rotateDeg: 0,
    mediaFormat: defaultMediaFmt,
    mediaMode: slug === "compress-video" ? "small" : "balanced",
    crf: 24,
    videoBitrateKbps: "",
    resolution: "original",
    customWidth: "",
    customHeight: "",
    fps: "",
    audioBitrateKbps: 128,
    muteAudio: false,
    trimStartSec: "",
    trimEndSec: "",
    upscaleFactor: isUpscalerTool ? 2 : 1,
    upscaleMode: "lanczos_sharp",
    sharpenAmount: 0.7,
    upscaleContrast: true,
    upscaleSharpen: true,
    audioSampleRate: slug === "universal-upscaler" ? 48000 : 0,
    audioEnhance: slug === "universal-upscaler",
    docTargetFormat: defaultDocFmt,
    pageSize: "A4",
    orientation: "portrait",
    marginMm: 12,
    pageRange: "all",
    splitEveryN: 1,
    watermarkText: "CONFIDENTIAL",
    watermarkOpacity: 0.28,
    watermarkAngle: 45,
    watermarkFontSize: 42,
    watermarkColorHex: "#2563EB",
    watermarkPosition: "center",
    watermarkCustomX: 0.5,
    watermarkCustomY: 0.5,
    pdfPassword: "",
    allowPrint: true,
    allowCopy: false,
    ocrLanguage: "eng",
    ocrOutputFormat: "txt",
    archiveImageQuality: 78,
    archiveConvertImages: "keep",
    archivePdfMode: "strong",
    faviconAppName: "FormaKnot App",
    faviconShortName: "FormaKnot",
    faviconThemeColor: "#2563EB",
    faviconBgColor: "#F8FAFC",
    pageNumPosition: "bottom-center",
    pageNumTemplate: "{page} / {total}",
    pageNumStart: 1,
    pageNumFontSize: 11,
    pageNumColorHex: "#475569",
    pageNumMarginPt: 24,
    cropLeftPt: 0,
    cropRightPt: 0,
    cropTopPt: 0,
    cropBottomPt: 0,
    layoutNup: slug === "pdf-layout" ? 2 : 1,
    bgRemoveModel: "auto",
    bgRemoveMode: "transparent",
    bgRemoveColorHex: "#FFFFFF",
    bgRemoveBlurRadius: 18,
    bgRemoveFeatherPx: 1,
    bgRemoveAlphaMatting: false,
    bgRemoveTolerance: 38,
    repoOffsetXPt: 0,
    repoOffsetYPt: 0,
    repoScalePercent: 100,
    repoRotateDeg: 0,
    repoTargetPageSize: "original",
    repoOrientation: "auto",
    repoAlign: "center",
    repoMirrorEvenPages: false,
  };
}

function isWorkerNetworkFailure(err: unknown): boolean {
  if (err instanceof WorkerApiError) {
    return err.code === "network_unreachable" || err.code === "desktop_worker_warming_up";
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return (
    msg.includes("network request") ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("load failed")
  );
}

const nowMs = () => performance.now();
const ON_DEVICE_TOOL_COUNT = TOOLS_REGISTRY.filter((t) => t.executionMode !== "server").length;

export function ToolWorkspace({ tool }: { tool: ToolDefinition }) {
  const { locale, t, strictBrowserOnly, preferLocalEngine, workerAvailable } = useAppPrefs();
  const { stagedFiles, clearStagedFiles } = useStagedFiles();
  const [files, setFiles] = useState<File[]>(() => {
    if (stagedFiles.length === 0) return [];
    const compatible = stagedFiles.filter((f) => {
      const ext = f.name.includes(".") ? `.${f.name.split(".").pop()!.toLowerCase()}` : "";
      return tool.acceptedExtensions.includes(ext);
    });
    return compatible.length > 0 ? (tool.multiple ? compatible : [compatible[0]]) : [];
  });
  const [controls, setControls] = useState<ControlValues>(() => initialControlsForTool(tool.slug));
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<ProcessedItemResult[]>([]);
  const [purgeBanner, setPurgeBanner] = useState<string | null>(null);
  const [compareFileB, setCompareFileB] = useState<File | null>(null);
  const [compareResult, setCompareResult] = useState<PdfCompareResult | null>(null);
  const [formFields, setFormFields] = useState<PdfFormFieldInfo[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string | boolean>>({});
  const [flattenForm, setFlattenForm] = useState(false);
  const [inspectingForm, setInspectingForm] = useState(false);
  const [mediaProgress, setMediaProgress] = useState<MediaJobProgressEvent | null>(null);
  const [fileProgress, setFileProgress] = useState<Record<number, FileProgressState>>({});
  const [overallProgress, setOverallProgress] = useState<OverallOperationProgress | null>(null);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const activeJobIdRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const kit = getKit(tool.slug);
  const [kitParams, setKitParams] = useState<KitParams>(() => (kit ? defaultParams(kit) : {}));
  const needsFiles = kit?.needsFiles !== false;
  const [centerTab, setCenterTab] = useState<"canvas" | "output">("canvas");
  const [mobilePane, setMobilePane] = useState<"files" | "canvas" | "inspector">(needsFiles ? "files" : "inspector");
  const [showFilesPane, setShowFilesPane] = useState(needsFiles);
  const [showInspector, setShowInspector] = useState(true);
  const [lastRunMs, setLastRunMs] = useState<number | null>(null);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const outputFolder = useOutputFolder();

  useEffect(() => {
    if (stagedFiles.length > 0) {
      clearStagedFiles();
    }
    queueMicrotask(() => {
      if (typeof window === "undefined") return;
      const encoded = new URLSearchParams(window.location.search).get("config");
      if (!encoded) return;
      const parsed = decodeShareConfig<Partial<ControlValues>>(encoded);
      if (parsed && typeof parsed === "object") {
        setControls((prev) => ({ ...prev, ...parsed }));
      }
    });
  }, [stagedFiles.length, clearStagedFiles]);

  const handleCopyShareLink = async () => {
    if (typeof window === "undefined") return;
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = buildShareableConfigUrl(base, controls);
    await navigator.clipboard?.writeText(url);
    setCopiedShareLink(true);
    setTimeout(() => setCopiedShareLink(false), 2000);
  };

  const runHybrid = async <T,>(
    runWorker: () => Promise<T>,
    runLocal: () => Promise<T>
  ): Promise<T> => {
    if (preferLocalEngine) {
      return runLocal();
    }
    try {
      return await runWorker();
    } catch (err) {
      if (isWorkerNetworkFailure(err)) {
        setCachedWorkerReachable(false);
        return runLocal();
      }
      throw err;
    }
  };

  const handleInspectPdfForms = async () => {
    if (files.length === 0) return;
    setInspectingForm(true);
    setErrorMsg(null);
    try {
      const inspected = await runHybrid(
        () => inspectPdfFormsOnWorker(files[0]),
        () => inspectPdfFormsInBrowser(files[0])
      );
      setFormFields(inspected.fields);
      const nextVals: Record<string, string | boolean> = {};
      inspected.fields.forEach((f) => {
        nextVals[f.name] = f.value ?? "";
      });
      setFormValues(nextVals);
    } catch (err) {
      setErrorMsg(formatUserFriendlyError(err, locale, "pdf"));
    } finally {
      setInspectingForm(false);
    }
  };

  const handleCancelMediaJob = async () => {
    const jobId = activeJobIdRef.current;
    if (!jobId) return;
    await cancelMediaJob(jobId);
  };

  const runWorkerMediaJobWithSse = async (
    file: File,
    mediaOptions: Record<string, unknown>,
    fallbackFilename: string,
    onProgress?: (pct: number) => void
  ) => {
    onProgress?.(8);
    const jobId = await startMediaJob(file, mediaOptions);
    activeJobIdRef.current = jobId;
    setMediaProgress({ job_id: jobId, status: "running", progress: 1, eta_sec: null });
    onProgress?.(12);

    await new Promise<void>((resolve, reject) => {
      const stop = subscribeMediaJobEvents(
        jobId,
        (evt) => {
          setMediaProgress(evt);
          onProgress?.(Math.max(12, Math.min(98, Math.round(evt.progress))));
          if (evt.status === "done") {
            stop();
            resolve();
          } else if (evt.status === "cancelled") {
            stop();
            reject(new Error(locale === "id" ? "Proses media dibatalkan." : "Media job cancelled."));
          } else if (evt.status === "error") {
            stop();
            reject(new Error(evt.error || "FFmpeg worker failed."));
          }
        },
        (err) => reject(err)
      );
    });

    activeJobIdRef.current = null;
    const res = await downloadMediaJob(jobId, fallbackFilename, file.size);
    onProgress?.(100);
    return res;
  };

  const addIncoming = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const incoming = Array.from(list);
    if (tool.slug === "ebook-converter" && incoming[0]) {
      const isEpub = incoming[0].name.toLowerCase().endsWith(".epub");
      setCtrl("docTargetFormat", isEpub ? "pdf" : "epub");
    }
    if (tool.slug === "pdf-form-filler") {
      setFormFields([]);
      setFormValues({});
    }
    setFiles((prev) => (tool.multiple ? [...prev, ...incoming] : [incoming[0]]));
    setMobilePane("inspector");
    setFileProgress({});
    setOverallProgress(null);
    setErrorMsg(null);
  };

  const moveFile = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= files.length) return;
    const copy = [...files];
    const [picked] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, picked);
    setFiles(copy);
    setFileProgress({});
    setOverallProgress(null);
  };

  const setCtrl = <K extends keyof ControlValues>(key: K, val: ControlValues[K]) => {
    setControls((prev) => ({ ...prev, [key]: val }));
  };

  const blockedByPrivacy = strictBrowserOnly && tool.executionMode === "server";
  const workerMissingForServerTool = !strictBrowserOnly && !workerAvailable && tool.executionMode === "server";
  const toolIntent = intentForSlug(tool.slug)?.id ?? "personal";

  const handleRun = async () => {
    const t0 = nowMs();
    await runTool();
    setLastRunMs(nowMs() - t0);
    // Show the Output tab (it falls back to Canvas when the run produced nothing).
    setCenterTab("output");
    setMobilePane("canvas");
  };

  const runTool = async () => {
    if ((needsFiles && files.length === 0) || blockedByPrivacy) return;
    setProcessing(true);
    setErrorMsg(null);
    setCompareResult(null);
    setMediaProgress(null);
    const outList: ProcessedItemResult[] = [];

    const progressSnapshot: Record<number, FileProgressState> = {};
    files.forEach((_, idx) => {
      progressSnapshot[idx] = { percent: 0, stage: "queued" };
    });
    setFileProgress({ ...progressSnapshot });
    setOverallProgress({
      percent: 4,
      currentFileIndex: 1,
      totalFiles: files.length,
      activeLabel: files[0]?.name || tool.title[locale],
      stage: "processing",
    });

    const syncProgress = (
      indices: number[],
      patch: FileProgressState,
      customLabel?: string
    ) => {
      indices.forEach((idx) => {
        progressSnapshot[idx] = patch;
      });
      setFileProgress({ ...progressSnapshot });
      const total = Math.max(1, files.length);
      // Generators run with no input files: the patch itself is the whole job's progress.
      const sum = files.length ? Object.values(progressSnapshot).reduce((acc, s) => acc + s.percent, 0) : patch.percent;
      const doneCount = files.length ? Object.values(progressSnapshot).filter((s) => s.stage === "done").length : patch.stage === "done" ? 1 : 0;
      const allDone = doneCount === total;
      setOverallProgress({
        percent: allDone ? 100 : Math.min(99, Math.round(sum / total)),
        currentFileIndex: Math.min(total, doneCount + (allDone ? 0 : 1)),
        totalFiles: total,
        activeLabel:
          customLabel ||
          (allDone
            ? locale === "id"
              ? `Semua ${total} file selesai diproses`
              : `Completed ${total} file(s)`
            : files[indices[0]]?.name || tool.title[locale]),
        stage: patch.stage,
      });
    };

    const runWorkerForFiles = (
      indices: number[],
      endpoint: string,
      fd: FormData,
      fallbackName: string,
      origBytes: number
    ) =>
      postWorkerForm(endpoint, fd, fallbackName, origBytes, (info) =>
        syncProgress(indices, { percent: info.percent, stage: info.stage })
      );

    const commit = async (list: ProcessedItemResult[]) => {
      setResults(list);
      for (const item of list) {
        await addHistoryEntry({
          toolSlug: tool.slug,
          toolTitle: tool.title[locale],
          fileName: item.outputFilename,
          originalBytes: item.originalBytes,
          outputBytes: item.outputBytes,
          executionMode: item.engineUsed.startsWith("browser") ? "browser" : "server",
          engineUsed: item.engineUsed,
          blob: item.outputBlob,
        });
      }
    };

    try {
      const allIndices = files.map((_, idx) => idx);
      if (kit) {
        const totalIn = files.reduce((sum, f) => sum + f.size, 0);
        syncProgress(allIndices, { percent: 8, stage: "processing" });
        const outs = await kit.run(files, kitParams, {
          locale,
          onProgress: (pct) => syncProgress(allIndices, { percent: Math.max(8, Math.min(99, pct)), stage: "processing" }),
          worker: preferLocalEngine
            ? null
            : async (endpoint, fd, fallbackName) => {
                const r = await runWorkerForFiles(allIndices, endpoint, fd, fallbackName, totalIn);
                return { blob: r.blob, filename: r.filename };
              },
        });
        syncProgress(allIndices, { percent: 100, stage: "done" });
        const stamp = Date.now();
        await commit(
          outs.map((o, i) => {
            const originalBytes = o.source?.size ?? (outs.length === 1 ? totalIn : 0);
            return {
              id: `${stamp}_${i}`,
              originalFile: o.source ?? files[0] ?? new File([], o.filename),
              outputBlob: o.blob,
              outputFilename: o.filename,
              originalBytes,
              outputBytes: o.blob.size,
              savedPercent: originalBytes > o.blob.size ? Number((((originalBytes - o.blob.size) / originalBytes) * 100).toFixed(2)) : 0,
              targetReached: null,
              engineUsed: o.engine ?? "browser-pdf-lib",
              textPreview: o.note,
            };
          })
        );
        return;
      }
      // Multi-file or dual-file special flows
      if (tool.slug === "compare-pdf") {
        const fileA = files[0];
        const fileB = compareFileB ?? files[1];
        if (!fileA || !fileB) {
          throw new Error(
            locale === "id"
              ? "Pilih dua file PDF (PDF A dan PDF B) untuk dibandingkan."
              : "Please select both PDF A and PDF B to compare."
          );
        }
        syncProgress(allIndices, { percent: 35, stage: "processing" });
        const cmp = await runHybrid(
          () => comparePdfsOnWorker(fileA, fileB),
          () => comparePdfsInBrowser(fileA, fileB)
        );
        syncProgress(allIndices, { percent: 100, stage: "done" });
        setCompareResult(cmp);
        return;
      }

      if (
        tool.slug === "archive-optimizer" &&
        (files.length > 1 ||
          ![".zip", ".tar", ".tgz", ".gz"].some((ext) => files[0].name.toLowerCase().endsWith(ext)))
      ) {
        const totalIn = files.reduce((s, f) => s + f.size, 0);
        const itemRes = await runHybrid(
          async () => {
            const fd = new FormData();
            files.forEach((f) => fd.append("files", f));
            const res = await runWorkerForFiles(
              allIndices,
              "/api/v1/archive/pack",
              fd,
              "formaknot_bundle.zip",
              totalIn
            );
            return {
              blob: res.blob,
              filename: res.filename,
              outputBytes: res.outputBytes,
              engineUsed: res.engineUsed,
            };
          },
          async () => {
            syncProgress(allIndices, { percent: 45, stage: "processing" });
            const zipped = await packZipInBrowser(files);
            syncProgress(allIndices, { percent: 100, stage: "done" });
            return {
              blob: zipped,
              filename: "formaknot_bundle.zip",
              outputBytes: zipped.size,
              engineUsed: "browser-jszip",
            };
          }
        );
        outList.push({
          id: `${Date.now()}_pack`,
          originalFile: files[0],
          outputBlob: itemRes.blob,
          outputFilename: itemRes.filename,
          originalBytes: totalIn,
          outputBytes: itemRes.outputBytes,
          savedPercent:
            totalIn > itemRes.outputBytes
              ? Number((((totalIn - itemRes.outputBytes) / totalIn) * 100).toFixed(2))
              : 0,
          targetReached: null,
          engineUsed: itemRes.engineUsed,
        });
      } else if (tool.slug === "merge-pdf") {
        syncProgress(allIndices, { percent: 35, stage: "processing" });
        const mergedBlob = await mergePdfsInBrowser(files);
        syncProgress(allIndices, { percent: 100, stage: "done" });
        const totalIn = files.reduce((s, f) => s + f.size, 0);
        outList.push({
          id: `${Date.now()}_merge`,
          originalFile: files[0],
          outputBlob: mergedBlob,
          outputFilename: "formaknot_merged.pdf",
          originalBytes: totalIn,
          outputBytes: mergedBlob.size,
          savedPercent: totalIn > mergedBlob.size ? Number((((totalIn - mergedBlob.size) / totalIn) * 100).toFixed(2)) : 0,
          targetReached: null,
          engineUsed: "browser-pdf-lib",
        });
      } else if (tool.slug === "images-to-pdf") {
        const useBrowser = preferLocalEngine || tool.executionMode === "hybrid";
        if (useBrowser) {
          syncProgress(allIndices, { percent: 35, stage: "processing" });
          const pdfBlob = await imagesToPdfInBrowser(files, {
            pageSize: controls.pageSize,
            marginMm: controls.marginMm,
          });
          syncProgress(allIndices, { percent: 100, stage: "done" });
          const totalIn = files.reduce((s, f) => s + f.size, 0);
          outList.push({
            id: `${Date.now()}_img2pdf`,
            originalFile: files[0],
            outputBlob: pdfBlob,
            outputFilename: "images_combined.pdf",
            originalBytes: totalIn,
            outputBytes: pdfBlob.size,
            savedPercent: 0,
            targetReached: null,
            engineUsed: "browser-pdf-lib",
          });
        } else {
          const fd = new FormData();
          files.forEach((f) => fd.append("files", f));
          fd.append("page_size", controls.pageSize);
          fd.append("margin_mm", String(controls.marginMm));
          const res = await runWorkerForFiles(allIndices, "/api/v1/image/to-pdf", fd, "images_combined.pdf", files[0].size);
          outList.push({
            id: `${Date.now()}_img2pdf_srv`,
            originalFile: files[0],
            outputBlob: res.blob,
            outputFilename: res.filename,
            originalBytes: res.originalBytes,
            outputBytes: res.outputBytes,
            savedPercent: res.savedPercent,
            targetReached: null,
            engineUsed: res.engineUsed,
          });
        }
      } else {
        // Per-file loop across batch queue
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const stem = file.name.replace(/\.[^.]+$/, "");
          syncProgress([i], { percent: 15, stage: "processing" });

          if (tool.slug === "split-pdf") {
            const parts = await splitPdfInBrowser(file, {
              pageRange: controls.pageRange === "all" ? undefined : controls.pageRange,
              everyN: controls.splitEveryN,
            });
            for (let p = 0; p < parts.length; p++) {
              outList.push({
                id: `${Date.now()}_${i}_${p}`,
                originalFile: file,
                outputBlob: parts[p].blob,
                outputFilename: parts[p].name,
                originalBytes: file.size,
                outputBytes: parts[p].blob.size,
                savedPercent: 0,
                targetReached: null,
                engineUsed: "browser-pdf-lib",
              });
            }
          } else if (tool.slug === "watermark-pdf") {
            const runLocalWatermark = async () => {
              const blob = await watermarkPdfInBrowser(file, {
                text: controls.watermarkText,
                opacity: controls.watermarkOpacity,
                angle: controls.watermarkAngle,
                fontSize: controls.watermarkFontSize,
                colorHex: controls.watermarkColorHex,
                position: controls.watermarkPosition,
                customX: controls.watermarkCustomX,
                customY: controls.watermarkCustomY,
                pages: controls.pageRange,
              });
              return {
                id: `${Date.now()}_${i}`,
                originalFile: file,
                outputBlob: blob,
                outputFilename: `${stem}_watermarked.pdf`,
                originalBytes: file.size,
                outputBytes: blob.size,
                savedPercent: 0,
                targetReached: null,
                engineUsed: "browser-pdf-lib",
              };
            };

            if (preferLocalEngine || controls.presetTab === "preset") {
              outList.push(await runLocalWatermark());
            } else {
              const fd = new FormData();
              fd.append("file", file);
              fd.append(
                "options_json",
                JSON.stringify({
                  text: controls.watermarkText,
                  opacity: controls.watermarkOpacity,
                  angle: controls.watermarkAngle,
                  font_size: controls.watermarkFontSize,
                  color_hex: controls.watermarkColorHex,
                  position: controls.watermarkPosition,
                  custom_x: controls.watermarkCustomX,
                  custom_y: controls.watermarkCustomY,
                  pages: controls.pageRange,
                })
              );
              const outItem = await runHybrid(
                async () => {
                  const res = await runWorkerForFiles(
                    [i],
                    "/api/v1/pdf/watermark",
                    fd,
                    `${stem}_watermarked.pdf`,
                    file.size
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: res.blob,
                    outputFilename: res.filename,
                    originalBytes: res.originalBytes,
                    outputBytes: res.outputBytes,
                    savedPercent: res.savedPercent,
                    targetReached: null,
                    engineUsed: res.engineUsed,
                  };
                },
                runLocalWatermark
              );
              outList.push(outItem);
            }
          } else if (tool.slug === "compress-pdf" || tool.slug === "target-size-pdf") {
            const targetBytesVal =
              controls.compressionMode === "target_size" || controls.presetTab === "custom"
                ? Math.max(1024, Math.round(controls.targetSizeKb * 1024))
                : null;
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    mode: controls.compressionMode,
                    target_bytes: targetBytesVal,
                    dpi: controls.dpi,
                    image_quality: controls.quality,
                    grayscale: controls.grayscale,
                    strip_metadata: controls.stripMetadata,
                    flatten: controls.flatten,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/pdf/compress",
                  fd,
                  `${stem}_compressed.pdf`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: res.savedPercent,
                  targetReached: res.targetReached,
                  engineUsed: res.engineUsed,
                };
              },
              async () => {
                const res = await compressPdfInBrowser(
                  file,
                  {
                    mode: controls.compressionMode,
                    targetBytes: targetBytesVal,
                    dpi: controls.dpi,
                    quality: controls.quality,
                    grayscale: controls.grayscale,
                    stripMetadata: controls.stripMetadata,
                  },
                  (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: `${stem}_compressed.pdf`,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: res.savedPercent,
                  targetReached: res.targetReached,
                  engineUsed: res.engineUsed,
                };
              }
            );
            outList.push(outItem);
          } else if (tool.slug === "compress-image" || tool.slug === "image-converter") {
            const browserFormats = ["webp", "jpg", "png", "avif"];
            const mode = controls.compressionMode === "basic" ? "balanced" : controls.compressionMode;
            const runLocalImg = async () => {
              const localFmt = browserFormats.includes(controls.outputImageFormat)
                ? (controls.outputImageFormat as "webp" | "jpg" | "png" | "avif")
                : "png";
              const res = await processImageInBrowser(
                file,
                {
                  outputFormat: localFmt,
                  mode,
                  quality: controls.quality,
                  targetBytes:
                    mode === "target_size"
                      ? Math.max(1024, Math.round(controls.targetSizeKb * 1024))
                      : undefined,
                  width: controls.resizeWidth ? Number(controls.resizeWidth) : undefined,
                  height: controls.resizeHeight ? Number(controls.resizeHeight) : undefined,
                  keepAspectRatio: controls.keepAspectRatio,
                  rotateDeg: controls.rotateDeg,
                  upscaleFactor: controls.upscaleFactor,
                  upscaleMode: controls.upscaleMode,
                  sharpenAmount: controls.sharpenAmount,
                },
                (pct) => syncProgress([i], { percent: pct, stage: "processing" })
              );
              return {
                id: `${Date.now()}_${i}`,
                originalFile: file,
                outputBlob: res.blob,
                outputFilename: res.filename,
                originalBytes: res.originalBytes,
                outputBytes: res.outputBytes,
                savedPercent: res.savedPercent,
                targetReached: res.targetReached,
                engineUsed: res.engineUsed,
              };
            };
            const canUseBrowserFirst =
              browserFormats.includes(controls.outputImageFormat) &&
              (preferLocalEngine || controls.upscaleFactor <= 1);
            if (canUseBrowserFirst) {
              outList.push(await runLocalImg());
            } else {
              const outItem = await runHybrid<ProcessedItemResult>(async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    output_format: controls.outputImageFormat,
                    mode,
                    quality: controls.quality,
                    target_bytes:
                      mode === "target_size" ? Math.round(controls.targetSizeKb * 1024) : null,
                    width: controls.resizeWidth ? Number(controls.resizeWidth) : null,
                    height: controls.resizeHeight ? Number(controls.resizeHeight) : null,
                    keep_aspect_ratio: controls.keepAspectRatio,
                    rotate_deg: controls.rotateDeg,
                    strip_exif: controls.stripMetadata,
                    upscale_factor: controls.upscaleFactor,
                    upscale_mode: controls.upscaleMode,
                    sharpen_amount: controls.sharpenAmount,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/image/process",
                  fd,
                  `${stem}.${controls.outputImageFormat}`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: res.savedPercent,
                  targetReached: res.targetReached,
                  engineUsed: res.engineUsed,
                };
              }, runLocalImg);
              outList.push(outItem);
            }
          } else if (tool.slug === "remove-background") {
            const bgFmt =
              controls.outputImageFormat === "jpg" || controls.outputImageFormat === "webp"
                ? controls.outputImageFormat
                : "png";
            const bgCfg = {
              bgMode: controls.bgRemoveMode,
              bgColorHex: controls.bgRemoveColorHex,
              bgBlurRadius: controls.bgRemoveBlurRadius,
              featherPx: controls.bgRemoveFeatherPx,
              outputFormat: bgFmt as "png" | "jpg" | "webp",
            };
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    model: controls.bgRemoveModel,
                    alpha_matting: controls.bgRemoveAlphaMatting,
                    feather_px: controls.bgRemoveFeatherPx,
                    bg_mode: controls.bgRemoveMode,
                    bg_color_hex: controls.bgRemoveColorHex,
                    bg_blur_radius: controls.bgRemoveBlurRadius,
                    output_format: bgFmt,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/image/remove-bg",
                  fd,
                  `${stem}_nobg.${bgFmt}`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: res.savedPercent,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                  bgRemoveConfig: bgCfg,
                };
              },
              async () => {
                const res = await removeBackgroundInBrowser(
                  file,
                  {
                    ...bgCfg,
                    tolerance: controls.bgRemoveTolerance,
                  },
                  (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: res.savedPercent,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                  bgRemoveConfig: bgCfg,
                };
              }
            );
            outList.push(outItem);
          } else if (
            ["compress-video", "video-converter", "video-to-gif", "compress-audio", "audio-converter", "extract-audio"].includes(
              tool.slug
            )
          ) {
            const mediaOptions = {
              output_format: controls.mediaFormat,
              mode: controls.mediaMode,
              target_bytes:
                controls.mediaMode === "target_size"
                  ? Math.round(controls.targetSizeKb * 1024)
                  : null,
              crf: controls.crf,
              video_bitrate_kbps: controls.videoBitrateKbps
                ? Number(controls.videoBitrateKbps)
                : null,
              resolution: controls.resolution,
              custom_width: controls.customWidth ? Number(controls.customWidth) : null,
              custom_height: controls.customHeight ? Number(controls.customHeight) : null,
              fps: controls.fps ? Number(controls.fps) : null,
              audio_bitrate_kbps: controls.audioBitrateKbps,
              mute_audio: controls.muteAudio,
              trim_start_sec: controls.trimStartSec ? Number(controls.trimStartSec) : null,
              trim_end_sec: controls.trimEndSec ? Number(controls.trimEndSec) : null,
              upscale_factor: controls.upscaleFactor,
              upscale_sharpen: controls.upscaleSharpen,
              audio_sample_rate: controls.audioSampleRate,
              audio_enhance: controls.audioEnhance,
            };

            const outItem = await runHybrid(
              async () => {
                const res = await runWorkerMediaJobWithSse(
                  file,
                  mediaOptions,
                  `${stem}.${controls.mediaFormat}`,
                  (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: res.savedPercent,
                  targetReached: res.targetReached,
                  engineUsed: res.engineUsed,
                };
              },
              async () => {
                setMediaProgress({ job_id: "wasm", status: "running", progress: 5, eta_sec: null });
                const res = await processMediaInBrowser(
                  file,
                  {
                    outputFormat: controls.mediaFormat,
                    crf: controls.crf,
                    audioBitrateKbps: controls.audioBitrateKbps,
                    resolution: controls.resolution,
                    trimStartSec: controls.trimStartSec ? Number(controls.trimStartSec) : null,
                    trimEndSec: controls.trimEndSec ? Number(controls.trimEndSec) : null,
                    muteAudio: controls.muteAudio,
                    upscaleFactor: controls.upscaleFactor,
                    upscaleSharpen: controls.upscaleSharpen,
                    audioSampleRate: controls.audioSampleRate,
                    audioEnhance: controls.audioEnhance,
                  },
                  (pct) => {
                    setMediaProgress({ job_id: "wasm", status: "running", progress: pct, eta_sec: null });
                    syncProgress([i], { percent: pct, stage: "processing" });
                  }
                );
                const savedPct =
                  file.size > res.blob.size
                    ? Number((((file.size - res.blob.size) / file.size) * 100).toFixed(2))
                    : 0;
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: file.size,
                  outputBytes: res.blob.size,
                  savedPercent: savedPct,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                };
              }
            );
            outList.push(outItem);
          } else if (tool.slug === "pdf-to-images") {
            const imgFmt =
              controls.outputImageFormat === "jpg"
                ? "jpg"
                : controls.outputImageFormat === "webp"
                  ? "webp"
                  : "png";
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append("fmt", imgFmt === "jpg" ? "jpg" : "png");
                fd.append("dpi", String(controls.dpi));
                fd.append("page_range", controls.pageRange);
                fd.append("upscale_factor", String(controls.upscaleFactor));
                fd.append("upscale_mode", controls.upscaleMode);
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/pdf/to-images",
                  fd,
                  `${stem}_pages.zip`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "pymupdf",
                };
              },
              async () => {
                const zipBlob = await pdfToImagesInBrowser(
                  file,
                  {
                    format: imgFmt,
                    dpi: controls.dpi,
                    pageRange: controls.pageRange,
                    upscaleFactor: controls.upscaleFactor,
                  },
                  (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: zipBlob,
                  outputFilename: `${stem}_pages.zip`,
                  originalBytes: file.size,
                  outputBytes: zipBlob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-pdfjs-images",
                };
              }
            );
            outList.push(outItem);
          } else if (
            ["word-to-pdf", "excel-to-pdf", "ppt-to-pdf", "markdown-to-pdf", "data-to-pdf", "ebook-converter", "pdf-to-word", "pdf-to-excel", "pdf-to-ppt", "pdf-to-text"].includes(
              tool.slug
            )
          ) {
            const lowerName = file.name.toLowerCase();
            const canTabularLocal =
              tool.slug === "data-to-pdf" &&
              ["json", "csv", "md"].includes(controls.docTargetFormat) &&
              (lowerName.endsWith(".csv") || lowerName.endsWith(".json"));
            const canDocPdfLocal =
              (tool.slug === "markdown-to-pdf" || tool.slug === "data-to-pdf") &&
              controls.docTargetFormat === "pdf";
            const canPdfTextLocal =
              tool.slug === "pdf-to-text" &&
              ["txt", "md", "html"].includes(controls.docTargetFormat);
            const canEbookLocal =
              tool.slug === "ebook-converter" &&
              (lowerName.endsWith(".epub") || controls.docTargetFormat === "epub") &&
              ["epub", "pdf", "md", "html", "txt"].includes(controls.docTargetFormat);

            const runLocalDoc = async (): Promise<ProcessedItemResult> => {
              if (canTabularLocal) {
                const out = await convertTabularInBrowser(
                  file,
                  controls.docTargetFormat as "json" | "csv" | "md"
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: out.blob,
                  outputFilename: out.filename,
                  originalBytes: file.size,
                  outputBytes: out.blob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-tabular",
                  textPreview: await out.blob.text(),
                };
              }
              if (canPdfTextLocal) {
                const out = await extractPdfTextInBrowser(
                  file,
                  controls.docTargetFormat as "txt" | "md" | "html",
                  controls.pageRange
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: out.blob,
                  outputFilename: out.filename,
                  originalBytes: file.size,
                  outputBytes: out.blob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-pdfjs-text",
                  textPreview: out.textPreview,
                };
              }
              if (canEbookLocal) {
                const out = await ebookConvertInBrowser(file, controls.docTargetFormat);
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: out.blob,
                  outputFilename: out.filename,
                  originalBytes: file.size,
                  outputBytes: out.blob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-epub-jszip",
                  textPreview: out.textPreview,
                };
              }
              if (canDocPdfLocal) {
                const pdfBlob = await textDocumentToPdfInBrowser(file, {
                  pageSize: controls.pageSize,
                  orientation: controls.orientation,
                  marginMm: controls.marginMm,
                });
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: pdfBlob,
                  outputFilename: `${stem}.pdf`,
                  originalBytes: file.size,
                  outputBytes: pdfBlob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-pdf-lib",
                };
              }
              throw new Error(
                "Konversi dokumen Office (.docx/.xlsx/.pptx) memerlukan Worker PC/Docker. Hubungkan Worker lewat menu Privasi."
              );
            };

            const hasLocalDocEngine =
              canTabularLocal || canDocPdfLocal || canPdfTextLocal || canEbookLocal;

            if (preferLocalEngine && hasLocalDocEngine) {
              outList.push(await runLocalDoc());
            } else {
              const runDocWorker = async (): Promise<ProcessedItemResult> => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    target_format: controls.docTargetFormat,
                    page_size: controls.pageSize,
                    orientation: controls.orientation,
                    margin_mm: controls.marginMm,
                    page_range: controls.pageRange,
                    dpi: controls.dpi,
                    upscale_factor: controls.upscaleFactor,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/convert/document",
                  fd,
                  `${stem}.${controls.docTargetFormat}`,
                  file.size
                );
                let textPreview: string | undefined;
                if (["txt", "md", "csv", "json", "html"].includes(controls.docTargetFormat)) {
                  textPreview = await res.blob.text();
                }
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                  textPreview,
                };
              };
              outList.push(
                hasLocalDocEngine ? await runHybrid(runDocWorker, runLocalDoc) : await runDocWorker()
              );
            }
          } else if (tool.slug === "protect-pdf") {
            if (!controls.pdfPassword) {
              throw new Error(locale === "id" ? "Masukkan password PDF terlebih dahulu." : "Please enter a PDF password.");
            }
            const fd = new FormData();
            fd.append("file", file);
            fd.append(
              "options_json",
              JSON.stringify({
                user_password: controls.pdfPassword,
                allow_print: controls.allowPrint,
                allow_copy: controls.allowCopy,
              })
            );
            const res = await runWorkerForFiles([i], "/api/v1/pdf/protect", fd, `${stem}_protected.pdf`, file.size);
            outList.push({
              id: `${Date.now()}_${i}`,
              originalFile: file,
              outputBlob: res.blob,
              outputFilename: res.filename,
              originalBytes: res.originalBytes,
              outputBytes: res.outputBytes,
              savedPercent: 0,
              targetReached: null,
              engineUsed: "pikepdf-aes256",
            });
          } else if (tool.slug === "unlock-pdf") {
            if (!controls.pdfPassword) {
              throw new Error(locale === "id" ? "Masukkan password PDF saat ini." : "Please enter the current PDF password.");
            }
            const fd = new FormData();
            fd.append("file", file);
            fd.append("password", controls.pdfPassword);
            const res = await runWorkerForFiles([i], "/api/v1/pdf/unlock", fd, `${stem}_unlocked.pdf`, file.size);
            outList.push({
              id: `${Date.now()}_${i}`,
              originalFile: file,
              outputBlob: res.blob,
              outputFilename: res.filename,
              originalBytes: res.originalBytes,
              outputBytes: res.outputBytes,
              savedPercent: 0,
              targetReached: null,
              engineUsed: "pikepdf",
            });
          } else if (tool.slug === "ocr-extract") {
            const runLocalOcr = async (): Promise<ProcessedItemResult> => {
              const txt = await runOcrInBrowser(file, controls.ocrLanguage, (pct) =>
                syncProgress([i], { percent: pct, stage: "processing" })
              );
              if (controls.ocrOutputFormat === "searchable_pdf") {
                const txtFile = new File([txt], `${stem}.txt`, { type: "text/plain" });
                const pdfBlob = await textDocumentToPdfInBrowser(txtFile);
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: pdfBlob,
                  outputFilename: `${stem}_ocr.pdf`,
                  originalBytes: file.size,
                  outputBytes: pdfBlob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-tesseract-pdf",
                };
              }
              const outExt = controls.ocrOutputFormat === "md" ? "md" : "txt";
              const blob = new Blob([txt], { type: "text/plain" });
              return {
                id: `${Date.now()}_${i}`,
                originalFile: file,
                outputBlob: blob,
                outputFilename: `${stem}_ocr.${outExt}`,
                originalBytes: file.size,
                outputBytes: blob.size,
                savedPercent: 0,
                targetReached: null,
                engineUsed: "browser-tesseract-js",
                textPreview: txt,
              };
            };

            const outItem = await runHybrid<ProcessedItemResult>(async () => {
              const fd = new FormData();
              fd.append("file", file);
              fd.append(
                "options_json",
                JSON.stringify({
                  language: controls.ocrLanguage,
                  output_format: controls.ocrOutputFormat,
                  dpi: controls.dpi,
                })
              );
              const ext =
                controls.ocrOutputFormat === "searchable_pdf" ? "pdf" : controls.ocrOutputFormat;
              const res = await runWorkerForFiles(
                [i],
                "/api/v1/ocr/extract",
                fd,
                `${stem}_ocr.${ext}`,
                file.size
              );
              const textPreview = ["txt", "md"].includes(ext) ? await res.blob.text() : undefined;
              return {
                id: `${Date.now()}_${i}`,
                originalFile: file,
                outputBlob: res.blob,
                outputFilename: res.filename,
                originalBytes: res.originalBytes,
                outputBytes: res.outputBytes,
                savedPercent: 0,
                targetReached: null,
                engineUsed: res.engineUsed,
                textPreview,
              };
            }, runLocalOcr);
            outList.push(outItem);
          } else if (tool.slug === "metadata-stripper") {
            const isPdfFile = file.name.toLowerCase().endsWith(".pdf");
            const isImgFile = /\.(png|jpe?g|webp|avif|bmp)$/i.test(file.name);
            const runLocalStrip = async (): Promise<ProcessedItemResult> => {
              if (isPdfFile) {
                const cleanPdf = await stripPdfMetadataInBrowser(file);
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: cleanPdf,
                  outputFilename: `${stem}_clean.pdf`,
                  originalBytes: file.size,
                  outputBytes: cleanPdf.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-pdf-lib",
                };
              }
              if (isImgFile) {
                const cleanImg = await stripImageMetadataInBrowser(file);
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: cleanImg.blob,
                  outputFilename: cleanImg.filename,
                  originalBytes: file.size,
                  outputBytes: cleanImg.blob.size,
                  savedPercent:
                    file.size > cleanImg.blob.size
                      ? Number((((file.size - cleanImg.blob.size) / file.size) * 100).toFixed(2))
                      : 0,
                  targetReached: null,
                  engineUsed: "browser-canvas-clean",
                };
              }
              throw new Error(
                "Pembersihan metadata media audio/video membutuhkan Worker PC/Docker. Hubungkan Worker di menu Privasi."
              );
            };

            const runWorkerStrip = async (): Promise<ProcessedItemResult> => {
              let metadataBefore: Record<string, string> | undefined;
              try {
                const inspected = await inspectFileMetadataOnWorker(file);
                metadataBefore = inspected.metadata;
              } catch {
                // ignore if inspect unavailable
              }
              const fd = new FormData();
              fd.append("file", file);
              const ext = file.name.split(".").pop() || "bin";
              const res = await runWorkerForFiles(
                [i],
                "/api/v1/privacy/strip",
                fd,
                `${stem}_clean.${ext}`,
                file.size
              );
              return {
                id: `${Date.now()}_${i}`,
                originalFile: file,
                outputBlob: res.blob,
                outputFilename: res.filename,
                originalBytes: res.originalBytes,
                outputBytes: res.outputBytes,
                savedPercent: res.savedPercent,
                targetReached: null,
                engineUsed: "privacy-stripper",
                removedFields: res.removedFields,
                metadataBefore,
              };
            };

            outList.push(
              isPdfFile || isImgFile
                ? await runHybrid(runWorkerStrip, runLocalStrip)
                : await runWorkerStrip()
            );
          } else if (tool.slug === "archive-optimizer") {
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    image_quality: controls.archiveImageQuality,
                    convert_images_to: controls.archiveConvertImages,
                    pdf_mode: controls.archivePdfMode,
                    strip_metadata: controls.stripMetadata,
                    upscale_factor: controls.upscaleFactor,
                    upscale_mode: controls.upscaleMode,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/archive/optimize",
                  fd,
                  `${stem}_optimized.zip`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: res.savedPercent,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                };
              },
              async () => {
                const optBlob = await optimizeZipInBrowser(
                  file,
                  {
                    imageQuality: controls.archiveImageQuality,
                    convertImagesTo: controls.archiveConvertImages,
                    upscaleFactor: controls.upscaleFactor,
                    upscaleMode: controls.upscaleMode,
                  },
                  (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                );
                const saved = Math.max(0, file.size - optBlob.size);
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: optBlob,
                  outputFilename: `${stem}_optimized.zip`,
                  originalBytes: file.size,
                  outputBytes: optBlob.size,
                  savedPercent: file.size > 0 ? Number(((saved / file.size) * 100).toFixed(2)) : 0,
                  targetReached: null,
                  engineUsed: "browser-jszip-optimize",
                };
              }
            );
            outList.push(outItem);
          } else if (tool.slug === "favicon-generator") {
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    app_name: controls.faviconAppName,
                    short_name: controls.faviconShortName,
                    theme_color: controls.faviconThemeColor,
                    background_color: controls.faviconBgColor,
                    upscale_mode: controls.upscaleMode,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/favicon/generate",
                  fd,
                  "formaknot_favicon_pack.zip",
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                };
              },
              async () => {
                const zipBlob = await faviconPackInBrowser(file, {
                  appName: controls.faviconAppName,
                  shortName: controls.faviconShortName,
                  themeColor: controls.faviconThemeColor,
                  backgroundColor: controls.faviconBgColor,
                });
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: zipBlob,
                  outputFilename: "formaknot_favicon_pack.zip",
                  originalBytes: file.size,
                  outputBytes: zipBlob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-canvas-favicon",
                };
              }
            );
            outList.push(outItem);
          } else if (tool.slug === "page-numbers-pdf") {
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    position: controls.pageNumPosition,
                    template: controls.pageNumTemplate,
                    start_num: controls.pageNumStart,
                    font_size: controls.pageNumFontSize,
                    color_hex: controls.pageNumColorHex,
                    margin_pt: controls.pageNumMarginPt,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/pdf/page-numbers",
                  fd,
                  `${stem}_numbered.pdf`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                };
              },
              async () => {
                const outBlob = await addPageNumbersInBrowser(file, {
                  position: controls.pageNumPosition,
                  template: controls.pageNumTemplate,
                  startNum: controls.pageNumStart,
                  fontSize: controls.pageNumFontSize,
                  colorHex: controls.pageNumColorHex,
                  marginPt: controls.pageNumMarginPt,
                });
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: outBlob,
                  outputFilename: `${stem}_numbered.pdf`,
                  originalBytes: file.size,
                  outputBytes: outBlob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-pdf-lib",
                };
              }
            );
            outList.push(outItem);
          } else if (tool.slug === "pdf-layout") {
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    crop_left_pt: controls.cropLeftPt,
                    crop_right_pt: controls.cropRightPt,
                    crop_top_pt: controls.cropTopPt,
                    crop_bottom_pt: controls.cropBottomPt,
                    nup: controls.layoutNup,
                    page_size: controls.pageSize === "Legal" ? "Letter" : controls.pageSize,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/pdf/layout",
                  fd,
                  `${stem}_layout.pdf`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                };
              },
              async () => {
                const outBlob = await layoutPdfInBrowser(file, {
                  cropLeftPt: controls.cropLeftPt,
                  cropRightPt: controls.cropRightPt,
                  cropTopPt: controls.cropTopPt,
                  cropBottomPt: controls.cropBottomPt,
                  nup: controls.layoutNup,
                  pageSize: controls.pageSize === "Legal" ? "Letter" : controls.pageSize,
                });
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: outBlob,
                  outputFilename: `${stem}_layout.pdf`,
                  originalBytes: file.size,
                  outputBytes: outBlob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-pdf-lib",
                };
              }
            );
            outList.push(outItem);
          } else if (tool.slug === "reposition-pdf") {
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    offset_x_pt: controls.repoOffsetXPt,
                    offset_y_pt: controls.repoOffsetYPt,
                    scale_percent: controls.repoScalePercent,
                    rotate_deg: controls.repoRotateDeg,
                    target_page_size: controls.repoTargetPageSize,
                    orientation: controls.repoOrientation,
                    align: controls.repoAlign,
                    mirror_even_pages: controls.repoMirrorEvenPages,
                    page_range: controls.pageRange,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/pdf/reposition",
                  fd,
                  `${stem}_repositioned.pdf`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                };
              },
              async () => {
                syncProgress([i], { percent: 40, stage: "processing" });
                const outBlob = await repositionPdfInBrowser(file, {
                  offsetXPt: controls.repoOffsetXPt,
                  offsetYPt: controls.repoOffsetYPt,
                  scalePercent: controls.repoScalePercent,
                  rotateDeg: controls.repoRotateDeg,
                  targetPageSize: controls.repoTargetPageSize,
                  orientation: controls.repoOrientation,
                  align: controls.repoAlign,
                  mirrorEvenPages: controls.repoMirrorEvenPages,
                  pageRange: controls.pageRange,
                });
                syncProgress([i], { percent: 100, stage: "done" });
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: outBlob,
                  outputFilename: `${stem}_repositioned.pdf`,
                  originalBytes: file.size,
                  outputBytes: outBlob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-pdf-lib",
                };
              }
            );
            outList.push(outItem);
          } else if (tool.slug === "pdf-form-filler") {
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append("values_json", JSON.stringify(formValues));
                fd.append("flatten", String(flattenForm));
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/pdf/forms/fill",
                  fd,
                  `${stem}_filled.pdf`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                };
              },
              async () => {
                const outBlob = await fillPdfFormsInBrowser(file, formValues, flattenForm);
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: outBlob,
                  outputFilename: `${stem}_filled.pdf`,
                  originalBytes: file.size,
                  outputBytes: outBlob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-pdf-lib",
                };
              }
            );
            outList.push(outItem);
          } else if (tool.slug === "upscale-pdf") {
            const outItem = await runHybrid(
              async () => {
                const fd = new FormData();
                fd.append("file", file);
                fd.append(
                  "options_json",
                  JSON.stringify({
                    scale_factor: Math.max(1.25, controls.upscaleFactor),
                    upscale_mode: controls.upscaleMode,
                    target_dpi: Math.max(150, controls.dpi),
                    enhance_contrast: controls.upscaleContrast,
                    sharpen_amount: controls.sharpenAmount,
                  })
                );
                const res = await runWorkerForFiles(
                  [i],
                  "/api/v1/pdf/upscale",
                  fd,
                  `${stem}_upscaled.pdf`,
                  file.size
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: res.blob,
                  outputFilename: res.filename,
                  originalBytes: res.originalBytes,
                  outputBytes: res.outputBytes,
                  savedPercent: res.savedPercent,
                  targetReached: null,
                  engineUsed: res.engineUsed,
                };
              },
              async () => {
                const outBlob = await upscalePdfInBrowser(
                  file,
                  {
                    targetDpi: Math.max(150, controls.dpi),
                    scaleFactor: Math.max(1.25, controls.upscaleFactor),
                    enhanceContrast: controls.upscaleContrast,
                  },
                  (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                );
                return {
                  id: `${Date.now()}_${i}`,
                  originalFile: file,
                  outputBlob: outBlob,
                  outputFilename: `${stem}_upscaled.pdf`,
                  originalBytes: file.size,
                  outputBytes: outBlob.size,
                  savedPercent: 0,
                  targetReached: null,
                  engineUsed: "browser-pdfjs-upscaler",
                };
              }
            );
            outList.push(outItem);
          } else if (tool.slug === "universal-upscaler") {
            const ext = file.name.includes(".") ? `.${file.name.split(".").pop()!.toLowerCase()}` : "";
            const effectiveScale = Math.max(1.5, controls.upscaleFactor);

            if (ext === ".pdf") {
              const outItem = await runHybrid(
                async () => {
                  const fd = new FormData();
                  fd.append("file", file);
                  fd.append(
                    "options_json",
                    JSON.stringify({
                      scale_factor: effectiveScale,
                      upscale_mode: controls.upscaleMode,
                      target_dpi: Math.max(150, controls.dpi),
                      enhance_contrast: controls.upscaleContrast,
                      sharpen_amount: controls.sharpenAmount,
                    })
                  );
                  const res = await runWorkerForFiles(
                    [i],
                    "/api/v1/pdf/upscale",
                    fd,
                    `${stem}_hd.pdf`,
                    file.size
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: res.blob,
                    outputFilename: res.filename,
                    originalBytes: res.originalBytes,
                    outputBytes: res.outputBytes,
                    savedPercent: res.savedPercent,
                    targetReached: null,
                    engineUsed: res.engineUsed,
                  };
                },
                async () => {
                  const outBlob = await upscalePdfInBrowser(
                    file,
                    {
                      targetDpi: Math.max(150, controls.dpi),
                      scaleFactor: effectiveScale,
                      enhanceContrast: controls.upscaleContrast,
                    },
                    (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: outBlob,
                    outputFilename: `${stem}_hd.pdf`,
                    originalBytes: file.size,
                    outputBytes: outBlob.size,
                    savedPercent: 0,
                    targetReached: null,
                    engineUsed: "browser-pdfjs-upscaler",
                  };
                }
              );
              outList.push(outItem);
            } else if ([".zip", ".tar", ".tgz", ".gz"].includes(ext)) {
              const outItem = await runHybrid(
                async () => {
                  const fd = new FormData();
                  fd.append("file", file);
                  fd.append(
                    "options_json",
                    JSON.stringify({
                      image_quality: Math.max(88, controls.quality),
                      convert_images_to: "png",
                      pdf_mode: "upscale",
                      strip_metadata: controls.stripMetadata,
                      upscale_factor: effectiveScale,
                      upscale_mode: controls.upscaleMode,
                    })
                  );
                  const res = await runWorkerForFiles(
                    [i],
                    "/api/v1/archive/optimize",
                    fd,
                    `${stem}_upscaled.zip`,
                    file.size
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: res.blob,
                    outputFilename: res.filename,
                    originalBytes: res.originalBytes,
                    outputBytes: res.outputBytes,
                    savedPercent: res.savedPercent,
                    targetReached: null,
                    engineUsed: res.engineUsed,
                  };
                },
                async () => {
                  const zipBlob = await optimizeZipInBrowser(
                    file,
                    {
                      imageQuality: Math.max(88, controls.quality),
                      convertImagesTo: "png",
                      upscaleFactor: effectiveScale,
                      upscaleMode: controls.upscaleMode,
                    },
                    (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: zipBlob,
                    outputFilename: `${stem}_upscaled.zip`,
                    originalBytes: file.size,
                    outputBytes: zipBlob.size,
                    savedPercent: 0,
                    targetReached: null,
                    engineUsed: "browser-jszip-upscaler",
                  };
                }
              );
              outList.push(outItem);
            } else if ([".mp4", ".mov", ".mkv", ".webm", ".avi"].includes(ext)) {
              const outFmt = ext === ".webm" ? "webm" : "mp4";
              const vidOpts = {
                output_format: outFmt,
                mode: "custom",
                crf: Math.min(20, controls.crf),
                resolution: controls.resolution,
                upscale_factor: effectiveScale,
                upscale_sharpen: controls.upscaleSharpen,
                audio_sample_rate: controls.audioSampleRate,
                audio_enhance: controls.audioEnhance,
              };
              const outItem = await runHybrid(
                async () => {
                  const res = await runWorkerMediaJobWithSse(
                    file,
                    vidOpts,
                    `${stem}_upscaled.${outFmt}`,
                    (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: res.blob,
                    outputFilename: res.filename,
                    originalBytes: res.originalBytes,
                    outputBytes: res.outputBytes,
                    savedPercent: res.savedPercent,
                    targetReached: res.targetReached,
                    engineUsed: res.engineUsed,
                  };
                },
                async () => {
                  setMediaProgress({ job_id: "wasm", status: "running", progress: 5, eta_sec: null });
                  const res = await processMediaInBrowser(
                    file,
                    {
                      outputFormat: outFmt,
                      crf: Math.min(20, controls.crf),
                      resolution: controls.resolution,
                      upscaleFactor: effectiveScale,
                      upscaleSharpen: controls.upscaleSharpen,
                    },
                    (pct) => {
                      setMediaProgress({ job_id: "wasm", status: "running", progress: pct, eta_sec: null });
                      syncProgress([i], { percent: pct, stage: "processing" });
                    }
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: res.blob,
                    outputFilename: `${stem}_upscaled.${outFmt}`,
                    originalBytes: file.size,
                    outputBytes: res.blob.size,
                    savedPercent: 0,
                    targetReached: null,
                    engineUsed: res.engineUsed,
                  };
                }
              );
              outList.push(outItem);
            } else if ([".mp3", ".wav", ".m4a", ".ogg", ".flac", ".opus"].includes(ext)) {
              const outFmt = ext === ".wav" ? "wav" : "flac";
              const audOpts = {
                output_format: outFmt,
                mode: "custom",
                audio_bitrate_kbps: 320,
                audio_sample_rate: controls.audioSampleRate || 48000,
                audio_enhance: controls.audioEnhance,
              };
              const outItem = await runHybrid(
                async () => {
                  const res = await runWorkerMediaJobWithSse(
                    file,
                    audOpts,
                    `${stem}_hires.${outFmt}`,
                    (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: res.blob,
                    outputFilename: res.filename,
                    originalBytes: res.originalBytes,
                    outputBytes: res.outputBytes,
                    savedPercent: res.savedPercent,
                    targetReached: res.targetReached,
                    engineUsed: res.engineUsed,
                  };
                },
                async () => {
                  setMediaProgress({ job_id: "wasm", status: "running", progress: 5, eta_sec: null });
                  const res = await processMediaInBrowser(
                    file,
                    {
                      outputFormat: outFmt,
                      audioBitrateKbps: 320,
                      audioSampleRate: controls.audioSampleRate || 48000,
                      audioEnhance: controls.audioEnhance,
                    },
                    (pct) => {
                      setMediaProgress({ job_id: "wasm", status: "running", progress: pct, eta_sec: null });
                      syncProgress([i], { percent: pct, stage: "processing" });
                    }
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: res.blob,
                    outputFilename: `${stem}_hires.${outFmt}`,
                    originalBytes: file.size,
                    outputBytes: res.blob.size,
                    savedPercent: 0,
                    targetReached: null,
                    engineUsed: res.engineUsed,
                  };
                }
              );
              outList.push(outItem);
            } else {
              const targetImgFmt =
                controls.outputImageFormat === "jpg" || controls.outputImageFormat === "webp"
                  ? controls.outputImageFormat
                  : "png";
              const outItem = await runHybrid(
                async () => {
                  const fd = new FormData();
                  fd.append("file", file);
                  fd.append(
                    "options_json",
                    JSON.stringify({
                      output_format: targetImgFmt,
                      mode: "custom",
                      quality: 94,
                      strip_exif: controls.stripMetadata,
                      upscale_factor: effectiveScale,
                      upscale_mode: controls.upscaleMode,
                      sharpen_amount: controls.sharpenAmount,
                    })
                  );
                  const res = await runWorkerForFiles(
                    [i],
                    "/api/v1/image/process",
                    fd,
                    `${stem}_${effectiveScale}x.${targetImgFmt}`,
                    file.size
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: res.blob,
                    outputFilename: res.filename,
                    originalBytes: res.originalBytes,
                    outputBytes: res.outputBytes,
                    savedPercent: res.savedPercent,
                    targetReached: null,
                    engineUsed: res.engineUsed,
                  };
                },
                async () => {
                  const res = await processImageInBrowser(
                    file,
                    {
                      outputFormat: targetImgFmt as "png" | "jpg" | "webp" | "avif",
                      mode: "custom",
                      quality: 94,
                      upscaleFactor: effectiveScale,
                      upscaleMode: controls.upscaleMode,
                      sharpenAmount: controls.sharpenAmount,
                    },
                    (pct) => syncProgress([i], { percent: pct, stage: "processing" })
                  );
                  return {
                    id: `${Date.now()}_${i}`,
                    originalFile: file,
                    outputBlob: res.blob,
                    outputFilename: `${stem}_${effectiveScale}x.${targetImgFmt}`,
                    originalBytes: res.originalBytes,
                    outputBytes: res.outputBytes,
                    savedPercent: res.savedPercent,
                    targetReached: null,
                    engineUsed: res.engineUsed,
                  };
                }
              );
              outList.push(outItem);
            }
          }
          syncProgress([i], { percent: 100, stage: "done" });
        }
      }

      await commit(outList);
    } catch (err) {
      const msg = err instanceof KitError ? err.message : formatUserFriendlyError(err, locale);
      setErrorMsg(msg);
      const errIdx = Object.entries(progressSnapshot)
        .filter(([, st]) => st.stage !== "done")
        .map(([k]) => Number(k));
      const nextFileProg = { ...progressSnapshot };
      errIdx.forEach((idx) => {
        nextFileProg[idx] = { percent: 100, stage: "error" };
      });
      setFileProgress(nextFileProg);
      const doneCount = Object.values(nextFileProg).filter((s) => s.stage === "done").length;
      if (doneCount > 0) {
        setOverallProgress({
          percent: Math.round((doneCount / Math.max(1, files.length)) * 100),
          currentFileIndex: doneCount,
          totalFiles: files.length,
          activeLabel:
            locale === "id"
              ? `${doneCount} dari ${files.length} file selesai sebelum proses terhenti`
              : `${doneCount} of ${files.length} file(s) completed before stopping`,
          stage: "error",
        });
      } else {
        setOverallProgress(null);
      }
    } finally {
      setProcessing(false);
    }
  };

  const buildBatchZipPayload = async (): Promise<{ blob: Blob; filename: string }> => {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    results.forEach((r) => zip.file(r.outputFilename, r.outputBlob));
    const zipBlob = await zip.generateAsync({ type: "blob" });
    return { blob: zipBlob, filename: `formaknot_${tool.slug}_batch.zip` };
  };

  const handleSaveAll = async () => {
    if (results.length === 0) return;
    if (outputFolder || results.length === 1) {
      for (const r of results) await saveExportedBlob(r.outputBlob, r.outputFilename);
      return;
    }
    const zip = await buildBatchZipPayload();
    await saveExportedBlob(zip.blob, zip.filename);
  };

  useEffect(() => {
    const onSaved = (e: Event) => setLastSaved((e as CustomEvent<{ name: string }>).detail.name);
    window.addEventListener("formaknot:file-saved", onSaved);
    return () => window.removeEventListener("formaknot:file-saved", onSaved);
  }, []);

  // Workspace shortcuts: Ctrl+Enter run, Ctrl+O add files, Ctrl+Shift+S save all, [ and ] toggle panes.
  const shortcutRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    shortcutRef.current = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    const typing = !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === "Enter") {
      e.preventDefault();
      if (!((needsFiles && files.length === 0) || processing || blockedByPrivacy || workerMissingForServerTool)) void handleRun();
    } else if (mod && e.key.toLowerCase() === "o") {
      e.preventDefault();
      inputRef.current?.click();
    } else if (mod && e.shiftKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void handleSaveAll();
    } else if (!typing && !mod && e.key === "[") {
      setShowFilesPane((v) => !v);
    } else if (!typing && !mod && e.key === "]") {
      setShowInspector((v) => !v);
    }
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => shortcutRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handlePurgeWorker = async () => {
    try {
      const removed = await purgeServerTempFiles();
      setPurgeBanner(
        locale === "id"
          ? `${removed} workspace sementara di worker berhasil dibersihkan.`
          : `Purged ${removed} temporary worker workspace(s).`
      );
    } catch (err) {
      setErrorMsg(formatUserFriendlyError(err, locale, "privacy"));
    }
  };

  const hasCanvas = tool.slug === "watermark-pdf" || tool.slug === "reposition-pdf";
  const activeCenterTab = results.length > 0 || compareResult ? centerTab : "canvas";
  const totalIn = results.reduce((s, r) => s + (r.originalBytes || r.originalFile.size), 0);
  const totalOut = results.reduce((s, r) => s + r.outputBytes, 0);
  const runDisabled = (needsFiles && files.length === 0) || processing || blockedByPrivacy || workerMissingForServerTool;
  const paneLabel = (key: "files" | "canvas" | "inspector") =>
    key === "files" ? (locale === "id" ? "File" : "Files") : key === "canvas" ? (locale === "id" ? "Pratinjau" : "Preview") : (locale === "id" ? "Pengaturan" : "Settings");

  return (
    <div className="flex flex-col">
      {/* Tool header bar */}
      <div className="border-b border-line bg-surface px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
              style={{ background: `var(--tint-${toolIntent}-bg)`, color: `var(--tint-${toolIntent}-fg)` }}
            >
              <ToolIcon name={tool.iconName} className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-[19px] font-bold tracking-[-0.01em] text-fg">{tool.title[locale]}</h1>
                <Badge tone={tool.executionMode === "browser" ? "ok" : "accent"}>
                  {tool.executionMode === "server" ? (
                    <Server className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  )}
                  {tool.executionMode === "browser" ? t.badgeBrowser : tool.executionMode === "hybrid" ? t.badgeHybrid : t.badgeServer}
                </Badge>
              </div>
              <p className="mt-0.5 line-clamp-2 text-[13.5px] text-fg-muted">{tool.shortDesc[locale]}</p>
            </div>
          </div>

          <StepTrail step={results.length > 0 || compareResult ? 3 : files.length === 0 && needsFiles ? 1 : 2} locale={locale} />

          <div className="flex flex-wrap items-center gap-1.5">
            {tool.supportsCustomControls && (
              <Button
                size="sm"
                onClick={handleCopyShareLink}
                icon={copiedShareLink ? <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" /> : <Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {copiedShareLink
                  ? locale === "id"
                    ? "Tautan Disalin"
                    : "Config URL Copied"
                  : locale === "id"
                    ? "Salin Link Preset"
                    : "Share Config URL"}
              </Button>
            )}
            {tool.executionMode !== "browser" && workerAvailable && (
              <Button size="sm" variant="ghost" onClick={handlePurgeWorker} icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}>
                {t.purgeServerTemp}
              </Button>
            )}
          </div>
        </div>

        {purgeBanner && (
          <p className="mt-2.5 rounded-md border border-ok/30 bg-ok/10 px-3 py-1.5 text-xs text-ok">{purgeBanner}</p>
        )}

        {blockedByPrivacy && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2.5 text-[12.5px] text-fg"
          >
            <span>
              {locale === "id"
                ? "Mode Khusus Browser sedang aktif. Matikan sebentar sakelar Mode Khusus Browser di menu atas, atau pilih alat Lokal/Hybrid lain."
                : "Browser-Only Mode is active. Turn off Browser-Only Mode in the top bar or browse Browser/Hybrid tools."}
            </span>
            <Link href="/" className="font-semibold underline">
              {locale === "id" ? "Lihat alat lokal" : "Browse local tools"}
            </Link>
          </div>
        )}

        {workerMissingForServerTool && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2.5 text-[12.5px] text-fg"
          >
            <span>
              {locale === "id"
                ? `Alat khusus ini memerlukan sambungan ke Worker (PC / Docker / Desktop) karena memproses format Office atau enkripsi AES-256. Hubungkan Worker lewat Wi-Fi di halaman Privasi, atau gunakan ${ON_DEVICE_TOOL_COUNT} alat Lokal/Hybrid lain yang berjalan langsung di perangkat Anda.`
                : `This specialized tool requires a connected Worker (PC / Docker / Desktop) for Office documents or AES-256 encryption. Pair a Worker in Privacy settings, or use the ${ON_DEVICE_TOOL_COUNT} Browser/Hybrid tools that run directly on your device.`}
            </span>
            <Link href="/privacy" className={buttonClass("primary", "sm")}>
              {locale === "id" ? "Hubungkan Worker →" : "Connect Worker →"}
            </Link>
          </div>
        )}
      </div>

      {/* Mobile pane switcher */}
      <div className="flex border-b border-line bg-surface lg:hidden" role="tablist" aria-label={locale === "id" ? "Panel workspace" : "Workspace panes"}>
        {(["files", "canvas", "inspector"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mobilePane === key}
            onClick={() => setMobilePane(key)}
            className={`h-10 flex-1 cursor-pointer border-b-2 text-[12.5px] font-medium ${
              mobilePane === key ? "border-accent text-fg" : "border-transparent text-fg-muted"
            }`}
          >
            {paneLabel(key)}
            {key === "files" && files.length > 0 && <span className="ml-1 font-mono text-fg-subtle">{files.length}</span>}
          </button>
        ))}
      </div>

      {/* Three-pane workspace */}
      <div
        className={`grid min-h-[calc(100dvh-3rem)] grid-cols-1 lg:min-h-[640px] ${
          showFilesPane && showInspector
            ? "lg:grid-cols-[260px_minmax(0,1fr)_minmax(340px,380px)]"
            : showFilesPane
              ? "lg:grid-cols-[260px_minmax(0,1fr)]"
              : showInspector
                ? "lg:grid-cols-[minmax(0,1fr)_minmax(340px,380px)]"
                : "lg:grid-cols-1"
        }`}
      >
        {/* Files pane */}
        <aside
          aria-label={locale === "id" ? "File masukan" : "Input files"}
          className={`flex-col border-line bg-surface lg:border-r ${mobilePane === "files" ? "flex" : "hidden"} ${showFilesPane ? "lg:flex" : "lg:hidden"}`}
        >
          <input
            ref={inputRef}
            type="file"
            accept={tool.acceptAttr}
            multiple={tool.multiple}
            aria-label={t.browseFiles}
            className="sr-only"
            onChange={(e) => addIncoming(e.target.files)}
          />
          <div className="flex h-9 items-center justify-between border-b border-line px-3">
            <p className="text-[13px] font-semibold text-fg">
              {files.length} {locale === "id" ? "File di Antrean" : "Queued File(s)"}
            </p>
            {files.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFiles([]);
                  setResults([]);
                  setFileProgress({});
                  setOverallProgress(null);
                }}
                className="cursor-pointer text-[11.5px] text-fg-subtle hover:text-danger"
              >
                {t.clearFiles}
              </button>
            )}
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              addIncoming(e.dataTransfer.files);
            }}
            className="m-2.5 rounded-lg border border-dashed border-line-strong p-3 text-center transition-colors hover:border-accent"
          >
            <Button
              variant={files.length === 0 ? "primary" : "secondary"}
              size="sm"
              className="w-full"
              onClick={() => inputRef.current?.click()}
              icon={<FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {files.length > 0 && tool.multiple
                ? locale === "id"
                  ? "Tambah File Batch"
                  : "Add More Files"
                : t.browseFiles}
            </Button>
            <p className="mt-1.5 font-mono text-[10.5px] text-fg-subtle">{tool.acceptedExtensions.join(" ")}</p>
          </div>

          {files.length > 0 && (
            <ul className="scroll-thin flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
              {files.map((f, idx) => (
                <li
                  key={`${f.name}_${idx}`}
                  className="group rounded-md border border-line bg-surface-2 px-2.5 py-2"
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 font-mono text-[10.5px] text-fg-subtle">{String(idx + 1).padStart(2, "0")}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-fg" title={f.name}>
                        {f.name}
                      </p>
                      <p className="font-mono text-[10.5px] text-fg-subtle">{formatBytes(f.size)}</p>
                    </div>
                    <div className="flex shrink-0 items-center opacity-70 group-hover:opacity-100">
                      {tool.multiple && files.length > 1 && (
                        <>
                          <IconButton label="Move file up" onClick={() => moveFile(idx, -1)} className="h-6 min-w-6">
                            <ArrowUp className="h-3 w-3" />
                          </IconButton>
                          <IconButton label="Move file down" onClick={() => moveFile(idx, 1)} className="h-6 min-w-6">
                            <ArrowDown className="h-3 w-3" />
                          </IconButton>
                        </>
                      )}
                      <IconButton
                        label={`Remove ${f.name}`}
                        onClick={() => {
                          setFiles((prev) => prev.filter((_, i) => i !== idx));
                          setFileProgress({});
                          setOverallProgress(null);
                        }}
                        className="h-6 min-w-6 hover:text-danger"
                      >
                        <Trash2 className="h-3 w-3" />
                      </IconButton>
                    </div>
                  </div>
                  {fileProgress[idx] && (
                    <div className="mt-1.5">
                      <InlineFileProgress state={fileProgress[idx]} locale={locale} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Canvas / output pane */}
        <section
          aria-label={locale === "id" ? "Pratinjau & hasil" : "Preview & output"}
          className={`min-w-0 flex-col bg-canvas ${mobilePane === "canvas" ? "flex" : "hidden"} lg:flex`}
        >
          <div className="flex h-9 items-center gap-1 border-b border-line px-2">
            <IconButton
              label={locale === "id" ? "Panel file ( [ )" : "Toggle files panel ( [ )"}
              onClick={() => setShowFilesPane((v) => !v)}
              active={showFilesPane}
              className="hidden h-7 lg:inline-flex"
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </IconButton>
            <div className="flex items-center gap-0.5" role="tablist">
              {(hasCanvas || (results.length === 0 && !compareResult)) && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeCenterTab === "canvas"}
                  onClick={() => setCenterTab("canvas")}
                  className={`h-7 cursor-pointer rounded-md px-2.5 text-[12px] ${activeCenterTab === "canvas" ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg"}`}
                >
                  Canvas
                </button>
              )}
              {(results.length > 0 || compareResult) && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeCenterTab === "output"}
                  onClick={() => setCenterTab("output")}
                  className={`h-7 cursor-pointer rounded-md px-2.5 text-[12px] ${activeCenterTab === "output" ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg"}`}
                >
                  Output <span className="font-mono text-fg-subtle">{results.length}</span>
                </button>
              )}
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              {results.length > 1 && !outputFolder ? (
                <ExportActions
                  compact
                  filename={`formaknot_${tool.slug}_batch.zip`}
                  onPrepareExport={buildBatchZipPayload}
                  downloadLabel={t.downloadAllZip}
                  downloadIcon={<Archive className="h-3.5 w-3.5" aria-hidden="true" />}
                  primaryButtonClassName={buttonClass("secondary", "sm")}
                  shareButtonClassName={buttonClass("ghost", "sm")}
                />
              ) : results.length > 0 && (
                <Button
                  size="sm"
                  variant={outputFolder ? "primary" : "secondary"}
                  onClick={handleSaveAll}
                  icon={outputFolder ? <FolderDown className="h-3.5 w-3.5" aria-hidden="true" /> : <Archive className="h-3.5 w-3.5" aria-hidden="true" />}
                  title="Ctrl+Shift+S"
                >
                  {outputFolder
                    ? locale === "id"
                      ? `Simpan semua → ${outputFolder}`
                      : `Save all → ${outputFolder}`
                    : results.length > 1
                      ? t.downloadAllZip
                      : locale === "id"
                        ? "Simpan"
                        : "Save"}
                </Button>
              )}
              <IconButton
                label={locale === "id" ? "Panel pengaturan ( ] )" : "Toggle inspector ( ] )"}
                onClick={() => setShowInspector((v) => !v)}
                active={showInspector}
                className="hidden h-7 lg:inline-flex"
              >
                <PanelRight className="h-3.5 w-3.5" />
              </IconButton>
            </div>
          </div>

          <div className="scroll-thin flex-1 overflow-y-auto p-3 sm:p-4">
            {activeCenterTab === "canvas" ? (
              files.length === 0 && !needsFiles ? (
                <GeneratorReady locale={locale} processing={processing} onRun={() => void handleRun()} />
              ) : files.length === 0 ? (
                <button
                  type="button"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    addIncoming(e.dataTransfer.files);
                  }}
                  onClick={() => inputRef.current?.click()}
                  className="flex h-full min-h-[320px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line-strong text-center transition-colors hover:border-accent hover:bg-accent-soft/40"
                >
                  <FolderPlus className="h-7 w-7 text-fg-subtle" aria-hidden="true" />
                  <span className="text-[14px] font-medium text-fg">
                    {locale === "id" ? "Seret file ke sini atau klik untuk memilih" : "Drop files here or click to browse"}
                  </span>
                  <span className="font-mono text-[11px] text-fg-subtle">{tool.acceptedExtensions.join("  ")}</span>
                  <span className="flex items-center gap-1 text-[11px] text-fg-subtle">
                    <Kbd>Ctrl O</Kbd> {locale === "id" ? "pilih file" : "browse"} · <Kbd>Ctrl ↵</Kbd> {locale === "id" ? "jalankan" : "run"}
                  </span>
                </button>
              ) : hasCanvas ? (
                <div className="mx-auto max-w-3xl">
                  {tool.slug === "watermark-pdf" && (
              <WatermarkPlacementPreview
                text={controls.watermarkText}
                position={controls.watermarkPosition}
                customX={controls.watermarkCustomX}
                customY={controls.watermarkCustomY}
                angle={controls.watermarkAngle}
                opacity={controls.watermarkOpacity}
                fontSize={controls.watermarkFontSize}
                colorHex={controls.watermarkColorHex}
                onDragPosition={(x, y) => {
                  setCtrl("watermarkPosition", "custom");
                  setCtrl("watermarkCustomX", x);
                  setCtrl("watermarkCustomY", y);
                }}
              />
                  )}
                  {tool.slug === "reposition-pdf" && (
              <PdfRepositionPreview
                file={files[0] ?? null}
                offsetXPt={controls.repoOffsetXPt}
                offsetYPt={controls.repoOffsetYPt}
                scalePercent={controls.repoScalePercent}
                rotateDeg={controls.repoRotateDeg}
                targetPageSize={controls.repoTargetPageSize}
                orientation={controls.repoOrientation}
                align={controls.repoAlign}
                mirrorEvenPages={controls.repoMirrorEvenPages}
                locale={locale}
                onDragOffset={(nx, ny) => {
                  setCtrl("repoOffsetXPt", nx);
                  setCtrl("repoOffsetYPt", ny);
                }}
                onReset={() => {
                  setCtrl("repoOffsetXPt", 0);
                  setCtrl("repoOffsetYPt", 0);
                  setCtrl("repoScalePercent", 100);
                  setCtrl("repoRotateDeg", 0);
                  setCtrl("repoAlign", "center");
                  setCtrl("repoMirrorEvenPages", false);
                }}
              />
                  )}
                </div>
              ) : (
                <div className="space-y-5 py-2">
                  <InputPreview files={files} locale={locale} />
                  <p className="flex flex-wrap items-center justify-center gap-1.5 text-center text-[13px] text-fg-muted">
                    {processing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> {t.processingLabel}
                      </>
                    ) : (
                      <>
                        <Kbd>Ctrl ↵</Kbd> {locale === "id" ? "atau tombol di panel Pengaturan untuk memproses" : "or the button in Settings to run"}
                      </>
                    )}
                  </p>
                </div>
              )
            ) : (
              <div className="mx-auto max-w-5xl space-y-4">
                {compareResult && <PdfCompareResultPanel result={compareResult} locale={locale} />}
                {results.length > 0 && (
                  <h2 className="text-[13px] font-semibold text-fg">
                    {locale === "id" ? "Hasil Pemrosesan" : "Processed Outputs"} ({results.length})
                  </h2>
                )}
              {results.map((item) => (
                <BeforeAfterInspector
                  key={item.id}
                  item={item}
                  showCompareSlider={
                    supportsVisualCompareSlider(tool.slug) &&
                    !(files.length > 1 && results.length === 1)
                  }
                  allowBgTouchUp={tool.slug === "remove-background"}
                  strictBrowserOnly={strictBrowserOnly}
                  onResolveBaseCutout={
                    tool.slug === "remove-background"
                      ? async (sourceFile) =>
                          runHybrid(
                            async () => {
                              const fd = new FormData();
                              fd.append("file", sourceFile);
                              fd.append(
                                "options_json",
                                JSON.stringify({
                                  model: controls.bgRemoveModel,
                                  alpha_matting: controls.bgRemoveAlphaMatting,
                                  feather_px: controls.bgRemoveFeatherPx,
                                  bg_mode: "transparent",
                                  output_format: "png",
                                })
                              );
                              const r = await postWorkerForm(
                                "/api/v1/image/remove-bg",
                                fd,
                                "base_cutout.png",
                                sourceFile.size
                              );
                              return r.blob;
                            },
                            async () => {
                              const r = await removeBackgroundInBrowser(sourceFile, {
                                bgMode: "transparent",
                                bgColorHex: "#FFFFFF",
                                featherPx: controls.bgRemoveFeatherPx,
                                tolerance: controls.bgRemoveTolerance,
                                outputFormat: "png",
                              });
                              return r.blob;
                            }
                          )
                      : undefined
                  }
                  onUpdateResult={(itemId, nextBlob, engineTag, alphaSnapshot) => {
                    setResults((prev) =>
                      prev.map((entry) => {
                        if (entry.id !== itemId) return entry;
                        const origBytes = entry.originalBytes || entry.originalFile.size;
                        const outBytes = nextBlob.size;
                        const saved = Math.max(0, origBytes - outBytes);
                        const pct =
                          origBytes > 0 ? Number(((saved / origBytes) * 100).toFixed(2)) : 0;
                        return {
                          ...entry,
                          outputBlob: nextBlob,
                          outputBytes: outBytes,
                          savedPercent: pct,
                          engineUsed: engineTag,
                          maskAlphaSnapshot: alphaSnapshot,
                          bgEdited: true,
                        };
                      })
                    );
                  }}
                />
              ))}
              </div>
            )}
          </div>
        </section>

        {/* Inspector */}
        <aside
          aria-label={locale === "id" ? "Pengaturan tool" : "Tool settings"}
          className={`min-w-0 flex-col border-line bg-surface lg:border-l ${mobilePane === "inspector" ? "flex" : "hidden"} ${showInspector ? "lg:flex" : "lg:hidden"}`}
        >
          <div className="border-b border-line p-2.5">
            <div className="grid grid-cols-2 gap-0.5 rounded-md border border-line bg-surface-2 p-0.5">
              <button
                type="button"
                aria-pressed={controls.presetTab === "preset"}
                onClick={() => setCtrl("presetTab", "preset")}
                className={`inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[4px] text-[12px] font-medium transition-colors ${
                  controls.presetTab === "preset" ? "bg-surface-3 text-fg shadow-[0_0_0_1px_var(--line-strong)]" : "text-fg-muted hover:text-fg"
                }`}
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                {t.tabPresets}
              </button>
              <button
                type="button"
                aria-pressed={controls.presetTab === "custom"}
                onClick={() => setCtrl("presetTab", "custom")}
                className={`inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[4px] text-[12px] font-medium transition-colors ${
                  controls.presetTab === "custom" ? "bg-surface-3 text-fg shadow-[0_0_0_1px_var(--line-strong)]" : "text-fg-muted hover:text-fg"
                }`}
              >
                <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                {t.tabCustom}
              </button>
            </div>
          </div>

          <div className="inspector scroll-thin flex-1 space-y-4 overflow-y-auto p-3.5">
            {kit && (
              <KitInspector
                kit={kit}
                params={kitParams}
                onChange={(key, value) => setKitParams((prev) => ({ ...prev, [key]: value }))}
                advanced={controls.presetTab === "custom"}
                locale={locale}
              />
            )}
            {/* Compress PDF / Target Size / Compress Image / Image Converter */}
            {["compress-pdf", "target-size-pdf", "compress-image", "image-converter"].includes(tool.slug) && (
              <>
                {controls.presetTab === "preset" ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      {(["basic", "strong", "target_size"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setCtrl("compressionMode", m)}
                          className={`min-h-[44px] cursor-pointer rounded-lg border px-3 text-xs font-semibold ${
                            controls.compressionMode === m
                              ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                              : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          }`}
                        >
                          {m === "basic"
                            ? "Basic (Lossless)"
                            : m === "strong"
                              ? "Strong"
                              : "Target KB/MB"}
                        </button>
                      ))}
                    </div>

                    {controls.compressionMode === "target_size" && (
                      <div className="flex flex-wrap gap-2">
                        {[200, 500, 1024, 2048].map((kb) => (
                          <button
                            key={kb}
                            type="button"
                            onClick={() => setCtrl("targetSizeKb", kb)}
                            className={`min-h-[38px] cursor-pointer rounded-lg border px-3 font-mono text-xs font-semibold ${
                              controls.targetSizeKb === kb
                                ? "border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300"
                                : "border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {"<"} {kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`}
                          </button>
                        ))}
                      </div>
                    )}

                    {(tool.slug === "compress-image" || tool.slug === "image-converter") && (
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {locale === "id" ? "Format Output" : "Output Format"}
                        <select
                          value={controls.outputImageFormat}
                          onChange={(e) =>
                            setCtrl(
                              "outputImageFormat",
                              e.target.value as ControlValues["outputImageFormat"]
                            )
                          }
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value="webp">WebP (Smallest Web)</option>
                          <option value="jpg">JPG / JPEG</option>
                          <option value="png">PNG (Lossless)</option>
                          <option value="avif">AVIF (Next-Gen)</option>
                          <option value="tiff">TIFF (Worker)</option>
                          <option value="bmp">BMP (Worker)</option>
                          <option value="ico">ICO (Worker)</option>
                        </select>
                      </label>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Mode
                        <select
                          value={controls.compressionMode}
                          onChange={(e) =>
                            setCtrl("compressionMode", e.target.value as ControlValues["compressionMode"])
                          }
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value="custom">Custom Manual</option>
                          <option value="target_size">Force Target KB</option>
                          <option value="strong">Strong</option>
                          <option value="basic">Basic</option>
                        </select>
                      </label>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Target Cap (KB)
                        <input
                          type="number"
                          min={5}
                          value={controls.targetSizeKb}
                          onChange={(e) => setCtrl("targetSizeKb", Number(e.target.value) || 50)}
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                    </div>

                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Quality: <span className="font-mono">{controls.quality}%</span>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={controls.quality}
                        onChange={(e) => setCtrl("quality", Number(e.target.value))}
                        className="mt-1 w-full accent-blue-600"
                      />
                    </label>

                    {tool.slug.includes("pdf") ? (
                      <>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Image DPI: <span className="font-mono">{controls.dpi} DPI</span>
                          <input
                            type="range"
                            min={48}
                            max={300}
                            value={controls.dpi}
                            onChange={(e) => setCtrl("dpi", Number(e.target.value))}
                            className="mt-1 w-full accent-blue-600"
                          />
                        </label>
                        <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={controls.grayscale}
                              onChange={(e) => setCtrl("grayscale", e.target.checked)}
                            />
                            Grayscale
                          </label>
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={controls.stripMetadata}
                              onChange={(e) => setCtrl("stripMetadata", e.target.checked)}
                            />
                            Strip Metadata
                          </label>
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={controls.flatten}
                              onChange={(e) => setCtrl("flatten", e.target.checked)}
                            />
                            Flatten Forms
                          </label>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Width (px)
                            <input
                              type="number"
                              placeholder="Auto"
                              value={controls.resizeWidth}
                              onChange={(e) => setCtrl("resizeWidth", e.target.value)}
                              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                            />
                          </label>
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Height (px)
                            <input
                              type="number"
                              placeholder="Auto"
                              value={controls.resizeHeight}
                              onChange={(e) => setCtrl("resizeHeight", e.target.value)}
                              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                            />
                          </label>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Upscale Factor
                            <select
                              value={controls.upscaleFactor}
                              onChange={(e) =>
                                setCtrl(
                                  "upscaleFactor",
                                  Number(e.target.value) as ControlValues["upscaleFactor"]
                                )
                              }
                              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                            >
                              <option value={1}>Off (1x)</option>
                              <option value={1.5}>1.5x HD</option>
                              <option value={2}>2x Super-Res</option>
                              <option value={3}>3x Ultra</option>
                              <option value={4}>4x Max</option>
                            </select>
                          </label>
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Upscale Mode
                            <select
                              value={controls.upscaleMode}
                              onChange={(e) =>
                                setCtrl(
                                  "upscaleMode",
                                  e.target.value as ControlValues["upscaleMode"]
                                )
                              }
                              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                            >
                              <option value="lanczos_sharp">Lanczos Sharp</option>
                              <option value="detail_denoise">Denoise + Detail</option>
                              <option value="pixel_art">Pixel Art Crisp</option>
                            </select>
                          </label>
                        </div>
                        <div className="grid grid-cols-2 items-center gap-3">
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Rotate Angle ({controls.rotateDeg}°)
                            <input
                              type="number"
                              min={0}
                              max={359}
                              value={controls.rotateDeg}
                              onChange={(e) => setCtrl("rotateDeg", Number(e.target.value) % 360 || 0)}
                              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                            />
                          </label>
                          <label className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={controls.keepAspectRatio}
                              onChange={(e) => setCtrl("keepAspectRatio", e.target.checked)}
                            />
                            Keep Aspect Ratio
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Media (Video / Audio / GIF) */}
            {["compress-video", "video-converter", "video-to-gif", "compress-audio", "audio-converter", "extract-audio"].includes(
              tool.slug
            ) && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Format
                    <select
                      value={controls.mediaFormat}
                      onChange={(e) =>
                        setCtrl("mediaFormat", e.target.value as ControlValues["mediaFormat"])
                      }
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="mp4">MP4 (H.264)</option>
                      <option value="webm">WebM (VP9)</option>
                      <option value="mov">MOV</option>
                      <option value="mkv">MKV</option>
                      <option value="gif">Animated GIF</option>
                      <option value="mp3">MP3 Audio</option>
                      <option value="m4a">M4A / AAC</option>
                      <option value="wav">WAV</option>
                      <option value="ogg">OGG</option>
                      <option value="flac">FLAC</option>
                      <option value="opus">Opus</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Mode
                    <select
                      value={controls.mediaMode}
                      onChange={(e) =>
                        setCtrl("mediaMode", e.target.value as ControlValues["mediaMode"])
                      }
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="balanced">Balanced</option>
                      <option value="small">Small (720p)</option>
                      <option value="whatsapp">WhatsApp (480p)</option>
                      <option value="target_size">Target Size (KB)</option>
                      <option value="custom">Custom Manual</option>
                    </select>
                  </label>
                </div>

                {(controls.mediaMode === "target_size" || controls.presetTab === "custom") && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Target (KB)
                      <input
                        type="number"
                        min={20}
                        value={controls.targetSizeKb}
                        onChange={(e) => setCtrl("targetSizeKb", Number(e.target.value) || 500)}
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      CRF (15–45)
                      <input
                        type="number"
                        min={15}
                        max={45}
                        value={controls.crf}
                        onChange={(e) => setCtrl("crf", Number(e.target.value) || 24)}
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                  </div>
                )}

                {controls.presetTab === "custom" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Resolution
                        <select
                          value={controls.resolution}
                          onChange={(e) =>
                            setCtrl("resolution", e.target.value as ControlValues["resolution"])
                          }
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value="original">Original</option>
                          <option value="2160p">2160p (4K UHD Upscale)</option>
                          <option value="1440p">1440p (2K QHD Upscale)</option>
                          <option value="1080p">1080p Full HD</option>
                          <option value="720p">720p</option>
                          <option value="480p">480p</option>
                          <option value="360p">360p</option>
                        </select>
                      </label>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Trim Start (s)
                        <input
                          type="number"
                          step="0.5"
                          placeholder="0"
                          value={controls.trimStartSec}
                          onChange={(e) => setCtrl("trimStartSec", e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Trim End (s)
                        <input
                          type="number"
                          step="0.5"
                          placeholder="Full"
                          value={controls.trimEndSec}
                          onChange={(e) => setCtrl("trimEndSec", e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Video / GIF Upscale
                        <select
                          value={controls.upscaleFactor}
                          onChange={(e) =>
                            setCtrl(
                              "upscaleFactor",
                              Number(e.target.value) as ControlValues["upscaleFactor"]
                            )
                          }
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value={1}>Off (1x)</option>
                          <option value={1.5}>1.5x Lanczos</option>
                          <option value={2}>2x Super-Res</option>
                          <option value={3}>3x Max</option>
                        </select>
                      </label>
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Audio Sample Rate
                        <select
                          value={controls.audioSampleRate}
                          onChange={(e) =>
                            setCtrl(
                              "audioSampleRate",
                              Number(e.target.value) as ControlValues["audioSampleRate"]
                            )
                          }
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          <option value={0}>Original Rate</option>
                          <option value={44100}>44.1 kHz CD</option>
                          <option value={48000}>48 kHz Studio</option>
                          <option value={96000}>96 kHz Hi-Res</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={controls.muteAudio}
                          onChange={(e) => setCtrl("muteAudio", e.target.checked)}
                        />
                        Mute Audio
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={controls.upscaleSharpen}
                          onChange={(e) => setCtrl("upscaleSharpen", e.target.checked)}
                        />
                        Video Unsharp Boost
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={controls.audioEnhance}
                          onChange={(e) => setCtrl("audioEnhance", e.target.checked)}
                        />
                        Audio Clarity + Loudness
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Document, eBook & Data Converters */}
            {["images-to-pdf", "word-to-pdf", "excel-to-pdf", "ppt-to-pdf", "markdown-to-pdf", "data-to-pdf", "ebook-converter", "pdf-to-word", "pdf-to-excel", "pdf-to-ppt", "pdf-to-text", "pdf-to-images"].includes(
              tool.slug
            ) && (
              <div className="space-y-3">
                {tool.slug !== "images-to-pdf" && tool.slug !== "pdf-to-images" && (
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Target Format
                    <select
                      value={controls.docTargetFormat}
                      onChange={(e) =>
                        setCtrl("docTargetFormat", e.target.value as ControlValues["docTargetFormat"])
                      }
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="pdf">PDF</option>
                      <option value="epub">eBook (.epub)</option>
                      <option value="docx">DOCX (Word)</option>
                      <option value="xlsx">XLSX (Excel)</option>
                      <option value="pptx">PPTX (PowerPoint)</option>
                      <option value="csv">CSV</option>
                      <option value="json">JSON</option>
                      <option value="md">Markdown (.md)</option>
                      <option value="html">HTML</option>
                      <option value="txt">Plain Text (.txt)</option>
                    </select>
                  </label>
                )}

                {controls.presetTab === "custom" && (
                  <div className="grid grid-cols-3 gap-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Paper
                      <select
                        value={controls.pageSize}
                        onChange={(e) =>
                          setCtrl("pageSize", e.target.value as ControlValues["pageSize"])
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="A4">A4</option>
                        <option value="Letter">Letter</option>
                        <option value="Legal">Legal</option>
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Orientation
                      <select
                        value={controls.orientation}
                        onChange={(e) =>
                          setCtrl("orientation", e.target.value as ControlValues["orientation"])
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="portrait">Portrait</option>
                        <option value="landscape">Landscape</option>
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Margin (mm)
                      <input
                        type="number"
                        min={0}
                        max={40}
                        value={controls.marginMm}
                        onChange={(e) => setCtrl("marginMm", Number(e.target.value) || 0)}
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                  </div>
                )}
                {(controls.presetTab === "custom" || tool.slug === "pdf-to-images") && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Render DPI ({controls.dpi})
                      <input
                        type="range"
                        min={72}
                        max={600}
                        step={12}
                        value={controls.dpi}
                        onChange={(e) => setCtrl("dpi", Number(e.target.value))}
                        className="mt-2 w-full accent-blue-600"
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Resolution Upscale
                      <select
                        value={controls.upscaleFactor}
                        onChange={(e) =>
                          setCtrl(
                            "upscaleFactor",
                            Number(e.target.value) as ControlValues["upscaleFactor"]
                          )
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value={1}>Off (1x)</option>
                        <option value={1.5}>1.5x HD</option>
                        <option value={2}>2x Super-Res</option>
                        <option value={3}>3x Print</option>
                        <option value={4}>4x Max</option>
                      </select>
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* Split / Watermark / Protect / Unlock / OCR */}
            {tool.slug === "split-pdf" && (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Page Range (e.g. 1-3, 5)
                  <input
                    type="text"
                    value={controls.pageRange}
                    onChange={(e) => setCtrl("pageRange", e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Or Split Every N Pages
                  <input
                    type="number"
                    min={1}
                    value={controls.splitEveryN}
                    onChange={(e) => setCtrl("splitEveryN", Number(e.target.value) || 1)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
            )}

            {tool.slug === "watermark-pdf" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Watermark Text
                    <input
                      type="text"
                      value={controls.watermarkText}
                      onChange={(e) => setCtrl("watermarkText", e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Color
                    <input
                      type="color"
                      value={controls.watermarkColorHex}
                      onChange={(e) => setCtrl("watermarkColorHex", e.target.value)}
                      className="mt-1 block h-11 w-12 cursor-pointer rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>


                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Position
                    <select
                      aria-label="Position"
                      value={controls.watermarkPosition}
                      onChange={(e) =>
                        setCtrl(
                          "watermarkPosition",
                          e.target.value as ControlValues["watermarkPosition"]
                        )
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="center">Center</option>
                      <option value="custom">Custom (Dragged Canvas Pos)</option>
                      <option value="tiled">Tiled Grid</option>
                      <option value="top-right">Top Right</option>
                      <option value="bottom-right">Bottom Right</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Angle: <span className="font-mono">{controls.watermarkAngle}°</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      value={controls.watermarkAngle}
                      onChange={(e) => setCtrl("watermarkAngle", Number(e.target.value))}
                      className="mt-2.5 w-full accent-blue-600"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Size (pt)
                    <input
                      type="number"
                      min={8}
                      max={160}
                      value={controls.watermarkFontSize}
                      onChange={(e) => setCtrl("watermarkFontSize", Number(e.target.value) || 42)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Opacity ({Math.round(controls.watermarkOpacity * 100)}%)
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={controls.watermarkOpacity}
                      onChange={(e) => setCtrl("watermarkOpacity", Number(e.target.value))}
                      className="mt-3 w-full accent-blue-600"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Pages
                    <input
                      type="text"
                      value={controls.pageRange}
                      onChange={(e) => setCtrl("pageRange", e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
              </div>
            )}

            {(tool.slug === "protect-pdf" || tool.slug === "unlock-pdf") && (
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  PDF Password
                  <input
                    type="password"
                    value={controls.pdfPassword}
                    onChange={(e) => setCtrl("pdfPassword", e.target.value)}
                    placeholder="Enter strong password"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                {tool.slug === "protect-pdf" && controls.presetTab === "custom" && (
                  <div className="flex gap-4 text-xs text-slate-700 dark:text-slate-300">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={controls.allowPrint}
                        onChange={(e) => setCtrl("allowPrint", e.target.checked)}
                      />
                      Allow Print
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={controls.allowCopy}
                        onChange={(e) => setCtrl("allowCopy", e.target.checked)}
                      />
                      Allow Copy Text
                    </label>
                  </div>
                )}
              </div>
            )}

            {tool.slug === "ocr-extract" && (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Language
                  <select
                    value={controls.ocrLanguage}
                    onChange={(e) =>
                      setCtrl("ocrLanguage", e.target.value as ControlValues["ocrLanguage"])
                    }
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="eng">English (eng)</option>
                    <option value="ind">Indonesian (ind)</option>
                    <option value="eng+ind">EN + ID</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Output Format
                  <select
                    value={controls.ocrOutputFormat}
                    onChange={(e) =>
                      setCtrl("ocrOutputFormat", e.target.value as ControlValues["ocrOutputFormat"])
                    }
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="txt">Plain Text (.txt)</option>
                    <option value="md">Markdown (.md)</option>
                    <option value="docx">Word (.docx)</option>
                    <option value="searchable_pdf">Searchable PDF</option>
                  </select>
                </label>
              </div>
            )}

            {tool.slug === "archive-optimizer" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Image Quality ({controls.archiveImageQuality}%)
                    <input
                      type="range"
                      min={30}
                      max={95}
                      value={controls.archiveImageQuality}
                      onChange={(e) => setCtrl("archiveImageQuality", Number(e.target.value))}
                      className="mt-2 w-full accent-blue-600"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Convert Nested Images
                    <select
                      value={controls.archiveConvertImages}
                      onChange={(e) =>
                        setCtrl(
                          "archiveConvertImages",
                          e.target.value as ControlValues["archiveConvertImages"]
                        )
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="keep">Keep Original Format</option>
                      <option value="webp">Convert to WebP</option>
                      <option value="jpg">Convert to JPG</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nested PDF Action
                    <select
                      value={controls.archivePdfMode}
                      onChange={(e) =>
                        setCtrl("archivePdfMode", e.target.value as ControlValues["archivePdfMode"])
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="strong">Compress Strong</option>
                      <option value="basic">Compress Basic</option>
                      <option value="upscale">Upscale Blurry PDFs (2x HD)</option>
                      <option value="none">Skip PDFs</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Upscale Nested Images
                    <select
                      value={controls.upscaleFactor}
                      onChange={(e) =>
                        setCtrl(
                          "upscaleFactor",
                          Number(e.target.value) as ControlValues["upscaleFactor"]
                        )
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value={1}>Off (1x)</option>
                      <option value={1.5}>1.5x HD</option>
                      <option value={2}>2x Super-Res</option>
                      <option value={3}>3x Max</option>
                    </select>
                  </label>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={controls.stripMetadata}
                    onChange={(e) => setCtrl("stripMetadata", e.target.checked)}
                  />
                  Strip Inner Metadata
                </label>
              </div>
            )}

            {tool.slug === "favicon-generator" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    App Name
                    <input
                      type="text"
                      value={controls.faviconAppName}
                      onChange={(e) => setCtrl("faviconAppName", e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Short Name
                    <input
                      type="text"
                      value={controls.faviconShortName}
                      onChange={(e) => setCtrl("faviconShortName", e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Theme Color
                    <input
                      type="color"
                      value={controls.faviconThemeColor}
                      onChange={(e) => setCtrl("faviconThemeColor", e.target.value)}
                      className="mt-1 h-10 w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Background Color
                    <input
                      type="color"
                      value={controls.faviconBgColor}
                      onChange={(e) => setCtrl("faviconBgColor", e.target.value)}
                      className="mt-1 h-10 w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Small-Icon Upscale Algorithm
                  <select
                    value={controls.upscaleMode}
                    onChange={(e) =>
                      setCtrl("upscaleMode", e.target.value as ControlValues["upscaleMode"])
                    }
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="lanczos_sharp">Lanczos Sharp (Vector/Photo Logo)</option>
                    <option value="pixel_art">Pixel Art Nearest (8-bit/Crisp Sprite)</option>
                  </select>
                </label>
              </div>
            )}

            {(tool.slug === "universal-upscaler" || tool.slug === "upscale-pdf") && (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-2">
                  {([1.5, 2, 3, 4] as const).map((factor) => (
                    <button
                      key={factor}
                      type="button"
                      onClick={() => setCtrl("upscaleFactor", factor)}
                      className={`min-h-[42px] cursor-pointer rounded-lg border font-mono text-xs font-bold ${
                        controls.upscaleFactor === factor
                          ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      }`}
                    >
                      {factor}x
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Upscale Engine
                    <select
                      value={controls.upscaleMode}
                      onChange={(e) =>
                        setCtrl("upscaleMode", e.target.value as ControlValues["upscaleMode"])
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="lanczos_sharp">Lanczos Sharp</option>
                      <option value="detail_denoise">Denoise + Detail</option>
                      <option value="pixel_art">Pixel Art Crisp</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    PDF Scan Target ({controls.dpi} DPI)
                    <input
                      type="range"
                      min={150}
                      max={600}
                      step={25}
                      value={controls.dpi}
                      onChange={(e) => setCtrl("dpi", Number(e.target.value))}
                      className="mt-3 w-full accent-blue-600"
                    />
                  </label>
                </div>

                {tool.slug === "universal-upscaler" && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Video Target (Optional)
                      <select
                        value={controls.resolution}
                        onChange={(e) =>
                          setCtrl("resolution", e.target.value as ControlValues["resolution"])
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="original">Multiply By Factor ({controls.upscaleFactor}x)</option>
                        <option value="1440p">Force 2K (1440p)</option>
                        <option value="2160p">Force 4K UHD (2160p)</option>
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Audio Hi-Res Rate
                      <select
                        value={controls.audioSampleRate}
                        onChange={(e) =>
                          setCtrl(
                            "audioSampleRate",
                            Number(e.target.value) as ControlValues["audioSampleRate"]
                          )
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value={48000}>48 kHz Studio</option>
                        <option value={96000}>96 kHz Hi-Res</option>
                        <option value={44100}>44.1 kHz CD</option>
                      </select>
                    </label>
                  </div>
                )}

                <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={controls.upscaleContrast}
                      onChange={(e) => setCtrl("upscaleContrast", e.target.checked)}
                    />
                    CLAHE Scan Contrast Boost
                  </label>
                  {tool.slug === "universal-upscaler" && (
                    <>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={controls.upscaleSharpen}
                          onChange={(e) => setCtrl("upscaleSharpen", e.target.checked)}
                        />
                        Video Unsharp Detail
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={controls.audioEnhance}
                          onChange={(e) => setCtrl("audioEnhance", e.target.checked)}
                        />
                        Audio Clarity + Loudness
                      </label>
                    </>
                  )}
                </div>
              </div>
            )}

            {tool.slug === "page-numbers-pdf" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Position
                    <select
                      value={controls.pageNumPosition}
                      onChange={(e) =>
                        setCtrl(
                          "pageNumPosition",
                          e.target.value as ControlValues["pageNumPosition"]
                        )
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="bottom-center">Bottom Center</option>
                      <option value="bottom-right">Bottom Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="top-right">Top Right</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Format Template
                    <input
                      type="text"
                      value={controls.pageNumTemplate}
                      onChange={(e) => setCtrl("pageNumTemplate", e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Start #
                    <input
                      type="number"
                      min={1}
                      value={controls.pageNumStart}
                      onChange={(e) => setCtrl("pageNumStart", Number(e.target.value) || 1)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Font (pt)
                    <input
                      type="number"
                      min={7}
                      max={36}
                      value={controls.pageNumFontSize}
                      onChange={(e) => setCtrl("pageNumFontSize", Number(e.target.value) || 11)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Color
                    <input
                      type="color"
                      value={controls.pageNumColorHex}
                      onChange={(e) => setCtrl("pageNumColorHex", e.target.value)}
                      className="mt-1 h-10 w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
              </div>
            )}

            {tool.slug === "pdf-layout" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Pages Per Sheet (N-Up)
                    <select
                      value={controls.layoutNup}
                      onChange={(e) =>
                        setCtrl("layoutNup", Number(e.target.value) as 1 | 2 | 4)
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value={1}>1-Up (Crop Only)</option>
                      <option value={2}>2-Up Booklet / Handout</option>
                      <option value={4}>4-Up Grid</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Sheet Paper
                    <select
                      value={controls.pageSize === "Legal" ? "Letter" : controls.pageSize}
                      onChange={(e) =>
                        setCtrl("pageSize", e.target.value as "A4" | "Letter")
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="A4">A4</option>
                      <option value="Letter">Letter</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(
                    [
                      ["cropLeftPt", "Crop L (pt)"],
                      ["cropRightPt", "Crop R (pt)"],
                      ["cropTopPt", "Crop T (pt)"],
                      ["cropBottomPt", "Crop B (pt)"],
                    ] as const
                  ).map(([fieldKey, labelText]) => (
                    <label key={fieldKey} className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      {labelText}
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={controls[fieldKey]}
                        onChange={(e) => setCtrl(fieldKey, Number(e.target.value) || 0)}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {tool.slug === "reposition-pdf" && (
              <div className="space-y-3">

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {locale === "id" ? `Geser X (${controls.repoOffsetXPt} pt)` : `Offset X (${controls.repoOffsetXPt} pt)`}
                    <input
                      type="range"
                      aria-label="Offset X points"
                      min={-250}
                      max={250}
                      value={controls.repoOffsetXPt}
                      onChange={(e) => setCtrl("repoOffsetXPt", Number(e.target.value))}
                      className="mt-1.5 w-full accent-blue-600"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {locale === "id" ? `Geser Y (${controls.repoOffsetYPt} pt)` : `Offset Y (${controls.repoOffsetYPt} pt)`}
                    <input
                      type="range"
                      aria-label="Offset Y points"
                      min={-250}
                      max={250}
                      value={controls.repoOffsetYPt}
                      onChange={(e) => setCtrl("repoOffsetYPt", Number(e.target.value))}
                      className="mt-1.5 w-full accent-blue-600"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {locale === "id" ? `Skala Konten (${controls.repoScalePercent}%)` : `Content Scale (${controls.repoScalePercent}%)`}
                    <input
                      type="range"
                      aria-label="Content scale percentage"
                      min={35}
                      max={160}
                      value={controls.repoScalePercent}
                      onChange={(e) => setCtrl("repoScalePercent", Number(e.target.value))}
                      className="mt-1.5 w-full accent-blue-600"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {locale === "id" ? "Putar Halaman" : "Rotate Content"}
                    <select
                      aria-label="Rotate content degrees"
                      value={controls.repoRotateDeg}
                      onChange={(e) =>
                        setCtrl("repoRotateDeg", Number(e.target.value) as 0 | 90 | 180 | 270)
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value={0}>0°</option>
                      <option value={90}>+90° (Clockwise)</option>
                      <option value={180}>180°</option>
                      <option value={270}>270° (Counter-CW)</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {locale === "id" ? "Posisi Awal" : "Alignment"}
                    <select
                      aria-label="Page Alignment"
                      value={controls.repoAlign}
                      onChange={(e) =>
                        setCtrl(
                          "repoAlign",
                          e.target.value as ControlValues["repoAlign"]
                        )
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="center">Center</option>
                      <option value="top-left">Top-Left</option>
                      <option value="top-right">Top-Right</option>
                      <option value="bottom-left">Bottom-Left</option>
                      <option value="bottom-right">Bottom-Right</option>
                      <option value="custom">Custom</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {locale === "id" ? "Ukuran Kertas" : "Target Paper"}
                    <select
                      aria-label="Target paper size"
                      value={controls.repoTargetPageSize}
                      onChange={(e) =>
                        setCtrl(
                          "repoTargetPageSize",
                          e.target.value as ControlValues["repoTargetPageSize"]
                        )
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="original">Original Size</option>
                      <option value="A4">A4</option>
                      <option value="Letter">Letter</option>
                      <option value="Legal">Legal</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {locale === "id" ? "Orientasi" : "Orientation"}
                    <select
                      aria-label="Target page orientation"
                      value={controls.repoOrientation}
                      onChange={(e) =>
                        setCtrl(
                          "repoOrientation",
                          e.target.value as ControlValues["repoOrientation"]
                        )
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="auto">Auto</option>
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={controls.repoMirrorEvenPages}
                      onChange={(e) => setCtrl("repoMirrorEvenPages", e.target.checked)}
                    />
                    {locale === "id"
                      ? "Mirror Halaman Genap (Gutter Jilid Bolak-Balik)"
                      : "Mirror Even Pages (Duplex Binding Gutter)"}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCtrl("repoOffsetXPt", 36);
                      setCtrl("repoScalePercent", 94);
                      setCtrl("repoMirrorEvenPages", true);
                    }}
                    className="cursor-pointer rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                  >
                    {locale === "id" ? "Preset Margin Jilid (+36pt)" : "Binding Margin (+36pt)"}
                  </button>
                </div>

                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {locale === "id" ? "Rentang Halaman (all / 1-3, 5)" : "Page Range (all / 1-3, 5)"}
                  <input
                    type="text"
                    value={controls.pageRange}
                    onChange={(e) => setCtrl("pageRange", e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
            )}

            {tool.slug === "compare-pdf" && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {locale === "id"
                    ? "PDF B (Opsional jika belum mengunggah 2 PDF di antrean)"
                    : "Comparison Target PDF B (or queue 2 PDFs on the left)"}
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(e) => setCompareFileB(e.target.files?.[0] ?? null)}
                    className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-blue-700 dark:text-slate-300"
                  />
                </label>
                {compareFileB && (
                  <p className="mt-1.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                    PDF B: {compareFileB.name} ({formatBytes(compareFileB.size)})
                  </p>
                )}
              </div>
            )}

            {tool.slug === "remove-background" && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ["transparent", locale === "id" ? "Transparan" : "Transparent"],
                      ["solid", locale === "id" ? "Warna Solid" : "Solid Color"],
                      ["blur", locale === "id" ? "Blur Bokeh" : "Portrait Blur"],
                    ] as const
                  ).map(([modeKey, modeLabel]) => (
                    <button
                      key={modeKey}
                      type="button"
                      onClick={() => setCtrl("bgRemoveMode", modeKey)}
                      className={`min-h-[40px] cursor-pointer rounded-lg border px-2 text-xs font-semibold ${
                        controls.bgRemoveMode === modeKey
                          ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      }`}
                    >
                      {modeLabel}
                    </button>
                  ))}
                </div>

                {controls.bgRemoveMode === "solid" && (
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {locale === "id" ? "Warna Latar Pengganti" : "Backdrop Fill Color"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {["#FFFFFF", "#DC2626", "#2563EB", "#0F172A"].map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Pick ${hex}`}
                            onClick={() => setCtrl("bgRemoveColorHex", hex)}
                            style={{ backgroundColor: hex }}
                            className={`h-6 w-6 cursor-pointer rounded border ${
                              controls.bgRemoveColorHex.toUpperCase() === hex
                                ? "ring-2 ring-blue-500 ring-offset-1 border-white"
                                : "border-slate-300"
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label="Custom background hex color"
                          value={controls.bgRemoveColorHex}
                          onChange={(e) => setCtrl("bgRemoveColorHex", e.target.value)}
                          className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {controls.bgRemoveMode === "blur" && (
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Blur Intensity ({controls.bgRemoveBlurRadius}px)
                    <input
                      type="range"
                      min={4}
                      max={60}
                      value={controls.bgRemoveBlurRadius}
                      onChange={(e) => setCtrl("bgRemoveBlurRadius", Number(e.target.value))}
                      className="mt-2 w-full accent-blue-600"
                    />
                  </label>
                )}

                <div className="grid grid-cols-2 gap-3">
                  {preferLocalEngine ? (
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Edge Tolerance ({controls.bgRemoveTolerance})
                      <input
                        type="range"
                        min={12}
                        max={100}
                        value={controls.bgRemoveTolerance}
                        onChange={(e) => setCtrl("bgRemoveTolerance", Number(e.target.value))}
                        className="mt-2 w-full accent-blue-600"
                      />
                    </label>
                  ) : (
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Segmentation Model
                      <select
                        aria-label="Segmentation Model"
                        value={controls.bgRemoveModel}
                        onChange={(e) =>
                          setCtrl(
                            "bgRemoveModel",
                            e.target.value as ControlValues["bgRemoveModel"]
                          )
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="auto">Auto (Fast Neural)</option>
                        <option value="isnet-anime">Anime / Illustration</option>
                        <option value="u2net">Photo & Portrait (u2net)</option>
                        <option value="isnet-general-use">General High-Detail</option>
                        <option value="u2netp">Ultra-Fast (u2netp)</option>
                        <option value="grabcut_fast">OpenCV GrabCut (Offline)</option>
                      </select>
                    </label>
                  )}

                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Output Format
                    <select
                      aria-label="Background Output Format"
                      value={
                        controls.outputImageFormat === "jpg" ||
                        controls.outputImageFormat === "webp"
                          ? controls.outputImageFormat
                          : "png"
                      }
                      onChange={(e) =>
                        setCtrl(
                          "outputImageFormat",
                          e.target.value as ControlValues["outputImageFormat"]
                        )
                      }
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="png">PNG (Alpha)</option>
                      <option value="webp">WebP (Alpha)</option>
                      <option value="jpg">JPG (Filled)</option>
                    </select>
                  </label>
                </div>

                {controls.presetTab === "custom" && (
                  <div className="grid grid-cols-2 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Edge Feather ({controls.bgRemoveFeatherPx}px)
                      <input
                        type="range"
                        min={0}
                        max={10}
                        value={controls.bgRemoveFeatherPx}
                        onChange={(e) => setCtrl("bgRemoveFeatherPx", Number(e.target.value))}
                        className="mt-2 w-full accent-blue-600"
                      />
                    </label>
                    {!preferLocalEngine && (
                      <label className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={controls.bgRemoveAlphaMatting}
                          onChange={(e) => setCtrl("bgRemoveAlphaMatting", e.target.checked)}
                        />
                        Alpha Matting Polish
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}

            {tool.slug === "pdf-form-filler" && (
              <PdfFormFieldsEditor
                fields={formFields}
                values={formValues}
                flatten={flattenForm}
                inspecting={inspectingForm}
                locale={locale}
                onInspect={handleInspectPdfForms}
                onChangeValue={(name, val) =>
                  setFormValues((prev) => ({ ...prev, [name]: val }))
                }
                onToggleFlatten={setFlattenForm}
              />
            )}

            {controls.presetTab === "custom" && tool.supportsCustomControls && (
              <CustomPresetManager
                toolSlug={tool.slug}
                currentSettings={controls}
                onLoadPreset={(loaded) =>
                  setControls((prev) => ({
                    ...prev,
                    ...(loaded as Partial<ControlValues>),
                    presetTab: "custom",
                  }))
                }
              />
            )}

            {overallProgress && (!mediaProgress || files.length > 1) && (
              <OperationProgressBanner progress={overallProgress} locale={locale} />
            )}

            {mediaProgress && (
              <MediaSseProgressCard
                progress={mediaProgress}
                locale={locale}
                onCancel={handleCancelMediaJob}
              />
            )}

            {errorMsg && (
              <div
                role="alert"
                aria-live="polite"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

          </div>

          <div className="sticky bottom-0 border-t border-line bg-surface p-2.5">
            <button
              type="button"
              disabled={runDisabled}
              onClick={handleRun}
              title="Ctrl+Enter"
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-semibold text-accent-fg transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45"
            >
              {processing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t.processingLabel}
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {t.processButton}
                  <Kbd className="ml-1 border-white/25 bg-white/10 text-white/80">Ctrl ↵</Kbd>
                </>
              )}
            </button>
          </div>
        </aside>
      </div>

      {/* Status bar */}
      <div className="flex h-7 items-center gap-4 overflow-x-auto whitespace-nowrap border-t border-line bg-surface px-3 font-mono text-[10.5px] text-fg-subtle">
        <span className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${processing ? "animate-pulse bg-warn" : errorMsg ? "bg-danger" : "bg-ok"}`} aria-hidden="true" />
          {processing ? (locale === "id" ? "memproses" : "processing") : errorMsg ? "error" : locale === "id" ? "siap" : "ready"}
        </span>
        <span>{preferLocalEngine ? "engine: browser" : `engine: ${tool.executionMode}`}</span>
        {lastRunMs !== null && <span>{(lastRunMs / 1000).toFixed(2)}s</span>}
        <span>
          {files.length} in{results.length > 0 && ` → ${results.length} out`}
        </span>
        {results.length > 0 && (
          <span>
            {formatBytes(totalIn)} → {formatBytes(totalOut)}
          </span>
        )}
        <span className="ml-auto">{outputFolder ? `→ ${outputFolder}` : locale === "id" ? "→ unduhan browser" : "→ browser downloads"}</span>
        {lastSaved && <span className="text-ok">✓ {lastSaved}</span>}
      </div>
    </div>
  );
}
