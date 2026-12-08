/**
 * Pure imposition planner. No PDF code: a Plan drives the pdf-lib renderer, the SVG
 * preview and the worker fallback alike. All geometry is in PDF points, y-up.
 *
 * Source pages are described in their *displayed* orientation (page /Rotate applied),
 * relative to their TrimBox. A placement draws `srcRect` (trim-relative; negative
 * offsets reach into the bleed) into `dest` on the sheet, rotated clockwise by `rotate`.
 */
import { mm, paperDims } from "./units";

export type Rotation = 0 | 90 | 180 | 270;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SrcPage {
  /** Displayed trim size in pt. */
  w: number;
  h: number;
  /** Bleed available around the trim in the source (min over sides), pt. */
  bleed: number;
}

export interface Placement {
  /** Source page index, or -1 for a blank slot. */
  src: number;
  srcRect: Rect;
  dest: Rect;
  rotate: Rotation;
  /** Trim rect on the sheet (dest minus visible bleed). */
  trim: Rect;
  label?: string;
}

export type Mark =
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; width: number; dash?: number[]; role: "crop" | "fold" | "glue" | "reg" }
  | { kind: "target"; x: number; y: number; r: number }
  | { kind: "patch"; x: number; y: number; w: number; h: number; cmyk: [number, number, number, number] }
  | { kind: "text"; x: number; y: number; size: number; text: string; rotate?: 0 | 90 }
  /** Die-cut path for cutting plotters, printed in the CutContour spot colour. */
  | { kind: "cut"; x: number; y: number; w: number; h: number; shape: "rect" | "rounded" | "ellipse"; r: number };

export interface Sheet {
  w: number;
  h: number;
  side: "front" | "back";
  placements: Placement[];
  marks: Mark[];
  /** Set for single-up and booklet sheets: written as the output TrimBox/BleedBox. */
  trimBox?: Rect;
  bleedBox?: Rect;
}

export interface Plan {
  sheets: Sheet[];
  warnings: string[];
  /** Sheet size and slots per sheet, for the status read-out. */
  summary: { sheetW: number; sheetH: number; slots: number; cols: number; rows: number };
}

export type PrintMode = "single" | "nup" | "step" | "cutstack" | "booklet" | "tile";
export type FoldPreset = "none" | "bifold" | "trifold" | "zfold" | "gate" | "cross" | "custom";

/** User-facing spec. Lengths are millimetres so presets and share links stay readable. */
export interface PrintSpec {
  mode: PrintMode;
  sheet: { size: string; orientation: "auto" | "portrait" | "landscape"; customW: number; customH: number };
  marginMm: number;
  gutterXMm: number;
  gutterYMm: number;
  cols: number; // 0 = auto-fit
  rows: number; // 0 = auto-fit
  scaling: "fit" | "actual" | "custom";
  scalePct: number;
  autoRotate: boolean;
  order: "z" | "n" | "rz";
  duplex: "none" | "turn" | "tumble";
  booklet: { binding: "left" | "right"; creepMm: number; signature: number };
  tile: { scalePct: number; overlapMm: number; labels: boolean };
  bleed: { mm: number; generate: "none" | "mirror" | "stretch" };
  marks: { crop: boolean; registration: boolean; colorBar: boolean; slug: boolean; offsetMm: number; lengthMm: number; weightPt: number };
  fold: { preset: FoldPreset; verticalMm: number[]; horizontalMm: number[]; style: "marks" | "lines" | "both"; compensateMm: number };
  cut: { shape: "none" | "rect" | "rounded" | "ellipse"; offsetMm: number; radiusMm: number };
  /** Print each page's name under its cell (contact / proof sheets). */
  captions: boolean;
  slugText?: string;
}

export const DEFAULT_SPEC: PrintSpec = {
  mode: "nup",
  sheet: { size: "A4", orientation: "auto", customW: 210, customH: 297 },
  marginMm: 5,
  gutterXMm: 4,
  gutterYMm: 4,
  cols: 0,
  rows: 0,
  scaling: "actual",
  scalePct: 100,
  autoRotate: true,
  order: "z",
  duplex: "none",
  booklet: { binding: "left", creepMm: 0, signature: 0 },
  tile: { scalePct: 200, overlapMm: 10, labels: true },
  bleed: { mm: 3, generate: "none" },
  marks: { crop: true, registration: false, colorBar: false, slug: false, offsetMm: 3, lengthMm: 5, weightPt: 0.25 },
  fold: { preset: "none", verticalMm: [], horizontalMm: [], style: "marks", compensateMm: 2 },
  cut: { shape: "none", offsetMm: 0, radiusMm: 3 },
  captions: false,
};

const LIMIT_SHEETS = 2000;

/** Space the marks need outside the trim (offset + length + slug line). */
export function marksSpace(spec: PrintSpec): number {
  const m = spec.marks;
  const any = m.crop || m.registration || m.colorBar || spec.fold.preset !== "none";
  if (!any) return 0;
  return mm(m.offsetMm + m.lengthMm) + (m.slug || m.colorBar ? mm(4) : 0);
}

/** Fold positions (from trim left / trim top) for a trim of size w×h, in pt. */
export function foldPositions(spec: PrintSpec, w: number, h: number): { xs: number[]; ysFromTop: number[] } {
  const f = spec.fold;
  const c = mm(f.compensateMm);
  switch (f.preset) {
    case "bifold":
      return { xs: [w / 2], ysFromTop: [] };
    case "trifold": {
      // Roll fold: the panel that folds in is narrower by the compensation.
      const panel = (w + c) / 3;
      return { xs: [panel, 2 * panel], ysFromTop: [] };
    }
    case "zfold":
      return { xs: [w / 3, (2 * w) / 3], ysFromTop: [] };
    case "gate": {
      const flap = w / 4 - c / 2;
      return { xs: [flap, w - flap], ysFromTop: [] };
    }
    case "cross":
      return { xs: [w / 2], ysFromTop: [h / 2] };
    case "custom":
      return {
        xs: f.verticalMm.map(mm).filter((x) => x > 0 && x < w),
        ysFromTop: f.horizontalMm.map(mm).filter((y) => y > 0 && y < h),
      };
    default:
      return { xs: [], ysFromTop: [] };
  }
}

function resolveSheet(spec: PrintSpec, natural: { w: number; h: number }, want: "portrait" | "landscape" | "either"): { w: number; h: number } {
  const o = spec.sheet.orientation;
  let base: { w: number; h: number };
  if (spec.sheet.size === "auto") base = natural;
  else if (spec.sheet.size === "custom") base = { w: mm(spec.sheet.customW), h: mm(spec.sheet.customH) };
  else base = paperDims(spec.sheet.size, "portrait");
  if (spec.sheet.size === "auto" && o === "auto") return base;
  const [a, b] = [Math.min(base.w, base.h), Math.max(base.w, base.h)];
  if (o === "portrait") return { w: a, h: b };
  if (o === "landscape") return { w: b, h: a };
  return want === "landscape" ? { w: b, h: a } : want === "portrait" ? { w: a, h: b } : base;
}

const rotated = (r: Rotation) => r === 90 || r === 270;

/** Placement for source `src` drawn with its trim at `trim` on the sheet, showing `bleed` around it. */
function place(src: number, page: SrcPage | undefined, trim: Rect, rotate: Rotation, bleed: number, label?: string): Placement {
  if (!page || src < 0) return { src: -1, srcRect: { x: 0, y: 0, w: 0, h: 0 }, dest: trim, rotate: 0, trim, label };
  const pw = rotated(rotate) ? page.h : page.w;
  const scale = trim.w / pw;
  const b = bleed / scale; // bleed in source units
  return {
    src,
    srcRect: { x: -b, y: -b, w: page.w + 2 * b, h: page.h + 2 * b },
    dest: { x: trim.x - bleed, y: trim.y - bleed, w: trim.w + 2 * bleed, h: trim.h + 2 * bleed },
    rotate,
    trim,
    label,
  };
}

/** Fit a page (w×h, possibly rotated) inside a cell, centred. Returns the trim rect and rotation. */
function fitInCell(page: SrcPage, cell: Rect, spec: PrintSpec, forceRotate: boolean): { trim: Rect; rotate: Rotation } {
  const options: Rotation[] = forceRotate ? [90] : spec.autoRotate ? [0, 90] : [0];
  let best = { s: -1, rotate: 0 as Rotation };
  for (const r of options) {
    const w = rotated(r) ? page.h : page.w;
    const h = rotated(r) ? page.w : page.h;
    const s =
      spec.scaling === "fit" ? Math.min(cell.w / w, cell.h / h) : spec.scaling === "custom" ? spec.scalePct / 100 : 1;
    const fits = w * s <= cell.w + 0.01 && h * s <= cell.h + 0.01;
    const score = (fits ? 1000 : 0) + s;
    if (score > best.s) best = { s: score, rotate: r };
  }
  const r = best.rotate;
  const w = rotated(r) ? page.h : page.w;
  const h = rotated(r) ? page.w : page.h;
  const s = spec.scaling === "fit" ? Math.min(cell.w / w, cell.h / h) : spec.scaling === "custom" ? spec.scalePct / 100 : 1;
  return {
    trim: { x: cell.x + (cell.w - w * s) / 2, y: cell.y + (cell.h - h * s) / 2, w: w * s, h: h * s },
    rotate: r,
  };
}

interface Grid {
  cols: number;
  rows: number;
  cells: Rect[]; // in fill order
  rotateAll: boolean;
  /** Cell size as laid out (swapped when rotateAll). */
  cw: number;
  ch: number;
}

/** Grid of cells inside `area`, honouring explicit cols/rows or auto-fitting the cell size. */
function buildGrid(spec: PrintSpec, area: Rect, cell: { w: number; h: number }, gx: number, gy: number): Grid {
  const count = (cw: number, ch: number) => ({
    cols: Math.max(0, Math.floor((area.w + gx + 0.01) / (cw + gx))),
    rows: Math.max(0, Math.floor((area.h + gy + 0.01) / (ch + gy))),
  });
  let cols = spec.cols;
  let rows = spec.rows;
  let cw = cell.w;
  let ch = cell.h;
  let rotateAll = false;

  if (cols <= 0 || rows <= 0) {
    const straight = count(cw, ch);
    const turned = count(ch, cw);
    const useTurned = spec.autoRotate && turned.cols * turned.rows > straight.cols * straight.rows;
    const pick = useTurned ? turned : straight;
    if (useTurned) [cw, ch, rotateAll] = [ch, cw, true];
    cols = cols > 0 ? cols : Math.max(1, pick.cols);
    rows = rows > 0 ? rows : Math.max(1, pick.rows);
  } else if (spec.scaling === "fit") {
    cw = (area.w - gx * (cols - 1)) / cols;
    ch = (area.h - gy * (rows - 1)) / rows;
  }

  const blockW = cols * cw + (cols - 1) * gx;
  const blockH = rows * ch + (rows - 1) * gy;
  const x0 = area.x + (area.w - blockW) / 2;
  const yTop = area.y + area.h - (area.h - blockH) / 2;
  const at = (c: number, r: number): Rect => ({ x: x0 + c * (cw + gx), y: yTop - (r + 1) * ch - r * gy, w: cw, h: ch });

  const cells: Rect[] = [];
  if (spec.order === "n") for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) cells.push(at(c, r));
  else if (spec.order === "rz") for (let r = 0; r < rows; r++) for (let c = cols - 1; c >= 0; c--) cells.push(at(c, r));
  else for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push(at(c, r));
  return { cols, rows, cells, rotateAll, cw, ch };
}

/** Mirror a front-side placement onto the back for work-and-turn / work-and-tumble. */
function backside(p: Placement, sheet: { w: number; h: number }, duplex: PrintSpec["duplex"]): Placement {
  const flip = (r: Rect): Rect =>
    duplex === "tumble" ? { ...r, y: sheet.h - r.y - r.h } : { ...r, x: sheet.w - r.x - r.w };
  return {
    ...p,
    dest: flip(p.dest),
    trim: flip(p.trim),
    rotate: duplex === "tumble" ? (((p.rotate + 180) % 360) as Rotation) : p.rotate,
  };
}

function uniq(values: number[]): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) if (!out.length || Math.abs(out[out.length - 1] - v) > 0.05) out.push(v);
  return out;
}

/** Cut marks, fold marks, registration targets, colour bar and slug around the trimmed area of a sheet. */
export function buildMarks(spec: PrintSpec, sheet: Sheet, foldsFor: (p: Placement) => { xs: number[]; ysFromTop: number[] }, slug: string): Mark[] {
  const trims = sheet.placements.filter((p) => p.src >= 0 || p.label).map((p) => p.trim);
  if (!trims.length) return [];
  const m = spec.marks;
  const off = mm(m.offsetMm);
  const len = mm(m.lengthMm);
  const wgt = m.weightPt;
  const left = Math.min(...trims.map((t) => t.x));
  const right = Math.max(...trims.map((t) => t.x + t.w));
  const bottom = Math.min(...trims.map((t) => t.y));
  const top = Math.max(...trims.map((t) => t.y + t.h));
  const marks: Mark[] = [];
  // Marks stay out of the bleed of the outer cells.
  const bleed = mm(spec.bleed.mm);
  const o = Math.max(off, bleed);

  if (m.crop) {
    for (const x of uniq(trims.flatMap((t) => [t.x, t.x + t.w]))) {
      marks.push({ kind: "line", x1: x, y1: top + o, x2: x, y2: top + o + len, width: wgt, role: "crop" });
      marks.push({ kind: "line", x1: x, y1: bottom - o, x2: x, y2: bottom - o - len, width: wgt, role: "crop" });
    }
    for (const y of uniq(trims.flatMap((t) => [t.y, t.y + t.h]))) {
      marks.push({ kind: "line", x1: left - o, y1: y, x2: left - o - len, y2: y, width: wgt, role: "crop" });
      marks.push({ kind: "line", x1: right + o, y1: y, x2: right + o + len, y2: y, width: wgt, role: "crop" });
    }
  }

  if (spec.fold.preset !== "none") {
    const style = spec.fold.style;
    const dash = [3, 2];
    const vx: number[] = [];
    const hy: number[] = [];
    for (const p of sheet.placements) {
      if (p.src < 0) continue;
      const f = foldsFor(p);
      const t = p.trim;
      for (const fx of f.xs) {
        vx.push(t.x + fx);
        if (style !== "marks") marks.push({ kind: "line", x1: t.x + fx, y1: t.y, x2: t.x + fx, y2: t.y + t.h, width: wgt, dash, role: "fold" });
      }
      for (const fy of f.ysFromTop) {
        hy.push(t.y + t.h - fy);
        if (style !== "marks") marks.push({ kind: "line", x1: t.x, y1: t.y + t.h - fy, x2: t.x + t.w, y2: t.y + t.h - fy, width: wgt, dash, role: "fold" });
      }
    }
    if (style !== "lines") {
      for (const x of uniq(vx)) {
        marks.push({ kind: "line", x1: x, y1: top + o, x2: x, y2: top + o + len, width: wgt, dash, role: "fold" });
        marks.push({ kind: "line", x1: x, y1: bottom - o, x2: x, y2: bottom - o - len, width: wgt, dash, role: "fold" });
      }
      for (const y of uniq(hy)) {
        marks.push({ kind: "line", x1: left - o, y1: y, x2: left - o - len, y2: y, width: wgt, dash, role: "fold" });
        marks.push({ kind: "line", x1: right + o, y1: y, x2: right + o + len, y2: y, width: wgt, dash, role: "fold" });
      }
    }
  }

  const r = Math.min(len / 2, mm(2.5));
  const ring = o + len / 2;
  if (m.registration) {
    const cx = (left + right) / 2;
    const cy = (bottom + top) / 2;
    for (const [x, y] of [
      [cx, top + ring],
      [cx, bottom - ring],
      [left - ring, cy],
      [right + ring, cy],
    ]) {
      if (x - r >= 0 && y - r >= 0 && x + r <= sheet.w && y + r <= sheet.h) marks.push({ kind: "target", x, y, r });
    }
  }

  if (m.colorBar) {
    const s = mm(4);
    const patches: [number, number, number, number][] = [
      [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1],
      [1, 1, 0, 0], [0, 1, 1, 0], [1, 0, 1, 0],
      [0.5, 0, 0, 0], [0, 0.5, 0, 0], [0, 0, 0.5, 0], [0, 0, 0, 0.5], [0, 0, 0, 0.25],
    ];
    const y = top + o + len + mm(0.8);
    const x0 = left + (m.registration ? mm(4) : 0);
    if (y + s <= sheet.h) patches.forEach((cmyk, i) => marks.push({ kind: "patch", x: x0 + i * s, y, w: s, h: s, cmyk }));
  }

  if (m.slug && slug) {
    const y = bottom - o - len - mm(3);
    if (y > 0) marks.push({ kind: "text", x: left, y, size: 6, text: slug });
  }
  return marks;
}

function finish(spec: PrintSpec, sheet: Sheet, pages: SrcPage[], slug: string, labels?: string[]): Sheet {
  const scaleOf = (p: Placement) => p.trim.w / (rotated(p.rotate) ? pages[p.src].h : pages[p.src].w);
  // Fold positions follow the page's own orientation; for rotated placements swap axes.
  const foldsFor = (p: Placement) => {
    const page = pages[p.src];
    const f = foldPositions(spec, page.w, page.h);
    const s = scaleOf(p);
    if (!rotated(p.rotate)) return { xs: f.xs.map((x) => x * s), ysFromTop: f.ysFromTop.map((y) => y * s) };
    return { xs: f.ysFromTop.map((y) => y * s), ysFromTop: f.xs.map((x) => x * s) };
  };
  const marks = buildMarks(spec, sheet, foldsFor, slug);
  const cut = spec.cut ?? DEFAULT_SPEC.cut;
  if (cut.shape !== "none") {
    const o = mm(cut.offsetMm);
    for (const p of sheet.placements) {
      if (p.src < 0) continue;
      const t = p.trim;
      marks.push({ kind: "cut", x: t.x - o, y: t.y - o, w: t.w + 2 * o, h: t.h + 2 * o, shape: cut.shape, r: mm(cut.radiusMm) });
    }
  }
  if (spec.captions && labels) {
    const size = 6.5;
    for (const p of sheet.placements) {
      if (p.src < 0 || !labels[p.src]) continue;
      const maxChars = Math.max(6, Math.floor(p.trim.w / (size * 0.52)));
      const raw = labels[p.src];
      const text = raw.length > maxChars ? `${raw.slice(0, maxChars - 1)}…` : raw;
      marks.push({ kind: "text", x: p.trim.x, y: p.dest.y - size - mm(1), size, text });
    }
  }
  return { ...sheet, marks };
}

export function planJob(spec: PrintSpec, pages: SrcPage[], slugBase = "FormaKnot", labels?: string[]): Plan {
  const warnings: string[] = [];
  if (!pages.length) return { sheets: [], warnings, summary: { sheetW: 0, sheetH: 0, slots: 0, cols: 0, rows: 0 } };

  const bleed = mm(spec.bleed.mm);
  const space = marksSpace(spec);
  const margin = Math.max(mm(spec.marginMm), space);
  const first = pages[0];
  const maxW = Math.max(...pages.map((p) => p.w));
  const maxH = Math.max(...pages.map((p) => p.h));
  if (pages.some((p) => Math.abs(p.w - first.w) > 1 || Math.abs(p.h - first.h) > 1)) warnings.push("mixed-sizes");
  if (bleed > 0 && spec.bleed.generate === "none" && pages.some((p) => p.bleed + 0.5 < bleed)) warnings.push("no-source-bleed");

  const sheets: Sheet[] = [];
  const stamp = (i: number, side: string) => `${slugBase} · sheet ${i + 1} ${side} · ${new Date().toISOString().slice(0, 10)}`;
  let summary = { sheetW: 0, sheetH: 0, slots: 1, cols: 1, rows: 1 };

  if (spec.mode === "single") {
    pages.forEach((page, i) => {
      const pad = margin + bleed;
      const natural = { w: page.w + 2 * pad, h: page.h + 2 * pad };
      const sz = resolveSheet(spec, natural, page.w > page.h ? "landscape" : "portrait");
      const scale =
        spec.scaling === "custom"
          ? spec.scalePct / 100
          : spec.scaling === "fit" && spec.sheet.size !== "auto"
            ? Math.min((sz.w - 2 * pad) / page.w, (sz.h - 2 * pad) / page.h)
            : 1;
      const tw = page.w * scale;
      const th = page.h * scale;
      const trim = { x: (sz.w - tw) / 2, y: (sz.h - th) / 2, w: tw, h: th };
      if (tw > sz.w || th > sz.h) warnings.push("overflow");
      const sheet: Sheet = {
        w: sz.w,
        h: sz.h,
        side: "front",
        placements: [place(i, page, trim, 0, bleed)],
        marks: [],
        trimBox: trim,
        bleedBox: { x: trim.x - bleed, y: trim.y - bleed, w: trim.w + 2 * bleed, h: trim.h + 2 * bleed },
      };
      sheets.push(finish(spec, sheet, pages, stamp(i, "")));
      summary = { sheetW: sz.w, sheetH: sz.h, slots: 1, cols: 1, rows: 1 };
    });
    return { sheets, warnings: uniqStr(warnings), summary };
  }

  if (spec.mode === "booklet") return planBooklet(spec, pages, margin, bleed, warnings, stamp);
  if (spec.mode === "tile") return planTiles(spec, pages, margin, warnings, stamp);

  // Grid modes: nup, step (step & repeat), cutstack.
  const scale = spec.scaling === "custom" ? spec.scalePct / 100 : 1;
  const cell = { w: maxW * scale + 2 * bleed, h: maxH * scale + 2 * bleed };
  const gx = Math.max(mm(spec.gutterXMm), 0);
  const gy = Math.max(mm(spec.gutterYMm), 0);
  // Pick the sheet orientation that fits more slots when it is left on auto.
  const candidates: { w: number; h: number }[] =
    spec.sheet.orientation === "auto" && spec.sheet.size !== "auto"
      ? [resolveSheet(spec, cell, "portrait"), resolveSheet(spec, cell, "landscape")]
      : [resolveSheet(spec, { w: cell.w + 2 * margin, h: cell.h + 2 * margin }, "either")];
  let best: { sz: { w: number; h: number }; grid: Grid } | null = null;
  for (const sz of candidates) {
    const area = { x: margin, y: margin, w: sz.w - 2 * margin, h: sz.h - 2 * margin };
    const grid = buildGrid(spec, area, cell, gx, gy);
    if (!best || grid.cells.length > best.grid.cells.length) best = { sz, grid };
  }
  const { sz, grid } = best!;
  const slots = grid.cells.length;
  summary = { sheetW: sz.w, sheetH: sz.h, slots, cols: grid.cols, rows: grid.rows };
  if (grid.cols * grid.cw > sz.w || grid.rows * grid.ch > sz.h) warnings.push("overflow");

  // Each cell holds the trim plus its bleed; bleed between cells is limited by the gutter.
  const cellBleed = Math.min(bleed, grid.cols > 1 ? gx / 2 : bleed, grid.rows > 1 ? gy / 2 : bleed);
  const slotPlacement = (src: number, cellRect: Rect, label?: string): Placement => {
    if (src < 0) return place(-1, undefined, cellRect, 0, 0, label);
    const inner = { x: cellRect.x + bleed, y: cellRect.y + bleed, w: cellRect.w - 2 * bleed, h: cellRect.h - 2 * bleed };
    const fit = fitInCell(pages[src], inner, spec, grid.rotateAll);
    return place(src, pages[src], fit.trim, fit.rotate, cellBleed, label);
  };

  const pushSheet = (placements: Placement[], side: "front" | "back") => {
    if (sheets.length >= LIMIT_SHEETS) return;
    const sheet: Sheet = { w: sz.w, h: sz.h, side, placements, marks: [] };
    sheets.push(finish(spec, sheet, pages, stamp(Math.floor(sheets.length / (spec.duplex === "none" ? 1 : 2)), side === "back" ? "back" : spec.duplex === "none" ? "" : "front"), labels));
  };
  const backOf = (front: Placement[]) => front.map((p) => backside(p, sz, spec.duplex));

  if (spec.mode === "step") {
    // Each source page (or front/back pair when duplex) fills a whole sheet.
    const stride = spec.duplex === "none" ? 1 : 2;
    for (let i = 0; i < pages.length; i += stride) {
      pushSheet(grid.cells.map((c) => slotPlacement(i, c)), "front");
      if (stride === 2) {
        const back = i + 1 < pages.length ? i + 1 : -1;
        if (back < 0) warnings.push("no-back-page");
        pushSheet(backOf(grid.cells.map((c) => slotPlacement(back, c))), "back");
      }
    }
  } else if (spec.mode === "cutstack") {
    const n = Math.ceil(pages.length / slots);
    for (let s = 0; s < n; s++) {
      pushSheet(
        grid.cells.map((c, slot) => {
          const k = slot * n + s;
          return slotPlacement(k < pages.length ? k : -1, c);
        }),
        "front"
      );
    }
  } else if (spec.duplex !== "none") {
    // Two-sided n-up: odd pages on the front, their backs mirrored on the back.
    for (let i = 0; i < pages.length; i += slots * 2) {
      const front = grid.cells.map((c, slot) => slotPlacement(i + slot * 2 < pages.length ? i + slot * 2 : -1, c));
      const back = grid.cells.map((c, slot) => slotPlacement(i + slot * 2 + 1 < pages.length ? i + slot * 2 + 1 : -1, c));
      pushSheet(front, "front");
      pushSheet(backOf(back), "back");
    }
  } else {
    for (let i = 0; i < pages.length; i += slots) {
      pushSheet(grid.cells.map((c, slot) => slotPlacement(i + slot < pages.length ? i + slot : -1, c)), "front");
    }
  }
  if (sheets.length >= LIMIT_SHEETS) warnings.push("sheet-limit");
  return { sheets, warnings: uniqStr(warnings), summary };
}

/** Saddle-stitch order for `n` pages (n a multiple of 4): per sheet [frontLeft, frontRight, backLeft, backRight]. */
export function saddleOrder(n: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < n / 4; i++) out.push([n - 1 - 2 * i, 2 * i, 2 * i + 1, n - 2 - 2 * i]);
  return out;
}

function planBooklet(
  spec: PrintSpec,
  pages: SrcPage[],
  margin: number,
  bleed: number,
  warnings: string[],
  stamp: (i: number, side: string) => string
): Plan {
  const total = Math.ceil(pages.length / 4) * 4;
  const sigSize = spec.booklet.signature > 0 ? Math.max(4, Math.ceil(spec.booklet.signature / 4) * 4) : total;
  const pw = Math.max(...pages.map((p) => p.w));
  const ph = Math.max(...pages.map((p) => p.h));
  const natural = { w: 2 * (pw + bleed + margin), h: ph + 2 * (bleed + margin) };
  const sz = resolveSheet(spec, natural, "landscape");
  const area = { w: sz.w - 2 * (margin + bleed), h: sz.h - 2 * (margin + bleed) };
  const s =
    spec.scaling === "custom"
      ? spec.scalePct / 100
      : spec.scaling === "fit" && spec.sheet.size !== "auto"
        ? Math.min(area.w / (2 * pw), area.h / ph)
        : 1;
  if (2 * pw * s > area.w + 0.5 || ph * s > area.h + 0.5) warnings.push("overflow");
  const cw = pw * s;
  const ch = ph * s;
  const spineX = sz.w / 2;
  const y = (sz.h - ch) / 2;
  const creep = mm(spec.booklet.creepMm);
  const rtl = spec.booklet.binding === "right";
  const sheets: Sheet[] = [];
  if (total !== pages.length) warnings.push("padded-blanks");

  for (let sigStart = 0; sigStart < total; sigStart += sigSize) {
    const n = Math.min(sigSize, total - sigStart);
    saddleOrder(n).forEach(([fl, fr, bl, br], i) => {
      const shift = creep * i; // inner sheets move toward the spine
      const side = (a: number, b: number, which: "front" | "back") => {
        const [l, r] = rtl ? [b, a] : [a, b];
        const mk = (idx: number, isLeft: boolean): Placement => {
          const src = sigStart + idx < pages.length ? sigStart + idx : -1;
          const trim = { x: isLeft ? spineX - cw : spineX, y, w: cw, h: ch };
          const label = `${sigStart + idx + 1}`;
          if (src < 0) return place(-1, undefined, trim, 0, 0, label);
          // Pages meet at the spine (no bleed there); bleed on the three outer edges.
          // Creep moves the content toward the spine inside a fixed trim.
          const b = bleed / s;
          const c = shift / s;
          const pg = pages[src];
          return {
            src,
            srcRect: isLeft
              ? { x: -b - c, y: -b, w: pg.w + b, h: pg.h + 2 * b }
              : { x: c, y: -b, w: pg.w + b, h: pg.h + 2 * b },
            dest: isLeft
              ? { x: trim.x - bleed, y: y - bleed, w: cw + bleed, h: ch + 2 * bleed }
              : { x: trim.x, y: y - bleed, w: cw + bleed, h: ch + 2 * bleed },
            rotate: 0,
            trim,
            label,
          };
        };
        const sheet: Sheet = {
          w: sz.w,
          h: sz.h,
          side: which,
          placements: [mk(l, true), mk(r, false)],
          marks: [],
          trimBox: { x: spineX - cw, y, w: 2 * cw, h: ch },
        };
        sheets.push(finish({ ...spec, fold: { ...spec.fold, preset: "none" } }, sheet, pages, stamp(Math.floor(sheets.length / 2), which)));
        // Spine fold mark.
        const last = sheets[sheets.length - 1];
        if (spec.marks.crop) {
          const o = Math.max(mm(spec.marks.offsetMm), bleed);
          const len = mm(spec.marks.lengthMm);
          last.marks.push(
            { kind: "line", x1: spineX, y1: y + ch + o, x2: spineX, y2: y + ch + o + len, width: spec.marks.weightPt, dash: [3, 2], role: "fold" },
            { kind: "line", x1: spineX, y1: y - o, x2: spineX, y2: y - o - len, width: spec.marks.weightPt, dash: [3, 2], role: "fold" }
          );
        }
      };
      side(fl, fr, "front");
      side(bl, br, "back");
    });
  }
  return { sheets, warnings: uniqStr(warnings), summary: { sheetW: sz.w, sheetH: sz.h, slots: 2, cols: 2, rows: 1 } };
}

function planTiles(spec: PrintSpec, pages: SrcPage[], margin: number, warnings: string[], stamp: (i: number, side: string) => string): Plan {
  const sheets: Sheet[] = [];
  const scale = spec.tile.scalePct / 100;
  const overlap = mm(spec.tile.overlapMm);
  const page = pages[0];
  const posterW = page.w * scale;
  const posterH = page.h * scale;
  const sz = resolveSheet(spec, { w: posterW, h: posterH }, posterW > posterH ? "landscape" : "portrait");
  const availW = sz.w - 2 * margin;
  const availH = sz.h - 2 * margin;
  if (availW <= overlap || availH <= overlap) {
    warnings.push("overflow");
    return { sheets, warnings, summary: { sheetW: sz.w, sheetH: sz.h, slots: 0, cols: 0, rows: 0 } };
  }
  const stepX = availW - overlap;
  const stepY = availH - overlap;
  const cols = posterW <= availW ? 1 : Math.ceil((posterW - overlap) / stepX);
  const rows = posterH <= availH ? 1 : Math.ceil((posterH - overlap) / stepY);
  if (cols * rows > 400) {
    warnings.push("sheet-limit");
    return { sheets, warnings, summary: { sheetW: sz.w, sheetH: sz.h, slots: 0, cols, rows } };
  }
  const wgt = spec.marks.weightPt;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = c * stepX;
      const yTop0 = r * stepY;
      const w = Math.min(availW, posterW - x0);
      const h = Math.min(availH, posterH - yTop0);
      const label = `${String.fromCharCode(65 + (r % 26))}${c + 1}`;
      const dest = { x: margin, y: sz.h - margin - h, w, h };
      const placement: Placement = {
        src: 0,
        srcRect: { x: x0 / scale, y: (posterH - yTop0 - h) / scale, w: w / scale, h: h / scale },
        dest,
        rotate: 0,
        trim: dest,
        label,
      };
      const sheet: Sheet = { w: sz.w, h: sz.h, side: "front", placements: [placement], marks: [] };
      const done = finish({ ...spec, fold: { ...spec.fold, preset: "none" } }, sheet, pages, stamp(sheets.length, label));
      // Glue strips: where the next tile overlaps this one.
      if (c < cols - 1) {
        const gx = dest.x + w - overlap;
        done.marks.push({ kind: "line", x1: gx, y1: dest.y, x2: gx, y2: dest.y + h, width: wgt, dash: [4, 3], role: "glue" });
      }
      if (r < rows - 1) {
        const gy = dest.y + overlap;
        done.marks.push({ kind: "line", x1: dest.x, y1: gy, x2: dest.x + w, y2: gy, width: wgt, dash: [4, 3], role: "glue" });
      }
      if (spec.tile.labels) {
        done.marks.push({ kind: "text", x: margin, y: Math.max(2, margin / 2 - 3), size: 8, text: `${label}  (${r + 1}/${rows} · ${c + 1}/${cols})` });
      }
      sheets.push(done);
    }
  }
  return { sheets, warnings: uniqStr(warnings), summary: { sheetW: sz.w, sheetH: sz.h, slots: 1, cols, rows } };
}

function uniqStr(list: string[]): string[] {
  return [...new Set(list)];
}
