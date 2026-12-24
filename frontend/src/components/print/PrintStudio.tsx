"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Combine,
  Copy,
  Crop,
  FileCheck2,
  FoldVertical,
  FolderPlus,
  Frame,
  Grid3x3,
  LayoutGrid,
  Layers,
  Loader2,
  Printer,
  Share2,
  Trash2,
} from "lucide-react";
import { useAppPrefs } from "@/lib/i18n/I18nProvider";
import { Badge, Button, IconButton, Kbd } from "@/components/ui/Button";
import { InspectorSection, NumberField, Segmented, Select, Toggle } from "@/components/ui/Field";
import { CustomPresetManager } from "@/components/workspace/CustomPresetManager";
import { useOutputFolder } from "@/components/layout/OutputFolderChip";
import { SheetPreview, type PreviewToggles } from "./SheetPreview";
import { DEFAULT_SPEC, planJob, type FoldPreset, type PrintSpec } from "@/lib/print/plan";
import { pageFrames, prepareSources, renderPlan, toWorkerPlan, type PreparedSources } from "@/lib/print/render";
import { postWorkerForm } from "@/lib/api/client";
import { DEFAULT_COMBINE, PRINT_TEMPLATES, applyTemplate, preflight, specForTask, type CombineOptions, type PageFrame, type PrintTask } from "@/lib/print/extras";
import { PAPER_SIZES, fmt, fromPt } from "@/lib/print/units";
import { renderPdfPageFromDoc } from "@/lib/tools/previewMedia";
import { formatBytes } from "@/lib/tools/autoDetect";
import { saveExportedBlob } from "@/lib/platform/runtime";
import { addHistoryEntry } from "@/lib/storage/historyDb";
import { buildShareableConfigUrl, decodeShareConfig } from "@/lib/tools/shareConfig";
import { formatUserFriendlyError } from "@/lib/errors/humanizeError";

const TASKS: { id: PrintTask; icon: typeof Printer; en: string; idn: string; hint: { en: string; id: string } }[] = [
  { id: "nup", icon: LayoutGrid, en: "Auto Layout (N-up)", idn: "Tata Letak Otomatis (N-up)", hint: { en: "Fit many pages per sheet", id: "Banyak halaman per lembar" } },
  { id: "step", icon: Copy, en: "Step & Repeat", idn: "Step & Repeat (Gang-up)", hint: { en: "Fill a sheet with copies", id: "Isi lembar dengan salinan" } },
  { id: "booklet", icon: BookOpen, en: "Booklet / Saddle-stitch", idn: "Booklet / Jilid Staples", hint: { en: "Fold & staple order, creep", id: "Urutan lipat, creep" } },
  { id: "cutstack", icon: Layers, en: "Cut & Stack", idn: "Potong & Tumpuk", hint: { en: "In order after the guillotine", id: "Urut setelah dipotong" } },
  { id: "tile", icon: Grid3x3, en: "Poster Tiling", idn: "Pecah Poster", hint: { en: "Big page on small sheets", id: "Halaman besar ke lembar kecil" } },
  { id: "marks", icon: Crop, en: "Marks & Bleed", idn: "Tanda Potong & Bleed", hint: { en: "Crop, registration, colour bar", id: "Crop, registrasi, color bar" } },
  { id: "fold", icon: FoldVertical, en: "Fold & Crease", idn: "Lipat & Crease", hint: { en: "Bi/tri/Z/gate fold marks", id: "Tanda lipat bi/tri/Z/gate" } },
  { id: "boxes", icon: Frame, en: "Page Boxes & Size", idn: "Kotak Halaman & Ukuran", hint: { en: "Trim/Bleed box, scale, normalise", id: "TrimBox/BleedBox, skala" } },
  { id: "combine", icon: Combine, en: "Combine+", idn: "Gabung+", hint: { en: "Merge, collate duplex scans", id: "Gabung, kolasi scan bolak-balik" } },
];

const WARN: Record<string, { en: string; id: string }> = {
  "mixed-sizes": { en: "Pages have different sizes", id: "Ukuran halaman berbeda-beda" },
  "no-source-bleed": { en: "Source has no bleed: turn on Generate bleed", id: "Sumber tanpa bleed: aktifkan Buat bleed" },
  overflow: { en: "Content does not fit the sheet", id: "Konten tidak muat di lembar" },
  "padded-blanks": { en: "Blank pages added to reach a multiple of 4", id: "Halaman kosong ditambahkan (kelipatan 4)" },
  "sheet-limit": { en: "Too many sheets: output was capped", id: "Terlalu banyak lembar: hasil dibatasi" },
  "missing-bleed": { en: "Some pages have less bleed than requested", id: "Sebagian halaman kurang bleed" },
  "rotated-pages": { en: "Some pages carry a /Rotate flag", id: "Ada halaman dengan rotasi /Rotate" },
  "fonts-not-embedded": { en: "Fonts not embedded", id: "Font tidak tertanam" },
  "no-back-page": { en: "Duplex needs a back page: the last back is blank", id: "Duplex butuh halaman belakang: sisi belakang terakhir kosong" },
};

const parseList = (v: string) =>
  v
    .split(/[,;\s]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);

export function PrintStudio() {
  const { locale, workerAvailable, strictBrowserOnly } = useAppPrefs();
  const L = (en: string, id: string) => (locale === "id" ? id : en);
  const outputFolder = useOutputFolder();

  const [files, setFiles] = useState<File[]>([]);
  const [task, setTask] = useState<PrintTask>("nup");
  const [spec, setSpec] = useState<PrintSpec>(DEFAULT_SPEC);
  const [combine, setCombine] = useState<CombineOptions>(DEFAULT_COMBINE);
  const [prepared, setPrepared] = useState<PreparedSources | null>(null);
  const [frames, setFrames] = useState<PageFrame[]>([]);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [sheetIdx, setSheetIdx] = useState(0);
  const [toggles, setToggles] = useState<PreviewToggles>({ boxes: true, labels: false, safeMm: 0 });
  const [zoom, setZoom] = useState(1);
  const [preparing, setPreparing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportInfo, setExportInfo] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mobilePane, setMobilePane] = useState<"files" | "canvas" | "inspector">("files");
  const inputRef = useRef<HTMLInputElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfjsDocRef = useRef<any>(null);

  // Deep links: /print?mode=booklet and ?config=<shared spec>
  useEffect(() => {
    queueMicrotask(() => {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get("mode") as PrintTask | null;
      if (mode && TASKS.some((t) => t.id === mode)) {
        setTask(mode);
        setSpec((prev) => specForTask(mode, prev));
      }
      const config = params.get("config");
      const shared = config ? decodeShareConfig<{ task?: PrintTask; spec?: Partial<PrintSpec> }>(config) : null;
      if (shared?.spec) setSpec((prev) => applyTemplate(prev, shared.spec!));
      if (shared?.task && TASKS.some((t) => t.id === shared.task)) setTask(shared.task);
    });
  }, []);

  const set = <K extends keyof PrintSpec>(key: K, value: PrintSpec[K]) => setSpec((prev) => ({ ...prev, [key]: value }));
  const setIn = <K extends "sheet" | "booklet" | "tile" | "bleed" | "marks" | "fold">(key: K, patch: Partial<PrintSpec[K]>) =>
    setSpec((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  const chooseTask = (next: PrintTask) => {
    setTask(next);
    setSpec((prev) => specForTask(next, prev));
    setSheetIdx(0);
  };

  // Prepare sources (combine + bleed synthesis) whenever inputs that change the pages change.
  const bleedKey = `${spec.bleed.mm}|${spec.bleed.generate}`;
  const combineKey = JSON.stringify(combine);
  useEffect(() => {
    if (!files.length) {
      queueMicrotask(() => {
        setPrepared(null);
        setFrames([]);
        setThumbs({});
      });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setPreparing(true);
      setError(null);
      try {
        const inputs = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: await f.arrayBuffer() })));
        const [mmStr, generate] = bleedKey.split("|");
        const next = await prepareSources(inputs, { bleed: { mm: Number(mmStr), generate: generate as PrintSpec["bleed"]["generate"] } }, JSON.parse(combineKey));
        if (cancelled) return;
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const old = pdfjsDocRef.current;
        pdfjsDocRef.current = await pdfjs.getDocument({ data: next.bytes.slice() }).promise;
        void old?.destroy?.();
        setPrepared(next);
        setFrames(pageFrames(next.doc));
        setThumbs({});
      } catch (err) {
        if (!cancelled) setError(formatUserFriendlyError(err, locale, "pdf"));
      } finally {
        if (!cancelled) setPreparing(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [files, bleedKey, combineKey, locale]);

  const baseName = files[0]?.name.replace(/\.pdf$/i, "") ?? "formaknot";
  const plan = useMemo(() => (prepared ? planJob(spec, prepared.pages, baseName, prepared.names) : null), [prepared, spec, baseName]);
  const sheetCount = plan?.sheets.length ?? 0;
  const current = plan?.sheets[Math.min(sheetIdx, Math.max(0, sheetCount - 1))];
  const report = useMemo(() => (prepared ? preflight(prepared.doc, spec.bleed.generate === "none" ? spec.bleed.mm : 0) : null), [prepared, spec.bleed]);

  // Render thumbnails for pages visible on the current sheet (cached per prepared doc).
  const needed = useMemo(() => [...new Set((current?.placements ?? []).map((p) => p.src).filter((s) => s >= 0))], [current]);
  useEffect(() => {
    const doc = pdfjsDocRef.current;
    if (!doc) return;
    const missing = needed.filter((i) => !thumbs[i] && frames[i]);
    if (!missing.length) return;
    let cancelled = false;
    (async () => {
      const added: Record<number, string> = {};
      for (const i of missing.slice(0, 24)) {
        const f = frames[i];
        const scale = Math.min(1.5, 900 / Math.max(f.cropW, f.cropH));
        const r = await renderPdfPageFromDoc(doc, i + 1, scale);
        if (r) added[i] = r.url;
      }
      if (!cancelled && Object.keys(added).length) setThumbs((prev) => ({ ...prev, ...added }));
    })();
    return () => {
      cancelled = true;
    };
  }, [needed, thumbs, frames]);

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const pdfs = Array.from(list).filter((f) => f.name.toLowerCase().endsWith(".pdf") || f.type === "application/pdf");
    if (!pdfs.length) return;
    setFiles((prev) => [...prev, ...pdfs]);
    setSheetIdx(0);
    setMobilePane("canvas");
  };

  const move = (i: number, d: -1 | 1) =>
    setFiles((prev) => {
      const j = i + d;
      if (j < 0 || j >= prev.length) return prev;
      const copy = [...prev];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });

  const handleExport = async () => {
    if (!plan || !prepared || !plan.sheets.length) return;
    setExporting(true);
    setError(null);
    try {
      const t0 = performance.now();
      const name = `${baseName}_${task}.pdf`;
      // Die-cut spot colours are drawn by the browser renderer only.
      const canUseWorker = workerAvailable && !strictBrowserOnly && !plan.sheets.some((sh) => sh.marks.some((m) => m.kind === "cut"));
      // Worker fallback: it only draws the plan computed here, so output matches the proof.
      const viaWorker = async () => {
        const fd = new FormData();
        fd.append("file", new Blob([prepared.bytes.slice().buffer], { type: "application/pdf" }), "prepared.pdf");
        fd.append("plan_json", JSON.stringify(toWorkerPlan(plan, frames)));
        return (await postWorkerForm("/api/v1/pdf/render-plan", fd, name, prepared.bytes.byteLength)).blob;
      };
      let blob: Blob;
      let engine = "browser";
      // shortcut: 150 MB is a rough pdf-lib memory ceiling; tune if browsers choke earlier.
      if (canUseWorker && prepared.bytes.byteLength > 150 * 1024 * 1024) {
        blob = await viaWorker();
        engine = "worker";
      } else {
        try {
          const bytes = await renderPlan(plan, prepared.doc, { title: `${baseName} — ${task}` });
          blob = new Blob([bytes.slice().buffer], { type: "application/pdf" });
        } catch (err) {
          if (!canUseWorker) throw err;
          blob = await viaWorker();
          engine = "worker";
        }
      }
      const outcome = await saveExportedBlob(blob, name);
      const inBytes = files.reduce((s, f) => s + f.size, 0);
      void addHistoryEntry({
        toolSlug: "print-studio",
        toolTitle: "Print Studio",
        fileName: name,
        originalBytes: inBytes,
        outputBytes: blob.size,
        executionMode: engine === "worker" ? "server" : "browser",
        engineUsed: engine === "worker" ? "fastapi-pymupdf-imposition" : "browser-pdf-lib-imposition",
        blob,
      }).catch(() => undefined);
      setExportInfo(`${outcome.status === "saved" ? "✓" : "↓"} ${name} · ${formatBytes(blob.size)} · ${engine} · ${((performance.now() - t0) / 1000).toFixed(2)}s`);
    } catch (err) {
      setError(formatUserFriendlyError(err, locale, "pdf"));
    } finally {
      setExporting(false);
    }
  };

  const shareConfig = async () => {
    const url = buildShareableConfigUrl(`${window.location.origin}/print`, { task, spec });
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Keyboard: Ctrl+Enter export, Ctrl+O add, ←/→ sheets.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keyRef.current = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === "Enter") {
        e.preventDefault();
        void handleExport();
      } else if (mod && e.key.toLowerCase() === "o") {
        e.preventDefault();
        inputRef.current?.click();
      } else if (!typing && e.key === "ArrowRight") setSheetIdx((i) => Math.min(i + 1, Math.max(0, sheetCount - 1)));
      else if (!typing && e.key === "ArrowLeft") setSheetIdx((i) => Math.max(0, i - 1));
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const grid = spec.mode === "nup" || spec.mode === "step" || spec.mode === "cutstack";
  const taskMeta = TASKS.find((t) => t.id === task)!;
  const sizeOptions = [
    ...(spec.mode === "single" || spec.mode === "booklet" ? [{ v: "auto", l: L("Auto (fit content)", "Otomatis (ikut konten)") }] : []),
    ...PAPER_SIZES.map((p) => ({ v: p.id, l: `${p.label} · ${fmt(fromPt(p.w, "mm"), 0)}×${fmt(fromPt(p.h, "mm"), 0)}` })),
    { v: "custom", l: L("Custom…", "Kustom…") },
  ];

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2">
            <Printer className="h-[18px] w-[18px] text-accent" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[17px] font-semibold tracking-tight text-fg">{L("Print Studio", "Studio Cetak")}</h1>
              <Badge tone="ok">{L("Local", "Lokal")}</Badge>
            </div>
            <p className="mt-0.5 truncate text-[12.5px] text-fg-muted">
              {L(
                "Imposition, marks, bleed, booklets, folds and tiling, done in your browser.",
                "Imposisi, tanda potong, bleed, booklet, lipat dan pecah poster, langsung di browser."
              )}
            </p>
          </div>
        </div>
        <Button size="sm" onClick={shareConfig} icon={copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Share2 className="h-3.5 w-3.5" />}>
          {copied ? L("Link copied", "Tautan disalin") : L("Share setup", "Bagikan setelan")}
        </Button>
      </div>

      <div className="flex border-b border-line bg-surface lg:hidden" role="tablist">
        {(["files", "canvas", "inspector"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={mobilePane === k}
            onClick={() => setMobilePane(k)}
            className={`h-10 flex-1 cursor-pointer border-b-2 text-[12.5px] font-medium ${mobilePane === k ? "border-accent text-fg" : "border-transparent text-fg-muted"}`}
          >
            {k === "files" ? L("Task & files", "Tugas & file") : k === "canvas" ? L("Sheet", "Lembar") : L("Settings", "Pengaturan")}
          </button>
        ))}
      </div>

      <div className="grid min-h-[calc(100dvh-3rem)] grid-cols-1 lg:min-h-[680px] lg:grid-cols-[264px_minmax(0,1fr)_minmax(320px,360px)]">
        {/* Left: tasks, files, templates */}
        <aside className={`flex-col border-line bg-surface lg:flex lg:border-r ${mobilePane === "files" ? "flex" : "hidden"}`}>
          <div className="border-b border-line p-2">
            <p className="px-1.5 pb-1.5 pt-1 text-[12.5px] font-semibold text-fg-subtle">{L("Task", "Tugas")}</p>
            <nav className="space-y-0.5" aria-label={L("Print tasks", "Tugas cetak")}>
              {TASKS.map((t) => {
                const Icon = t.icon;
                const active = t.id === task;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => chooseTask(t.id)}
                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left ${active ? "bg-surface-3 text-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg"}`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : ""}`} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-medium">{locale === "id" ? t.idn : t.en}</span>
                      <span className="block truncate text-[11px] text-fg-subtle">{t.hint[locale]}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="border-b border-line p-2.5">
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              className="sr-only"
              aria-label={L("Add PDF files", "Tambah file PDF")}
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[12.5px] font-semibold text-fg-subtle">
                {L("Files", "File")} <span className="font-mono">{files.length}</span>
              </p>
              {files.length > 0 && (
                <button type="button" onClick={() => setFiles([])} className="cursor-pointer text-[11.5px] text-fg-subtle hover:text-danger">
                  {L("Clear", "Bersihkan")}
                </button>
              )}
            </div>
            <Button
              size="sm"
              variant={files.length ? "secondary" : "primary"}
              className="w-full"
              onClick={() => inputRef.current?.click()}
              icon={<FolderPlus className="h-3.5 w-3.5" />}
            >
              {L("Add PDF", "Tambah PDF")}
            </Button>
            {files.length > 0 && (
              <ul className="mt-2 space-y-1">
                {files.map((f, i) => (
                  <li key={`${f.name}${i}`} className="group flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 py-1.5">
                    <span className="font-mono text-[10.5px] text-fg-subtle">{String.fromCharCode(65 + (i % 26))}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] text-fg" title={f.name}>
                        {f.name}
                      </span>
                      <span className="block font-mono text-[10px] text-fg-subtle">{formatBytes(f.size)}</span>
                    </span>
                    <IconButton label={L("Move up", "Naik")} className="h-6 min-w-6" onClick={() => move(i, -1)}>
                      <ArrowUp className="h-3 w-3" />
                    </IconButton>
                    <IconButton label={L("Move down", "Turun")} className="h-6 min-w-6" onClick={() => move(i, 1)}>
                      <ArrowDown className="h-3 w-3" />
                    </IconButton>
                    <IconButton label={`${L("Remove", "Hapus")} ${f.name}`} className="h-6 min-w-6 hover:text-danger" onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}>
                      <Trash2 className="h-3 w-3" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="p-2.5">
            <p className="mb-1.5 text-[12.5px] font-semibold text-fg-subtle">{L("Templates", "Templat")}</p>
            <div className="space-y-0.5">
              {PRINT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setTask(tpl.spec.mode === "single" ? ((tpl.spec.fold?.preset ?? "none") !== "none" ? "fold" : "marks") : (tpl.spec.mode as PrintTask));
                    setSpec((prev) => applyTemplate(prev, tpl.spec));
                    setSheetIdx(0);
                  }}
                  className="block w-full cursor-pointer truncate rounded-md px-2 py-1.5 text-left text-[12px] text-fg-muted hover:bg-surface-2 hover:text-fg"
                >
                  {tpl.label[locale]}
                </button>
              ))}
            </div>
            <div className="mt-3">
              <CustomPresetManager
                toolSlug="print-studio"
                currentSettings={{ task, spec } as unknown as Record<string, unknown>}
                onLoadPreset={(s) => {
                  const saved = s as { task?: PrintTask; spec?: PrintSpec };
                  if (saved.task) setTask(saved.task);
                  if (saved.spec) setSpec((prev) => applyTemplate(prev, saved.spec!));
                }}
              />
            </div>
          </div>
        </aside>

        {/* Centre: sheet proof */}
        <section className={`min-w-0 flex-col bg-canvas lg:flex ${mobilePane === "canvas" ? "flex" : "hidden"}`}>
          <div className="flex h-9 items-center gap-1 border-b border-line px-2">
            <IconButton label={L("Previous sheet (←)", "Lembar sebelumnya (←)")} className="h-7" disabled={sheetIdx <= 0} onClick={() => setSheetIdx((i) => Math.max(0, i - 1))}>
              <ChevronLeft className="h-3.5 w-3.5" />
            </IconButton>
            <span className="min-w-16 text-center font-mono text-[11.5px] text-fg-muted">
              {sheetCount ? `${Math.min(sheetIdx, sheetCount - 1) + 1} / ${sheetCount}` : "– / –"}
            </span>
            <IconButton
              label={L("Next sheet (→)", "Lembar berikutnya (→)")}
              className="h-7"
              disabled={sheetIdx >= sheetCount - 1}
              onClick={() => setSheetIdx((i) => Math.min(sheetCount - 1, i + 1))}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </IconButton>
            {current && <Badge tone={current.side === "back" ? "warn" : "neutral"}>{current.side === "back" ? L("Back", "Belakang") : L("Front", "Depan")}</Badge>}
            <div className="ml-auto flex items-center gap-1.5">
              <Segmented
                value={String(zoom)}
                onChange={(v) => setZoom(Number(v))}
                options={[
                  { value: "1", label: L("Fit", "Pas") },
                  { value: "1.5", label: "150%" },
                  { value: "2.5", label: "250%" },
                ]}
              />
            </div>
          </div>

          <div className="scroll-thin flex-1 overflow-auto p-4">
            {!files.length ? (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  addFiles(e.dataTransfer.files);
                }}
                className="flex h-full min-h-[360px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line-strong text-center hover:border-accent hover:bg-accent-soft/40"
              >
                <Printer className="h-7 w-7 text-fg-subtle" aria-hidden="true" />
                <span className="text-[14px] font-medium text-fg">{L("Drop a PDF to start imposing", "Seret PDF untuk mulai imposisi")}</span>
                <span className="text-[12px] text-fg-subtle">
                  {locale === "id" ? taskMeta.idn : taskMeta.en} · <Kbd>Ctrl O</Kbd>
                </span>
              </button>
            ) : !current ? (
              <div className="flex h-full min-h-[360px] items-center justify-center text-[13px] text-fg-muted">
                {preparing ? <Loader2 className="h-5 w-5 animate-spin" /> : L("Nothing to place with these settings.", "Tidak ada yang bisa ditempatkan dengan setelan ini.")}
              </div>
            ) : (
              <div className="mx-auto" style={{ width: `${zoom * 100}%`, maxWidth: zoom === 1 ? 980 : undefined }}>
                <SheetPreview sheet={current} frames={frames} thumbs={thumbs} toggles={toggles} maxHeight={zoom === 1 ? "calc(100dvh - 230px)" : "none"} />
              </div>
            )}
          </div>

          {/* Status bar */}
          <div className="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface px-3 py-1 font-mono text-[10.5px] text-fg-subtle">
            <span className="flex items-center gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${preparing || exporting ? "animate-pulse bg-warn" : error ? "bg-danger" : "bg-ok"}`} />
              {preparing ? L("preparing", "menyiapkan") : exporting ? L("exporting", "mengekspor") : L("ready", "siap")}
            </span>
            {prepared && <span>{prepared.pages.length} {L("pages in", "hlm masuk")}</span>}
            {plan && plan.summary.sheetW > 0 && (
              <span>
                {sheetCount} {L("sheets", "lembar")} · {fmt(fromPt(plan.summary.sheetW, "mm"), 1)}×{fmt(fromPt(plan.summary.sheetH, "mm"), 1)} mm
                {grid && ` · ${plan.summary.cols}×${plan.summary.rows} = ${plan.summary.slots}/${L("sheet", "lembar")}`}
              </span>
            )}
            {plan?.warnings.map((w) => (
              <span key={w} className="flex items-center gap-1 text-warn">
                <AlertTriangle className="h-3 w-3" />
                {WARN[w]?.[locale] ?? w}
              </span>
            ))}
            <span className="ml-auto">{exportInfo ?? (outputFolder ? `→ ${outputFolder}` : L("→ browser downloads", "→ unduhan browser"))}</span>
          </div>
        </section>

        {/* Right: inspector */}
        <aside className={`min-w-0 flex-col border-line bg-surface lg:flex lg:border-l ${mobilePane === "inspector" ? "flex" : "hidden"}`}>
          <div className="scroll-thin flex-1 overflow-y-auto">
            {task === "combine" && (
              <InspectorSection title={L("Combine", "Gabung")}>
                <Segmented
                  label={L("Order", "Urutan")}
                  value={combine.mode}
                  onChange={(v) => setCombine((c) => ({ ...c, mode: v }))}
                  options={[
                    { value: "append", label: L("Append A, B…", "Sambung A, B…") },
                    { value: "collate", label: L("Collate A/B", "Kolasi A/B") },
                  ]}
                />
                {combine.mode === "collate" && (
                  <Toggle
                    label={L("Reverse file B", "Balik urutan file B")}
                    hint={L("Duplex scan: fronts in A, backs scanned last-to-first in B", "Scan bolak-balik: depan di A, belakang terbalik di B")}
                    checked={combine.reverseSecond}
                    onChange={(v) => setCombine((c) => ({ ...c, reverseSecond: v }))}
                  />
                )}
                {combine.mode === "append" && (
                  <Toggle label={L("Blank page between files", "Halaman kosong antar file")} checked={combine.blankBetween} onChange={(v) => setCombine((c) => ({ ...c, blankBetween: v }))} />
                )}
                <Select label={L("Pad page count to a multiple of", "Genapkan jumlah halaman kelipatan")} value={combine.padTo} onChange={(e) => setCombine((c) => ({ ...c, padTo: Number(e.target.value) }))}>
                  {[0, 2, 4, 8, 16].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? L("Off", "Mati") : n}
                    </option>
                  ))}
                </Select>
              </InspectorSection>
            )}

            <InspectorSection title={L("Sheet", "Lembar")} aside={<span className="font-mono text-[10.5px] normal-case tracking-normal text-fg-subtle">{spec.sheet.size}</span>}>
              <Select label={L("Paper", "Kertas")} value={spec.sheet.size} onChange={(e) => setIn("sheet", { size: e.target.value })}>
                {sizeOptions.map((o) => (
                  <option key={o.v} value={o.v}>
                    {o.l}
                  </option>
                ))}
              </Select>
              {spec.sheet.size === "custom" && (
                <div className="grid grid-cols-2 gap-2">
                  <NumberField label={L("Width", "Lebar")} unit="mm" value={spec.sheet.customW} min={10} max={5000} onChange={(v) => setIn("sheet", { customW: v })} />
                  <NumberField label={L("Height", "Tinggi")} unit="mm" value={spec.sheet.customH} min={10} max={5000} onChange={(v) => setIn("sheet", { customH: v })} />
                </div>
              )}
              <Segmented
                label={L("Orientation", "Orientasi")}
                value={spec.sheet.orientation}
                onChange={(v) => setIn("sheet", { orientation: v })}
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "portrait", label: L("Portrait", "Potret") },
                  { value: "landscape", label: L("Landscape", "Lanskap") },
                ]}
              />
              <NumberField label={L("Margin", "Margin")} unit="mm" value={spec.marginMm} min={0} max={100} step={0.5} onChange={(v) => set("marginMm", v)} />
            </InspectorSection>

            {grid && (
              <InspectorSection title={L("Layout", "Tata letak")} aside={<span className="font-mono text-[10.5px] normal-case tracking-normal text-fg-subtle">{spec.cols && spec.rows ? `${spec.cols}×${spec.rows}` : "auto"}</span>}>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField label={L("Columns (0 = auto)", "Kolom (0 = auto)")} value={spec.cols} min={0} max={40} decimals={0} onChange={(v) => set("cols", v)} />
                  <NumberField label={L("Rows (0 = auto)", "Baris (0 = auto)")} value={spec.rows} min={0} max={40} decimals={0} onChange={(v) => set("rows", v)} />
                  <NumberField label={L("Gutter X", "Jarak X")} unit="mm" value={spec.gutterXMm} min={0} max={100} step={0.5} onChange={(v) => set("gutterXMm", v)} />
                  <NumberField label={L("Gutter Y", "Jarak Y")} unit="mm" value={spec.gutterYMm} min={0} max={100} step={0.5} onChange={(v) => set("gutterYMm", v)} />
                </div>
                <Segmented
                  label={L("Scaling", "Skala")}
                  value={spec.scaling}
                  onChange={(v) => set("scaling", v)}
                  options={[
                    { value: "actual", label: "100%" },
                    { value: "fit", label: L("Fit cell", "Pas sel") },
                    { value: "custom", label: L("Custom", "Kustom") },
                  ]}
                />
                {spec.scaling === "custom" && <NumberField label={L("Scale", "Skala")} unit="%" value={spec.scalePct} min={5} max={800} onChange={(v) => set("scalePct", v)} />}
                <Toggle label={L("Auto-rotate to fit more", "Putar otomatis agar muat lebih")} checked={spec.autoRotate} onChange={(v) => set("autoRotate", v)} />
                <Toggle
                  label={L("Page names under each cell", "Nama halaman di bawah tiap sel")}
                  hint={L("For contact and proof sheets", "Untuk lembar kontak dan proof")}
                  checked={spec.captions}
                  onChange={(v) => set("captions", v)}
                />
                {spec.mode !== "step" && (
                  <Segmented
                    label={L("Page order", "Urutan halaman")}
                    value={spec.order}
                    onChange={(v) => set("order", v)}
                    options={[
                      { value: "z", label: "Z →", title: L("Rows, left to right", "Baris, kiri ke kanan") },
                      { value: "n", label: "N ↓", title: L("Columns, top to bottom", "Kolom, atas ke bawah") },
                      { value: "rz", label: "← RTL", title: L("Rows, right to left", "Baris, kanan ke kiri") },
                    ]}
                  />
                )}
                {spec.mode !== "cutstack" && (
                  <Segmented
                    label={L("Duplex backs", "Sisi belakang (duplex)")}
                    value={spec.duplex}
                    onChange={(v) => set("duplex", v)}
                    options={[
                      { value: "none", label: L("Single-sided", "1 sisi") },
                      { value: "turn", label: "Work & turn" },
                      { value: "tumble", label: "Work & tumble" },
                    ]}
                  />
                )}
              </InspectorSection>
            )}

            {spec.mode === "booklet" && (
              <InspectorSection title="Booklet">
                <Segmented
                  label={L("Binding", "Penjilidan")}
                  value={spec.booklet.binding}
                  onChange={(v) => setIn("booklet", { binding: v })}
                  options={[
                    { value: "left", label: L("Left (LTR)", "Kiri (LTR)") },
                    { value: "right", label: L("Right (RTL)", "Kanan (RTL)") },
                  ]}
                />
                <div className="grid grid-cols-2 gap-2">
                  <NumberField label={L("Creep / sheet", "Creep / lembar")} unit="mm" value={spec.booklet.creepMm} min={0} max={3} step={0.05} decimals={2} onChange={(v) => setIn("booklet", { creepMm: v })} />
                  <Select label={L("Signature", "Signature")} value={spec.booklet.signature} onChange={(e) => setIn("booklet", { signature: Number(e.target.value) })}>
                    {[0, 4, 8, 16, 32].map((n) => (
                      <option key={n} value={n}>
                        {n === 0 ? L("Single (saddle)", "Tunggal (staples)") : `${n} ${L("pages", "hlm")}`}
                      </option>
                    ))}
                  </Select>
                </div>
                <Segmented
                  label={L("Scaling", "Skala")}
                  value={spec.scaling}
                  onChange={(v) => set("scaling", v)}
                  options={[
                    { value: "fit", label: L("Fit sheet", "Pas lembar") },
                    { value: "actual", label: "100%" },
                    { value: "custom", label: L("Custom", "Kustom") },
                  ]}
                />
                {spec.scaling === "custom" && <NumberField label={L("Scale", "Skala")} unit="%" value={spec.scalePct} min={5} max={400} onChange={(v) => set("scalePct", v)} />}
              </InspectorSection>
            )}

            {spec.mode === "tile" && (
              <InspectorSection title={L("Poster tiling", "Pecah poster")}>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField label={L("Poster scale", "Skala poster")} unit="%" value={spec.tile.scalePct} min={10} max={2000} onChange={(v) => setIn("tile", { scalePct: v })} />
                  <NumberField label={L("Overlap", "Tumpang")} unit="mm" value={spec.tile.overlapMm} min={0} max={50} onChange={(v) => setIn("tile", { overlapMm: v })} />
                </div>
                <Toggle label={L("Tile labels (A1, A2…)", "Label petak (A1, A2…)")} checked={spec.tile.labels} onChange={(v) => setIn("tile", { labels: v })} />
              </InspectorSection>
            )}

            {spec.mode === "single" && task !== "combine" && (
              <InspectorSection title={L("Page size", "Ukuran halaman")}>
                <Segmented
                  label={L("Scaling", "Skala")}
                  value={spec.scaling}
                  onChange={(v) => set("scaling", v)}
                  options={[
                    { value: "actual", label: "100%" },
                    { value: "fit", label: L("Fit sheet", "Pas lembar") },
                    { value: "custom", label: L("Custom", "Kustom") },
                  ]}
                />
                {spec.scaling === "custom" && <NumberField label={L("Scale", "Skala")} unit="%" value={spec.scalePct} min={5} max={800} onChange={(v) => set("scalePct", v)} />}
              </InspectorSection>
            )}

            {task !== "combine" && (
              <InspectorSection title="Bleed" aside={<span className="font-mono text-[10.5px] normal-case tracking-normal text-fg-subtle">{spec.bleed.mm} mm</span>}>
                <NumberField label={L("Bleed", "Bleed")} unit="mm" value={spec.bleed.mm} min={0} max={20} step={0.5} onChange={(v) => setIn("bleed", { mm: v })} />
                <Segmented
                  label={L("Generate bleed", "Buat bleed")}
                  value={spec.bleed.generate}
                  onChange={(v) => setIn("bleed", { generate: v })}
                  options={[
                    { value: "none", label: L("From file", "Dari file") },
                    { value: "mirror", label: L("Mirror edges", "Cermin tepi") },
                    { value: "stretch", label: L("Stretch", "Regang") },
                  ]}
                />
              </InspectorSection>
            )}

            {task !== "combine" && task !== "boxes" && (
              <InspectorSection title={L("Printer marks", "Tanda cetak")} defaultOpen={task === "marks" || task === "fold"}>
                <div className="grid grid-cols-2 gap-x-3">
                  <Toggle label={L("Crop marks", "Tanda potong")} checked={spec.marks.crop} onChange={(v) => setIn("marks", { crop: v })} />
                  <Toggle label={L("Registration", "Registrasi")} checked={spec.marks.registration} onChange={(v) => setIn("marks", { registration: v })} />
                  <Toggle label={L("Colour bar", "Color bar")} checked={spec.marks.colorBar} onChange={(v) => setIn("marks", { colorBar: v })} />
                  <Toggle label={L("Slug info", "Info slug")} checked={spec.marks.slug} onChange={(v) => setIn("marks", { slug: v })} />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <NumberField label={L("Offset", "Jarak")} unit="mm" value={spec.marks.offsetMm} min={0} max={20} step={0.5} onChange={(v) => setIn("marks", { offsetMm: v })} />
                  <NumberField label={L("Length", "Panjang")} unit="mm" value={spec.marks.lengthMm} min={1} max={30} step={0.5} onChange={(v) => setIn("marks", { lengthMm: v })} />
                  <NumberField label={L("Weight", "Tebal")} unit="pt" value={spec.marks.weightPt} min={0.1} max={2} step={0.05} onChange={(v) => setIn("marks", { weightPt: v })} />
                </div>
              </InspectorSection>
            )}

            {task !== "combine" && task !== "boxes" && spec.mode !== "tile" && (
              <InspectorSection title={L("Fold & crease", "Lipat & crease")} defaultOpen={task === "fold"}>
                <Select label={L("Fold", "Lipatan")} value={spec.fold.preset} onChange={(e) => setIn("fold", { preset: e.target.value as FoldPreset })}>
                  <option value="none">{L("None", "Tidak ada")}</option>
                  <option value="bifold">{L("Bi-fold (half)", "Lipat dua")}</option>
                  <option value="trifold">{L("Tri-fold / roll (inner panel narrower)", "Lipat tiga / roll (panel dalam lebih kecil)")}</option>
                  <option value="zfold">{L("Z-fold (equal thirds)", "Lipat Z (sepertiga)")}</option>
                  <option value="gate">{L("Gate fold", "Lipat gerbang")}</option>
                  <option value="cross">{L("Cross fold", "Lipat silang")}</option>
                  <option value="custom">{L("Custom positions", "Posisi kustom")}</option>
                </Select>
                {spec.fold.preset !== "none" && (
                  <>
                    <Segmented
                      label={L("Draw as", "Gambar sebagai")}
                      value={spec.fold.style}
                      onChange={(v) => setIn("fold", { style: v })}
                      options={[
                        { value: "marks", label: L("Marks", "Tanda") },
                        { value: "lines", label: L("Score lines", "Garis crease") },
                        { value: "both", label: L("Both", "Keduanya") },
                      ]}
                    />
                    {(spec.fold.preset === "trifold" || spec.fold.preset === "gate") && (
                      <NumberField label={L("Fold-in compensation", "Kompensasi panel dalam")} unit="mm" value={spec.fold.compensateMm} min={0} max={10} step={0.5} onChange={(v) => setIn("fold", { compensateMm: v })} />
                    )}
                    {spec.fold.preset === "custom" && (
                      <>
                        <label className="block text-[11px] font-medium text-fg-muted">
                          {L("Vertical folds from left (mm)", "Lipat vertikal dari kiri (mm)")}
                          <input
                            className="mt-1 h-8 w-full rounded-md border border-line bg-surface-2 px-2 font-mono text-[12.5px] text-fg focus:border-accent focus:outline-none"
                            defaultValue={spec.fold.verticalMm.join(", ")}
                            placeholder="99, 198"
                            onBlur={(e) => setIn("fold", { verticalMm: parseList(e.target.value) })}
                          />
                        </label>
                        <label className="block text-[11px] font-medium text-fg-muted">
                          {L("Horizontal folds from top (mm)", "Lipat horizontal dari atas (mm)")}
                          <input
                            className="mt-1 h-8 w-full rounded-md border border-line bg-surface-2 px-2 font-mono text-[12.5px] text-fg focus:border-accent focus:outline-none"
                            defaultValue={spec.fold.horizontalMm.join(", ")}
                            placeholder="105"
                            onBlur={(e) => setIn("fold", { horizontalMm: parseList(e.target.value) })}
                          />
                        </label>
                      </>
                    )}
                  </>
                )}
              </InspectorSection>
            )}

            {task !== "combine" && task !== "boxes" && spec.mode !== "tile" && spec.mode !== "booklet" && (
              <InspectorSection title={L("Die-cut line", "Garis potong (die-cut)")} defaultOpen={spec.cut.shape !== "none"}>
                <Select
                  label={L("Shape", "Bentuk")}
                  value={spec.cut.shape}
                  onChange={(e) => setSpec((prev) => ({ ...prev, cut: { ...prev.cut, shape: e.target.value as PrintSpec["cut"]["shape"] } }))}
                >
                  <option value="none">{L("None", "Tidak ada")}</option>
                  <option value="rect">{L("Rectangle", "Persegi")}</option>
                  <option value="rounded">{L("Rounded rectangle", "Persegi sudut bulat")}</option>
                  <option value="ellipse">{L("Circle / oval", "Lingkaran / oval")}</option>
                </Select>
                {spec.cut.shape !== "none" && (
                  <>
                    <p className="text-[12px] text-fg-subtle">
                      {L("Drawn in the CutContour spot colour that cutting plotters follow.", "Digambar dengan warna spot CutContour yang diikuti mesin plotter.")}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <NumberField
                        label={L("Offset from trim", "Jarak dari trim")}
                        unit="mm"
                        value={spec.cut.offsetMm}
                        min={-10}
                        max={10}
                        step={0.5}
                        onChange={(v) => setSpec((prev) => ({ ...prev, cut: { ...prev.cut, offsetMm: v } }))}
                      />
                      {spec.cut.shape === "rounded" && (
                        <NumberField
                          label={L("Corner radius", "Radius sudut")}
                          unit="mm"
                          value={spec.cut.radiusMm}
                          min={0}
                          max={50}
                          step={0.5}
                          onChange={(v) => setSpec((prev) => ({ ...prev, cut: { ...prev.cut, radiusMm: v } }))}
                        />
                      )}
                    </div>
                  </>
                )}
              </InspectorSection>
            )}

            <InspectorSection title={L("Proof view", "Tampilan proof")} defaultOpen={false}>
              <Toggle label={L("Trim / bleed boxes", "Kotak trim / bleed")} checked={toggles.boxes} onChange={(v) => setToggles((t) => ({ ...t, boxes: v }))} />
              <Toggle label={L("Page numbers", "Nomor halaman")} checked={toggles.labels} onChange={(v) => setToggles((t) => ({ ...t, labels: v }))} />
              <NumberField label={L("Safe zone", "Zona aman")} unit="mm" value={toggles.safeMm} min={0} max={30} onChange={(v) => setToggles((t) => ({ ...t, safeMm: v }))} />
            </InspectorSection>

            <InspectorSection title="Preflight" defaultOpen={false} aside={report ? <Badge tone={report.issues.length ? "warn" : "ok"}>{report.issues.length || "OK"}</Badge> : null}>
              {!report ? (
                <p className="text-[12px] text-fg-subtle">{L("Add a PDF to check it.", "Tambahkan PDF untuk dicek.")}</p>
              ) : (
                <div className="space-y-2">
                  {report.issues.length === 0 && (
                    <p className="flex items-center gap-1.5 text-[12px] text-ok">
                      <FileCheck2 className="h-3.5 w-3.5" /> {L("No issues found", "Tidak ada masalah")}
                    </p>
                  )}
                  {report.issues.map((i) => (
                    <p key={i} className="flex items-start gap-1.5 text-[12px] text-warn">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        {WARN[i]?.[locale] ?? i}
                        {i === "fonts-not-embedded" && <span className="block font-mono text-[10.5px] text-fg-subtle">{report.fontsNotEmbedded.slice(0, 6).join(", ")}</span>}
                      </span>
                    </p>
                  ))}
                  <div className="max-h-48 overflow-y-auto rounded-md border border-line">
                    <table className="w-full font-mono text-[10.5px] text-fg-muted">
                      <thead className="sticky top-0 bg-surface-2 text-left text-fg-subtle">
                        <tr>
                          <th className="px-2 py-1 font-medium">#</th>
                          <th className="px-2 py-1 font-medium">trim mm</th>
                          <th className="px-2 py-1 font-medium">bleed</th>
                          <th className="px-2 py-1 font-medium">rot</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.pages.slice(0, 200).map((p) => (
                          <tr key={p.index} className="border-t border-line">
                            <td className="px-2 py-0.5">{p.index + 1}</td>
                            <td className="px-2 py-0.5">
                              {p.wMm}×{p.hMm}
                            </td>
                            <td className="px-2 py-0.5">{p.bleedMm}</td>
                            <td className="px-2 py-0.5">{p.rotation}°</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </InspectorSection>

            {error && (
              <div role="alert" className="m-3 flex items-start gap-2 rounded-md border border-danger/40 bg-danger/10 p-2.5 text-[12px] text-fg">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                {error}
              </div>
            )}
          </div>

          <div className="sticky bottom-0 border-t border-line bg-surface p-2.5">
            <button
              type="button"
              disabled={!plan?.sheets.length || exporting || preparing}
              onClick={handleExport}
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-semibold text-accent-fg transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45"
            >
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
              {L("Export print PDF", "Ekspor PDF cetak")}
              {sheetCount > 0 && <span className="font-mono text-[11px] text-white/75">{sheetCount}</span>}
              <Kbd className="ml-1 border-white/25 bg-white/10 text-white/80">Ctrl ↵</Kbd>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
