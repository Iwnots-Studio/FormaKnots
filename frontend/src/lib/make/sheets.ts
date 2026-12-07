/**
 * Vector generators for the Make tools: ruled paper, calendars, label sheets, envelopes
 * and barcode/QR geometry. Pure pdf-lib, no DOM, so everything here runs in tests.
 */
import {
  LineCapStyle,
  PDFDocument,
  StandardFonts,
  fill,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  setDashPattern,
  setFillingRgbColor,
  setLineCap,
  setLineWidth,
  setStrokingRgbColor,
  stroke,
  type PDFFont,
  type PDFOperator,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import { mm, paperDims } from "@/lib/print/units";
import { monthGrid, monthName, weekdayNames } from "./codes";

/* ------------------------------------------------------------------ drawing helpers */
type Seg = [number, number, number, number];

function strokeSegs(page: PDFPage, segs: Seg[], color: RGB, width: number, opts: { dash?: number[]; round?: boolean } = {}) {
  if (!segs.length) return;
  const ops: PDFOperator[] = [pushGraphicsState(), setStrokingRgbColor(color.red, color.green, color.blue), setLineWidth(width)];
  if (opts.round) ops.push(setLineCap(LineCapStyle.Round));
  if (opts.dash) ops.push(setDashPattern(opts.dash, 0));
  for (const [x1, y1, x2, y2] of segs) ops.push(moveTo(x1, y1), lineTo(x2, y2));
  ops.push(stroke(), popGraphicsState());
  page.pushOperators(...ops);
}

/** Filled rectangles in one content-stream run (barcodes, QR modules). */
export function fillRects(page: PDFPage, rects: { x: number; y: number; w: number; h: number }[], color: RGB) {
  if (!rects.length) return;
  const ops: PDFOperator[] = [pushGraphicsState(), setFillingRgbColor(color.red, color.green, color.blue)];
  for (const r of rects) ops.push(rectangle(r.x, r.y, r.w, r.h));
  ops.push(fill(), popGraphicsState());
  page.pushOperators(...ops);
}

/** Clip the infinite line {p : p·n = c} (n unit) to a rectangle; null when it misses. */
function clipLine(nx: number, ny: number, c: number, r: { x: number; y: number; w: number; h: number }): Seg | null {
  const pts: [number, number][] = [];
  const add = (x: number, y: number) => {
    if (x >= r.x - 1e-6 && x <= r.x + r.w + 1e-6 && y >= r.y - 1e-6 && y <= r.y + r.h + 1e-6) pts.push([x, y]);
  };
  if (Math.abs(ny) > 1e-9) {
    add(r.x, (c - nx * r.x) / ny);
    add(r.x + r.w, (c - nx * (r.x + r.w)) / ny);
  }
  if (Math.abs(nx) > 1e-9) {
    add((c - ny * r.y) / nx, r.y);
    add((c - ny * (r.y + r.h)) / nx, r.y + r.h);
  }
  if (pts.length < 2) return null;
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const [a, b] = [pts[0], pts[pts.length - 1]];
  return Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5 ? null : [a[0], a[1], b[0], b[1]];
}

const lighten = (c: RGB, t: number): RGB => ({ type: c.type, red: c.red + (1 - c.red) * t, green: c.green + (1 - c.green) * t, blue: c.blue + (1 - c.blue) * t }) as RGB;

function fitText(font: PDFFont, text: string, size: number, maxW: number): number {
  let s = size;
  while (s > 4 && font.widthOfTextAtSize(text, s) > maxW) s -= 0.5;
  return s;
}

/* ------------------------------------------------------------------ ruled paper */
export type PaperStyle = "graph" | "dot" | "lined" | "isometric" | "hex" | "music" | "handwriting" | "calligraphy" | "cornell";

export interface PaperOptions {
  style: PaperStyle;
  paper: string;
  orientation: "portrait" | "landscape";
  spacingMm: number;
  marginMm: number;
  color: RGB;
  weightPt: number;
  /** graph: heavier line every N cells (0 = none). */
  majorEvery: number;
  /** lined: a vertical margin line. */
  marginLine: boolean;
  pages: number;
}

export function drawPaper(page: PDFPage, o: PaperOptions) {
  const { width: W, height: H } = page.getSize();
  const m = mm(o.marginMm);
  const s = Math.max(mm(o.spacingMm), 2);
  const area = { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
  const light = lighten(o.color, 0.45);
  const w = o.weightPt;
  const top = area.y + area.h;

  switch (o.style) {
    case "graph": {
      const cols = Math.floor(area.w / s);
      const rows = Math.floor(area.h / s);
      const x0 = area.x + (area.w - cols * s) / 2;
      const y0 = area.y + (area.h - rows * s) / 2;
      const minor: Seg[] = [];
      const major: Seg[] = [];
      for (let i = 0; i <= cols; i++) (o.majorEvery && i % o.majorEvery === 0 ? major : minor).push([x0 + i * s, y0, x0 + i * s, y0 + rows * s]);
      for (let j = 0; j <= rows; j++) (o.majorEvery && j % o.majorEvery === 0 ? major : minor).push([x0, y0 + j * s, x0 + cols * s, y0 + j * s]);
      strokeSegs(page, minor, light, w);
      strokeSegs(page, major, o.color, w * 2);
      break;
    }
    case "dot": {
      const cols = Math.floor(area.w / s);
      const rows = Math.floor(area.h / s);
      const x0 = area.x + (area.w - cols * s) / 2;
      const y0 = area.y + (area.h - rows * s) / 2;
      const dots: Seg[] = [];
      for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) dots.push([x0 + i * s, y0 + j * s, x0 + i * s, y0 + j * s]);
      strokeSegs(page, dots, o.color, Math.max(w * 4, 1), { round: true });
      break;
    }
    case "lined": {
      const lines: Seg[] = [];
      for (let y = top - s * 2; y >= area.y; y -= s) lines.push([area.x, y, area.x + area.w, y]);
      strokeSegs(page, lines, o.color, w);
      if (o.marginLine) strokeSegs(page, [[area.x + mm(25), area.y, area.x + mm(25), top]], { type: o.color.type, red: 0.86, green: 0.3, blue: 0.3 } as RGB, w * 1.5);
      break;
    }
    case "isometric": {
      // Triangular lattice with edge s: vertical lines plus ±30° families share lattice points.
      const d = (s * Math.sqrt(3)) / 2;
      const segs: Seg[] = [];
      for (const ang of [0, 60, 120]) {
        const a = (ang * Math.PI) / 180;
        const nx = Math.cos(a);
        const ny = Math.sin(a);
        const proj = [area.x * nx + area.y * ny, (area.x + area.w) * nx + area.y * ny, area.x * nx + (area.y + area.h) * ny, (area.x + area.w) * nx + (area.y + area.h) * ny];
        for (let k = Math.ceil(Math.min(...proj) / d); k <= Math.floor(Math.max(...proj) / d); k++) {
          const seg = clipLine(nx, ny, k * d, area);
          if (seg) segs.push(seg);
        }
      }
      strokeSegs(page, segs, light, w);
      break;
    }
    case "hex": {
      // Flat-top hexagons with side s.
      const hh = (Math.sqrt(3) / 2) * s;
      const segs: Seg[] = [];
      for (let col = 0; area.x + s + col * 1.5 * s + s <= area.x + area.w + 0.01; col++) {
        const cx = area.x + s + col * 1.5 * s;
        for (let row = 0; ; row++) {
          const cy = area.y + hh + row * 2 * hh + (col % 2 ? hh : 0);
          if (cy + hh > top + 0.01) break;
          const v = Array.from({ length: 6 }, (_, k) => [cx + s * Math.cos((k * Math.PI) / 3), cy + s * Math.sin((k * Math.PI) / 3)]);
          for (let k = 0; k < 6; k++) segs.push([v[k][0], v[k][1], v[(k + 1) % 6][0], v[(k + 1) % 6][1]]);
        }
      }
      strokeSegs(page, segs, light, w);
      break;
    }
    case "music": {
      // s = staff space; five lines per staff, a staff-height gap and a half between staves.
      const staff = 4 * s;
      const gap = staff * 1.5;
      const segs: Seg[] = [];
      for (let y = top - mm(4); y - staff >= area.y; y -= staff + gap) for (let l = 0; l < 5; l++) segs.push([area.x, y - l * s, area.x + area.w, y - l * s]);
      strokeSegs(page, segs, o.color, w);
      break;
    }
    case "handwriting": {
      // Four-line practice ruling: solid outer lines, dashed lines framing the x-height.
      const solid: Seg[] = [];
      const dashed: Seg[] = [];
      for (let y = top - mm(4); y - 3 * s >= area.y; y -= 3 * s + s * 1.4) {
        solid.push([area.x, y, area.x + area.w, y], [area.x, y - 3 * s, area.x + area.w, y - 3 * s]);
        dashed.push([area.x, y - s, area.x + area.w, y - s], [area.x, y - 2 * s, area.x + area.w, y - 2 * s]);
      }
      strokeSegs(page, solid, o.color, w);
      strokeSegs(page, dashed, light, w, { dash: [3, 2] });
      break;
    }
    case "calligraphy": {
      // s = x-height; ascender and descender at 1.5 x-heights, with 55° slant guides.
      const asc = 1.5 * s;
      const unit = asc + s + asc;
      const base: Seg[] = [];
      const guide: Seg[] = [];
      for (let y = top - mm(4); y - unit >= area.y; y -= unit + s * 0.6) {
        const baseline = y - asc - s;
        base.push([area.x, baseline, area.x + area.w, baseline], [area.x, baseline + s, area.x + area.w, baseline + s]);
        guide.push([area.x, y, area.x + area.w, y], [area.x, y - unit, area.x + area.w, y - unit]);
      }
      const slant: Seg[] = [];
      const a = (55 * Math.PI) / 180;
      for (let k = -Math.ceil(area.h / Math.tan(a) / mm(15)); k * mm(15) <= area.w; k++) {
        const seg = clipLine(-Math.sin(a), Math.cos(a), -Math.sin(a) * (area.x + k * mm(15)) + Math.cos(a) * area.y, area);
        if (seg) slant.push(seg);
      }
      strokeSegs(page, slant, lighten(o.color, 0.7), w * 0.6);
      strokeSegs(page, guide, light, w, { dash: [2, 2] });
      strokeSegs(page, base, o.color, w);
      break;
    }
    case "cornell": {
      const cue = Math.min(mm(60), area.w * 0.3);
      const summary = Math.min(mm(50), area.h * 0.2);
      const head = mm(14);
      const frame: Seg[] = [
        [area.x, top - head, area.x + area.w, top - head],
        [area.x + cue, top - head, area.x + cue, area.y + summary],
        [area.x, area.y + summary, area.x + area.w, area.y + summary],
      ];
      const lines: Seg[] = [];
      for (let y = top - head - s; y > area.y + summary + 0.5; y -= s) lines.push([area.x + cue + mm(2), y, area.x + area.w, y]);
      strokeSegs(page, lines, light, w);
      strokeSegs(page, frame, o.color, w * 2);
      break;
    }
  }
}

export async function paperPdf(o: PaperOptions): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${o.style} paper`);
  doc.setCreator("FormaKnot by IWNOTS");
  const { w, h } = paperDims(o.paper, o.orientation);
  for (let i = 0; i < Math.max(1, Math.min(o.pages, 200)); i++) drawPaper(doc.addPage([w, h]), o);
  return doc;
}

/* ------------------------------------------------------------------ calendars & planners */
export type CalendarKind = "month" | "year" | "weekly" | "habit" | "checklist";

export interface CalendarOptions {
  kind: CalendarKind;
  year: number;
  /** 0-based first month. */
  month: number;
  months: number;
  weekStart: 0 | 1;
  locale: "en" | "id";
  paper: string;
  accent: RGB;
  title: string;
  /** habit: habit names; checklist: pre-filled items. */
  items: string[];
  rows: number;
}

const INK: RGB = { type: "RGB", red: 0.13, green: 0.13, blue: 0.15 } as RGB;
const RULE: RGB = { type: "RGB", red: 0.72, green: 0.72, blue: 0.74 } as RGB;
const SUNDAY: RGB = { type: "RGB", red: 0.8, green: 0.16, blue: 0.16 } as RGB;

function monthBlock(
  page: PDFPage,
  fonts: { reg: PDFFont; bold: PDFFont },
  o: CalendarOptions,
  year: number,
  month: number,
  box: { x: number; y: number; w: number; h: number },
  compact: boolean
) {
  const titleSize = compact ? Math.min(13, box.h * 0.09) : Math.min(30, box.h * 0.07);
  const name = `${monthName(o.locale, month)} ${year}`;
  page.drawText(name, { x: box.x, y: box.y + box.h - titleSize, size: titleSize, font: fonts.bold, color: o.accent });
  const headH = compact ? titleSize * 1.1 : titleSize * 0.7;
  const weeks = monthGrid(year, month, o.weekStart);
  const gridTop = box.y + box.h - titleSize * 1.5;
  const cw = box.w / 7;
  const ch = (gridTop - headH - box.y) / (compact ? 6 : weeks.length);
  const names = weekdayNames(o.locale, o.weekStart, compact ? "narrow" : "short");
  const sundayCol = o.weekStart === 0 ? 0 : 6;
  names.forEach((n, i) => {
    const size = compact ? Math.min(8, cw * 0.4) : Math.min(11, cw * 0.14);
    const tw = fonts.bold.widthOfTextAtSize(n, size);
    page.drawText(n, { x: box.x + i * cw + (compact ? (cw - tw) / 2 : mm(1.5)), y: gridTop - headH + (headH - size) / 2, size, font: fonts.bold, color: i === sundayCol ? SUNDAY : INK });
  });
  const grid: Seg[] = [];
  const y0 = gridTop - headH;
  weeks.forEach((wk, r) =>
    wk.forEach((d, c) => {
      if (d === null) return;
      const x = box.x + c * cw;
      const y = y0 - (r + 1) * ch;
      const label = String(d);
      if (compact) {
        const size = Math.min(8, ch * 0.55);
        const tw = fonts.reg.widthOfTextAtSize(label, size);
        page.drawText(label, { x: x + (cw - tw) / 2, y: y + (ch - size) / 2, size, font: fonts.reg, color: c === sundayCol ? SUNDAY : INK });
      } else {
        const size = Math.min(14, ch * 0.2);
        page.drawText(label, { x: x + mm(1.8), y: y + ch - size - mm(1.5), size, font: fonts.bold, color: c === sundayCol ? SUNDAY : INK });
      }
    })
  );
  if (!compact) {
    for (let r = 0; r <= weeks.length; r++) grid.push([box.x, y0 - r * ch, box.x + box.w, y0 - r * ch]);
    for (let c = 0; c <= 7; c++) grid.push([box.x + c * cw, y0, box.x + c * cw, y0 - weeks.length * ch]);
    strokeSegs(page, grid, RULE, 0.6);
  }
}

export async function calendarPdf(o: CalendarOptions): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  doc.setCreator("FormaKnot by IWNOTS");
  const fonts = { reg: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  const m = mm(12);
  const months = Math.max(1, Math.min(o.months, 24));
  const at = (k: number) => ({ year: o.year + Math.floor((o.month + k) / 12), month: (o.month + k) % 12 });

  if (o.kind === "month") {
    const { w, h } = paperDims(o.paper, "landscape");
    for (let k = 0; k < months; k++) {
      const page = doc.addPage([w, h]);
      const { year, month } = at(k);
      monthBlock(page, fonts, o, year, month, { x: m, y: m, w: w - 2 * m, h: h - 2 * m }, false);
    }
  } else if (o.kind === "year") {
    const { w, h } = paperDims(o.paper, "portrait");
    const page = doc.addPage([w, h]);
    const titleSize = 34;
    page.drawText(o.title || String(o.year), { x: m, y: h - m - titleSize, size: titleSize, font: fonts.bold, color: o.accent });
    const cols = 3;
    const rows = 4;
    const gx = mm(8);
    const gy = mm(6);
    const areaTop = h - m - titleSize * 1.6;
    const bw = (w - 2 * m - (cols - 1) * gx) / cols;
    const bh = (areaTop - m - (rows - 1) * gy) / rows;
    for (let k = 0; k < 12; k++) {
      const { year, month } = at(k);
      const c = k % cols;
      const r = Math.floor(k / cols);
      monthBlock(page, fonts, o, year, month, { x: m + c * (bw + gx), y: areaTop - (r + 1) * bh - r * gy, w: bw, h: bh }, true);
    }
  } else if (o.kind === "weekly") {
    const { w, h } = paperDims(o.paper, "portrait");
    const first = new Date(o.year, o.month, 1);
    first.setDate(first.getDate() - ((first.getDay() - o.weekStart + 7) % 7));
    const fmt = new Intl.DateTimeFormat(o.locale === "id" ? "id-ID" : "en-GB", { weekday: "long", day: "numeric", month: "short" });
    for (let wk = 0; wk < Math.max(1, Math.min(o.rows, 60)); wk++) {
      const page = doc.addPage([w, h]);
      const start = new Date(first);
      start.setDate(first.getDate() + wk * 7);
      const head = `${o.locale === "id" ? "Minggu mulai" : "Week of"} ${new Intl.DateTimeFormat(o.locale === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "long", year: "numeric" }).format(start)}`;
      page.drawText(head, { x: m, y: h - m - 20, size: 20, font: fonts.bold, color: o.accent });
      const top = h - m - 34;
      const bw = (w - 2 * m - mm(5)) / 2;
      const bh = (top - m - 3 * mm(4)) / 4;
      for (let i = 0; i < 8; i++) {
        const c = i % 2;
        const r = Math.floor(i / 2);
        const x = m + c * (bw + mm(5));
        const y = top - (r + 1) * bh - r * mm(4);
        page.drawRectangle({ x, y, width: bw, height: bh, borderColor: RULE, borderWidth: 0.6 });
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const label = i < 7 ? fmt.format(d) : o.locale === "id" ? "Catatan" : "Notes";
        page.drawText(label, { x: x + mm(2.5), y: y + bh - mm(6), size: 10.5, font: fonts.bold, color: i < 7 && d.getDay() === 0 ? SUNDAY : INK });
        const lines: Seg[] = [];
        for (let ly = y + bh - mm(9) - mm(7); ly > y + mm(3); ly -= mm(7)) lines.push([x + mm(2.5), ly, x + bw - mm(2.5), ly]);
        strokeSegs(page, lines, lighten(RULE, 0.4), 0.4);
      }
    }
  } else if (o.kind === "habit") {
    const { w, h } = paperDims(o.paper, "landscape");
    for (let k = 0; k < months; k++) {
      const page = doc.addPage([w, h]);
      const { year, month } = at(k);
      const days = new Date(year, month + 1, 0).getDate();
      const title = `${o.title || (o.locale === "id" ? "Pelacak kebiasaan" : "Habit tracker")} · ${monthName(o.locale, month)} ${year}`;
      page.drawText(title, { x: m, y: h - m - 18, size: 18, font: fonts.bold, color: o.accent });
      const items = o.items.length ? o.items : Array.from({ length: Math.max(1, Math.min(o.rows, 30)) }, () => "");
      const nameW = mm(50);
      const top = h - m - 34;
      const cw = (w - 2 * m - nameW) / days;
      const rh = Math.min(mm(9), (top - m - mm(7)) / items.length);
      const grid: Seg[] = [];
      for (let d = 1; d <= days; d++) {
        const label = String(d);
        const size = Math.min(8, cw * 0.55);
        const tw = fonts.reg.widthOfTextAtSize(label, size);
        const sunday = new Date(year, month, d).getDay() === 0;
        page.drawText(label, { x: m + nameW + (d - 1) * cw + (cw - tw) / 2, y: top - mm(5), size, font: sunday ? fonts.bold : fonts.reg, color: sunday ? SUNDAY : INK });
      }
      const gridTop = top - mm(7);
      items.forEach((name, i) => {
        if (name) page.drawText(name.slice(0, 40), { x: m + mm(1.5), y: gridTop - (i + 1) * rh + (rh - 9) / 2 + 1, size: fitText(fonts.reg, name.slice(0, 40), 9.5, nameW - mm(3)), font: fonts.reg, color: INK });
      });
      for (let r = 0; r <= items.length; r++) grid.push([m, gridTop - r * rh, w - m, gridTop - r * rh]);
      for (let d = 0; d <= days; d++) grid.push([m + nameW + d * cw, gridTop, m + nameW + d * cw, gridTop - items.length * rh]);
      grid.push([m, gridTop, m, gridTop - items.length * rh]);
      strokeSegs(page, grid, RULE, 0.5);
    }
  } else {
    const { w, h } = paperDims(o.paper, "portrait");
    const page = doc.addPage([w, h]);
    page.drawText(o.title || (o.locale === "id" ? "Daftar periksa" : "Checklist"), { x: m, y: h - m - 22, size: 22, font: fonts.bold, color: o.accent });
    const n = Math.max(o.items.length, Math.min(o.rows, 40));
    const top = h - m - 40;
    const rh = Math.min(mm(10), (top - m) / n);
    const lines: Seg[] = [];
    for (let i = 0; i < n; i++) {
      const y = top - (i + 1) * rh;
      const box = Math.min(mm(4.5), rh * 0.55);
      page.drawRectangle({ x: m, y: y + (rh - box) / 2, width: box, height: box, borderColor: INK, borderWidth: 0.8 });
      const item = o.items[i];
      if (item) page.drawText(item.slice(0, 90), { x: m + box + mm(3), y: y + (rh - 10) / 2 + 1.5, size: fitText(fonts.reg, item.slice(0, 90), 11, w - 2 * m - box - mm(4)), font: fonts.reg, color: INK });
      lines.push([m + box + mm(3), y + mm(1), w - m, y + mm(1)]);
    }
    strokeSegs(page, lines, lighten(RULE, 0.3), 0.4);
  }
  doc.setTitle(o.title || `${o.kind} ${o.year}`);
  return doc;
}

/* ------------------------------------------------------------------ label sheets */
export interface LabelTemplate {
  id: string;
  label: string;
  paper: string;
  cols: number;
  rows: number;
  /** Label size and layout, mm. */
  w: number;
  h: number;
  left: number;
  top: number;
  gapX: number;
  gapY: number;
  round?: number;
}

const IN = 25.4;
export const LABEL_TEMPLATES: LabelTemplate[] = [
  { id: "a4-21", label: "A4 · 21 labels 63.5×38.1 (L7160)", paper: "A4", cols: 3, rows: 7, w: 63.5, h: 38.1, left: 7.2, top: 15.15, gapX: 2.5, gapY: 0, round: 2 },
  { id: "a4-24", label: "A4 · 24 labels 63.5×33.9 (L7159)", paper: "A4", cols: 3, rows: 8, w: 63.5, h: 33.9, left: 7.2, top: 12.9, gapX: 2.5, gapY: 0, round: 2 },
  { id: "a4-14", label: "A4 · 14 labels 99.1×38.1 (L7163)", paper: "A4", cols: 2, rows: 7, w: 99.1, h: 38.1, left: 4.65, top: 15.15, gapX: 2.5, gapY: 0, round: 2 },
  { id: "a4-8", label: "A4 · 8 labels 99.1×67.7 (L7165)", paper: "A4", cols: 2, rows: 4, w: 99.1, h: 67.7, left: 4.65, top: 13.1, gapX: 2.5, gapY: 0, round: 2 },
  { id: "a4-65", label: "A4 · 65 labels 38.1×21.2 (L7651)", paper: "A4", cols: 5, rows: 13, w: 38.1, h: 21.2, left: 4.7, top: 10.7, gapX: 2.5, gapY: 0, round: 1 },
  { id: "letter-30", label: "Letter · 30 labels 1×2⅝ in (5160)", paper: "Letter", cols: 3, rows: 10, w: 2.625 * IN, h: 1 * IN, left: 0.1875 * IN, top: 0.5 * IN, gapX: 0.125 * IN, gapY: 0, round: 1.5 },
  { id: "letter-10", label: "Letter · 10 labels 2×4 in (5163)", paper: "Letter", cols: 2, rows: 5, w: 4 * IN, h: 2 * IN, left: 0.15625 * IN, top: 0.5 * IN, gapX: 0.1875 * IN, gapY: 0, round: 1.5 },
  { id: "a4-badge-8", label: "A4 · 8 name badges 90×54", paper: "A4", cols: 2, rows: 5, w: 90, h: 54, left: 13.5, top: 13.5, gapX: 3, gapY: 0 },
];

export interface LabelOptions {
  template: LabelTemplate;
  /** One entry per label; lines separated by \n. */
  labels: string[];
  /** 1-based slot to start on, to reuse a part-used sheet. */
  startAt: number;
  maxSize: number;
  align: "left" | "center";
  bold: boolean;
  outline: boolean;
}

/** Slot rectangles (pt, y-up) for a template in reading order. */
export function labelSlots(t: LabelTemplate) {
  const { w: W, h: H } = paperDims(t.paper, "portrait");
  const slots: { x: number; y: number; w: number; h: number }[] = [];
  for (let r = 0; r < t.rows; r++)
    for (let c = 0; c < t.cols; c++)
      slots.push({ x: mm(t.left + c * (t.w + t.gapX)), y: H - mm(t.top + (r + 1) * t.h + r * t.gapY), w: mm(t.w), h: mm(t.h) });
  return { W, H, slots };
}

/** Lines of text set inside a box: shrink to fit, centred vertically. */
export function drawTextBlock(
  page: PDFPage,
  font: PDFFont,
  text: string,
  box: { x: number; y: number; w: number; h: number },
  o: { maxSize: number; align: "left" | "center" | "right"; color?: RGB; pad?: number }
) {
  const pad = o.pad ?? mm(3);
  const lines = text.split("\n").map((l) => l.trimEnd());
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  if (!lines.length) return;
  const maxW = box.w - 2 * pad;
  let size = o.maxSize;
  const widest = () => Math.max(...lines.map((l) => font.widthOfTextAtSize(l, size)));
  while (size > 4 && (widest() > maxW || lines.length * size * 1.2 > box.h - 2 * pad)) size -= 0.25;
  const lead = size * 1.2;
  let y = box.y + (box.h + lines.length * lead) / 2 - size;
  for (const l of lines) {
    const tw = font.widthOfTextAtSize(l, size);
    const x = o.align === "center" ? box.x + (box.w - tw) / 2 : o.align === "right" ? box.x + box.w - pad - tw : box.x + pad;
    page.drawText(l, { x, y, size, font, color: o.color ?? INK });
    y -= lead;
  }
}

export async function labelsPdf(o: LabelOptions, clean: (font: PDFFont, s: string) => string): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Labels · ${o.template.label}`);
  doc.setCreator("FormaKnot by IWNOTS");
  const font = await doc.embedFont(o.bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
  const { W, H, slots } = labelSlots(o.template);
  const skip = Math.max(0, Math.min(Math.round(o.startAt) - 1, slots.length - 1));
  const queue = [...Array(skip).fill(null), ...o.labels];
  for (let i = 0; i < queue.length; i += slots.length) {
    const page = doc.addPage([W, H]);
    slots.forEach((box, k) => {
      const text = queue[i + k];
      if (o.outline && (text !== undefined || i === 0))
        page.drawRectangle({ x: box.x, y: box.y, width: box.w, height: box.h, borderColor: RULE, borderWidth: 0.3, borderDashArray: [2, 2] });
      if (text) drawTextBlock(page, font, clean(font, text), box, { maxSize: o.maxSize, align: o.align });
    });
  }
  if (!doc.getPageCount()) doc.addPage([W, H]);
  return doc;
}

/* ------------------------------------------------------------------ envelopes */
export const ENVELOPES: Record<string, { label: string; w: number; h: number }> = {
  DL: { label: "DL 220×110", w: 220, h: 110 },
  C5: { label: "C5 229×162", w: 229, h: 162 },
  C6: { label: "C6 162×114", w: 162, h: 114 },
  C4: { label: "C4 324×229", w: 324, h: 229 },
  "10": { label: "#10 9½×4⅛ in", w: 9.5 * IN, h: 4.125 * IN },
  "90": { label: "Amplop 90 · 230×105", w: 230, h: 105 },
};

export async function envelopesPdf(
  size: string,
  sender: string,
  recipients: string[],
  clean: (font: PDFFont, s: string) => string
): Promise<PDFDocument> {
  const e = ENVELOPES[size] ?? ENVELOPES.DL;
  const doc = await PDFDocument.create();
  doc.setTitle(`Envelopes ${e.label}`);
  doc.setCreator("FormaKnot by IWNOTS");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = mm(e.w);
  const H = mm(e.h);
  for (const to of recipients.length ? recipients : [""]) {
    const page = doc.addPage([W, H]);
    if (sender.trim()) drawTextBlock(page, font, clean(font, sender), { x: mm(8), y: H - mm(8) - H * 0.3, w: W * 0.45, h: H * 0.3 }, { maxSize: 9, align: "left", pad: 0 });
    if (to.trim()) {
      const [first, ...rest] = clean(font, to).split("\n");
      const box = { x: W * 0.42, y: H * 0.14, w: W * 0.54, h: H * 0.46 };
      // Recipient name in bold, the rest regular, as one left-aligned block.
      const size = Math.min(12, H / 14);
      const lead = size * 1.3;
      const lines = [first, ...rest].filter((l, i) => i === 0 || l.trim());
      let y = box.y + (box.h + lines.length * lead) / 2 - size;
      lines.forEach((l, i) => {
        const f = i === 0 ? bold : font;
        page.drawText(i === 0 ? clean(bold, l) : l, { x: box.x, y, size: fitText(f, l, size, box.w), font: f, color: INK });
        y -= lead;
      });
    }
  }
  return doc;
}

/* ------------------------------------------------------------------ barcodes & QR */
export interface CodeGeometry {
  /** Size in modules, y-down rects in module units. */
  w: number;
  h: number;
  rects: { x: number; y: number; w: number; h: number }[];
  /** Human-readable text lines in module units (y = baseline, y-down). */
  texts: { x: number; y: number; size: number; text: string; anchor: "start" | "middle" }[];
}

/** QR matrix → merged horizontal runs, with a 4-module quiet zone. */
export function qrGeometry(modules: { size: number; get: (r: number, c: number) => number | boolean }): CodeGeometry {
  const q = 4;
  const rects: CodeGeometry["rects"] = [];
  for (let r = 0; r < modules.size; r++) {
    let start = -1;
    for (let c = 0; c <= modules.size; c++) {
      const on = c < modules.size && Boolean(modules.get(r, c));
      if (on && start < 0) start = c;
      if (!on && start >= 0) {
        rects.push({ x: q + start, y: q + r, w: c - start, h: 1 });
        start = -1;
      }
    }
  }
  return { w: modules.size + 2 * q, h: modules.size + 2 * q, rects, texts: [] };
}

/** Bars from alternating widths (bar first) with a 10-module quiet zone. */
export function barsGeometry(widths: number[], height: number, text?: string): CodeGeometry {
  const q = 10;
  const rects: CodeGeometry["rects"] = [];
  let x = q;
  widths.forEach((wd, i) => {
    if (i % 2 === 0) rects.push({ x, y: 0, w: wd, h: height });
    x += wd;
  });
  const textSize = text ? Math.max(8, height * 0.18) : 0;
  return {
    w: x + q,
    h: height + (text ? textSize * 1.25 : 0),
    rects,
    texts: text ? [{ x: (x + q) / 2, y: height + textSize * 1.05, size: textSize, text, anchor: "middle" }] : [],
  };
}

/** EAN-13: guard bars run long, digits sit under each half, first digit outside on the left. */
export function eanGeometry(modules: string, digits: string, height: number): CodeGeometry {
  const q = 11;
  const guard = new Set([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]);
  const rects: CodeGeometry["rects"] = [];
  const size = height * 0.16;
  for (let i = 0; i < modules.length; i++) {
    if (modules[i] !== "1") continue;
    const long = guard.has(i);
    const prev = rects[rects.length - 1];
    if (prev && prev.x + prev.w === q + i && (prev.h > height) === long) prev.w += 1;
    else rects.push({ x: q + i, y: 0, w: 1, h: long ? height + size * 0.6 : height });
  }
  const base = height + size * 1.05;
  return {
    w: modules.length + q + 7,
    h: height + size * 1.25,
    rects,
    texts: [
      { x: q - 7, y: base, size, text: digits[0], anchor: "start" },
      { x: q + 3 + 21, y: base, size, text: digits.slice(1, 7), anchor: "middle" },
      { x: q + 50 + 21, y: base, size, text: digits.slice(7), anchor: "middle" },
    ],
  };
}

export function codeSvg(g: CodeGeometry, moduleMm: number, fg: string, bg: string): string {
  const s = moduleMm;
  const rects = g.rects.map((r) => `<rect x="${+(r.x * s).toFixed(3)}" y="${+(r.y * s).toFixed(3)}" width="${+(r.w * s).toFixed(3)}" height="${+(r.h * s).toFixed(3)}"/>`).join("");
  const texts = g.texts
    .map((t) => `<text x="${+(t.x * s).toFixed(3)}" y="${+(t.y * s).toFixed(3)}" font-size="${+(t.size * s).toFixed(3)}" text-anchor="${t.anchor}">${t.text.replace(/[<&>]/g, (c) => `&#${c.charCodeAt(0)};`)}</text>`)
    .join("");
  const W = +(g.w * s).toFixed(3);
  const H = +(g.h * s).toFixed(3);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${bg}"/><g fill="${fg}">${rects}</g><g fill="${fg}" font-family="Helvetica, Arial, sans-serif">${texts}</g></svg>`;
}

/** Draw a code with its top-left at (x, top) in PDF space. */
export function drawCode(page: PDFPage, font: PDFFont, g: CodeGeometry, x: number, top: number, modulePt: number, fg: RGB) {
  fillRects(
    page,
    g.rects.map((r) => ({ x: x + r.x * modulePt, y: top - (r.y + r.h) * modulePt, w: r.w * modulePt, h: r.h * modulePt })),
    fg
  );
  for (const t of g.texts) {
    const size = t.size * modulePt;
    const tw = font.widthOfTextAtSize(t.text, size);
    page.drawText(t.text, { x: x + t.x * modulePt - (t.anchor === "middle" ? tw / 2 : 0), y: top - t.y * modulePt, size, font, color: fg });
  }
}

/** Payloads people actually scan: Wi-Fi join, contact card, WhatsApp chat. */
export function wifiPayload(ssid: string, password: string, security: "WPA" | "WEP" | "nopass", hidden = false): string {
  const esc = (v: string) => v.replace(/([\\;,:"])/g, "\\$1");
  return `WIFI:T:${security};S:${esc(ssid)};${security === "nopass" ? "" : `P:${esc(password)};`}${hidden ? "H:true;" : ""};`;
}

export function vcardPayload(v: { name: string; phone?: string; email?: string; org?: string; url?: string }): string {
  const esc = (s: string) => s.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${esc(v.name)};;;;`, `FN:${esc(v.name)}`];
  if (v.org) lines.push(`ORG:${esc(v.org)}`);
  if (v.phone) lines.push(`TEL;TYPE=CELL:${v.phone.replace(/[^\d+]/g, "")}`);
  if (v.email) lines.push(`EMAIL:${esc(v.email)}`);
  if (v.url) lines.push(`URL:${v.url}`);
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

/** wa.me link; a leading 0 becomes the Indonesian country code 62. */
export function whatsappPayload(phone: string, message: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
