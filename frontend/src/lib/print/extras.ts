/** Combine+, preflight and templates for the Print Studio (browser, pdf-lib). */
import { PDFDict, PDFDocument, PDFName, type PDFPage } from "pdf-lib";
import { DEFAULT_SPEC, type PrintMode, type PrintSpec } from "./plan";
import { fromPt, mm } from "./units";

export interface CombineOptions {
  mode: "append" | "collate";
  /** Collate: take the second file's pages in reverse (scanner fed the backs upside-down). */
  reverseSecond: boolean;
  blankBetween: boolean;
  /** Pad the final page count to a multiple of this (0/1 = off). */
  padTo: number;
}

export const DEFAULT_COMBINE: CombineOptions = { mode: "append", reverseSecond: true, blankBetween: false, padTo: 0 };

/** Merge documents: append in order, or collate A/B (fronts + backs) for duplex scans. */
export async function combineDocs(docs: PDFDocument[], opts: CombineOptions): Promise<PDFDocument> {
  const out = await PDFDocument.create();
  const blankLike = (ref?: PDFPage) => {
    const size = ref ? ref.getSize() : { width: mm(210), height: mm(297) };
    out.addPage([size.width, size.height]);
  };

  if (opts.mode === "collate" && docs.length >= 2) {
    const [a, b] = docs;
    const fronts = await out.copyPages(a, a.getPageIndices());
    const backIdx = b.getPageIndices();
    const backs = await out.copyPages(b, opts.reverseSecond ? [...backIdx].reverse() : backIdx);
    for (let i = 0; i < Math.max(fronts.length, backs.length); i++) {
      if (fronts[i]) out.addPage(fronts[i]);
      else blankLike(backs[i]);
      if (backs[i]) out.addPage(backs[i]);
      else blankLike(fronts[i]);
    }
    for (const extra of docs.slice(2)) for (const p of await out.copyPages(extra, extra.getPageIndices())) out.addPage(p);
  } else {
    for (let d = 0; d < docs.length; d++) {
      const pages = await out.copyPages(docs[d], docs[d].getPageIndices());
      pages.forEach((p) => out.addPage(p));
      if (opts.blankBetween && d < docs.length - 1) blankLike(pages[pages.length - 1]);
    }
  }

  const pad = Math.floor(opts.padTo);
  if (pad > 1) {
    const last = out.getPage(out.getPageCount() - 1);
    while (out.getPageCount() % pad !== 0) blankLike(last);
  }
  return out;
}

export interface PreflightPage {
  index: number;
  wMm: number;
  hMm: number;
  rotation: number;
  hasTrimBox: boolean;
  hasBleedBox: boolean;
  bleedMm: number;
}

export interface PreflightReport {
  pages: PreflightPage[];
  mixedSizes: boolean;
  fontsNotEmbedded: string[];
  issues: string[];
}

/** Read-only checks a printer asks about first: sizes, boxes, bleed, rotation, embedded fonts. */
export function preflight(doc: PDFDocument, wantBleedMm: number): PreflightReport {
  const pages: PreflightPage[] = doc.getPages().map((page, index) => {
    const trim = page.getTrimBox();
    const media = page.getMediaBox();
    const has = (key: string) => page.node.get(PDFName.of(key)) !== undefined;
    const bleed = Math.min(trim.x - media.x, trim.y - media.y, media.x + media.width - trim.x - trim.width, media.y + media.height - trim.y - trim.height);
    return {
      index,
      wMm: Number(fromPt(trim.width, "mm").toFixed(1)),
      hMm: Number(fromPt(trim.height, "mm").toFixed(1)),
      rotation: page.getRotation().angle,
      hasTrimBox: has("TrimBox"),
      hasBleedBox: has("BleedBox"),
      bleedMm: Number(Math.max(0, fromPt(bleed, "mm")).toFixed(1)),
    };
  });

  const fontsNotEmbedded = new Set<string>();
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    const type = obj.get(PDFName.of("Type"));
    if (type === PDFName.of("FontDescriptor")) {
      const embedded = ["FontFile", "FontFile2", "FontFile3"].some((k) => obj.get(PDFName.of(k)) !== undefined);
      if (!embedded) fontsNotEmbedded.add(String(obj.get(PDFName.of("FontName")) ?? "?").replace(/^\//, ""));
    } else if (type === PDFName.of("Font") && obj.get(PDFName.of("Subtype")) === PDFName.of("Type1") && !obj.get(PDFName.of("FontDescriptor"))) {
      // Standard-14 font referenced by name only: the printer substitutes it.
      fontsNotEmbedded.add(String(obj.get(PDFName.of("BaseFont")) ?? "?").replace(/^\//, ""));
    }
  }

  const first = pages[0];
  const mixedSizes = pages.some((p) => first && (Math.abs(p.wMm - first.wMm) > 0.5 || Math.abs(p.hMm - first.hMm) > 0.5));
  const issues: string[] = [];
  if (mixedSizes) issues.push("mixed-sizes");
  if (wantBleedMm > 0 && pages.some((p) => p.bleedMm + 0.05 < wantBleedMm)) issues.push("missing-bleed");
  if (pages.some((p) => p.rotation % 360 !== 0)) issues.push("rotated-pages");
  if (fontsNotEmbedded.size) issues.push("fonts-not-embedded");
  return { pages, mixedSizes, fontsNotEmbedded: [...fontsNotEmbedded], issues };
}

/** Displayed crop-box frame and trim offset per page, for placing preview thumbnails. */
export interface PageFrame {
  cropW: number;
  cropH: number;
  trimX: number;
  trimY: number;
}

export interface PrintTemplate {
  id: string;
  label: { en: string; id: string };
  spec: Partial<PrintSpec>;
}

const marksOn = { ...DEFAULT_SPEC.marks, crop: true };

export const PRINT_TEMPLATES: PrintTemplate[] = [
  {
    id: "cards-a4",
    label: { en: "Business cards 85×55 on A4", id: "Kartu nama 85×55 di A4" },
    spec: { mode: "step", sheet: { ...DEFAULT_SPEC.sheet, size: "A4" }, marginMm: 6, gutterXMm: 0, gutterYMm: 0, scaling: "actual", bleed: { mm: 0, generate: "none" }, marks: marksOn },
  },
  {
    id: "cards-sra3",
    label: { en: "Business cards with bleed on SRA3", id: "Kartu nama + bleed di SRA3" },
    spec: { mode: "step", sheet: { ...DEFAULT_SPEC.sheet, size: "SRA3" }, marginMm: 10, gutterXMm: 6, gutterYMm: 6, scaling: "actual", bleed: { mm: 3, generate: "mirror" }, marks: { ...marksOn, registration: true, colorBar: true } },
  },
  {
    id: "booklet-a5",
    label: { en: "A5 booklet on A4 (saddle-stitch)", id: "Booklet A5 di A4 (jilid staples)" },
    spec: { mode: "booklet", sheet: { ...DEFAULT_SPEC.sheet, size: "A4", orientation: "landscape" }, marginMm: 0, scaling: "fit", bleed: { mm: 0, generate: "none" }, marks: { ...DEFAULT_SPEC.marks, crop: false } },
  },
  {
    id: "trifold-dl",
    label: { en: "DL tri-fold leaflet (A4)", id: "Brosur lipat tiga DL (A4)" },
    spec: { mode: "single", sheet: { ...DEFAULT_SPEC.sheet, size: "auto" }, bleed: { mm: 3, generate: "mirror" }, marks: marksOn, fold: { ...DEFAULT_SPEC.fold, preset: "trifold", style: "marks", compensateMm: 2 } },
  },
  {
    id: "poster-a3-a4",
    label: { en: "Poster tiled on A4 sheets", id: "Poster dipecah ke lembar A4" },
    spec: { mode: "tile", sheet: { ...DEFAULT_SPEC.sheet, size: "A4", orientation: "portrait" }, marginMm: 8, tile: { scalePct: 200, overlapMm: 10, labels: true }, marks: marksOn },
  },
  {
    id: "stickers-sra3",
    label: { en: "Round stickers with die-cut line (SRA3)", id: "Stiker bulat + garis potong (SRA3)" },
    spec: { mode: "step", sheet: { ...DEFAULT_SPEC.sheet, size: "SRA3" }, marginMm: 8, gutterXMm: 4, gutterYMm: 4, scaling: "actual", bleed: { mm: 2, generate: "mirror" }, marks: { ...marksOn, registration: true }, cut: { shape: "ellipse", offsetMm: 0, radiusMm: 3 } },
  },
  {
    id: "contact-sheet",
    label: { en: "Contact / proof sheet with names", id: "Lembar kontak / proof bernama" },
    spec: { mode: "nup", sheet: { ...DEFAULT_SPEC.sheet, size: "A4", orientation: "portrait" }, cols: 3, rows: 4, scaling: "fit", gutterXMm: 6, gutterYMm: 9, marginMm: 10, bleed: { mm: 0, generate: "none" }, marks: { ...DEFAULT_SPEC.marks, crop: false }, captions: true },
  },
  {
    id: "handout-4up",
    label: { en: "Slides handout 4-up", id: "Handout slide 4-up" },
    spec: { mode: "nup", sheet: { ...DEFAULT_SPEC.sheet, size: "A4" }, cols: 2, rows: 2, scaling: "fit", gutterXMm: 6, gutterYMm: 6, marginMm: 10, bleed: { mm: 0, generate: "none" }, marks: { ...DEFAULT_SPEC.marks, crop: false } },
  },
];

/** Merge a partial template over the defaults (nested groups merged one level deep). */
export function applyTemplate(base: PrintSpec, partial: Partial<PrintSpec>): PrintSpec {
  const out = { ...base, ...partial } as PrintSpec;
  for (const key of ["sheet", "booklet", "tile", "bleed", "marks", "fold", "cut"] as const) {
    if (partial[key]) (out as unknown as Record<string, unknown>)[key] = { ...base[key], ...partial[key] };
  }
  return out;
}

export type PrintTask = "nup" | "step" | "booklet" | "cutstack" | "tile" | "marks" | "fold" | "boxes" | "combine";

export const TASK_MODE: Record<PrintTask, PrintMode> = {
  nup: "nup",
  step: "step",
  booklet: "booklet",
  cutstack: "cutstack",
  tile: "tile",
  marks: "single",
  fold: "single",
  boxes: "single",
  combine: "single",
};

/** Defaults applied when switching task, so each one starts from something sensible. */
export function specForTask(task: PrintTask, prev: PrintSpec): PrintSpec {
  const mode = TASK_MODE[task];
  const noMarks = { ...prev.marks, crop: false, registration: false, colorBar: false, slug: false };
  switch (task) {
    case "booklet":
      return { ...prev, mode, scaling: "fit", sheet: { ...prev.sheet, size: prev.sheet.size === "auto" ? "A4" : prev.sheet.size } };
    case "tile":
      return { ...prev, mode, sheet: { ...prev.sheet, size: prev.sheet.size === "auto" ? "A4" : prev.sheet.size } };
    case "marks":
      return { ...prev, mode, sheet: { ...prev.sheet, size: "auto" }, marks: { ...prev.marks, crop: true }, fold: { ...prev.fold, preset: "none" } };
    case "fold":
      return { ...prev, mode, sheet: { ...prev.sheet, size: "auto" }, fold: { ...prev.fold, preset: prev.fold.preset === "none" ? "trifold" : prev.fold.preset } };
    case "boxes":
      return { ...prev, mode, sheet: { ...prev.sheet, size: "auto" }, marginMm: 0, marks: noMarks, fold: { ...prev.fold, preset: "none" } };
    case "combine":
      return { ...prev, mode, sheet: { ...prev.sheet, size: "auto" }, marginMm: 0, scaling: "actual", marks: noMarks, bleed: { mm: 0, generate: "none" }, fold: { ...prev.fold, preset: "none" } };
    default:
      return { ...prev, mode, sheet: { ...prev.sheet, size: prev.sheet.size === "auto" ? "A4" : prev.sheet.size } };
  }
}

