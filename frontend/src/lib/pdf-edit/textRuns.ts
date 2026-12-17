/**
 * Pure helpers for "edit existing PDF text" in PDF Studio.
 *
 * A text run is one line fragment of the original PDF, built from pdf.js
 * `getTextContent()` items. Geometry stays in PDF user space (points, origin
 * bottom-left, before any /Rotate), so edits can be applied straight onto the
 * source page with pdf-lib, before reordering or rotating pages.
 */

export type PdfFontFamily = "sans" | "serif" | "mono";

export interface PdfTextRun {
  /** Stable id: `${pageNum}:${index}` */
  id: string;
  /** 1-based page number in the ORIGINAL document */
  pageNum: number;
  text: string;
  /** Left edge of the run, PDF user space */
  x: number;
  /** Text baseline, PDF user space */
  baseline: number;
  /** Run width, PDF user space */
  width: number;
  fontSize: number;
  /** Ascent and descent as fractions of fontSize (descent is negative) */
  ascent: number;
  descent: number;
  family: PdfFontFamily;
  bold: boolean;
  italic: boolean;
}

export interface PdfTextEdit extends PdfTextRun {
  newText: string;
  newFontSize: number;
  colorHex: string;
  bgHex: string;
}

/** Shape of a pdf.js TextItem we rely on (avoids a hard type dependency). */
export interface RawTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
  hasEOL?: boolean;
}

export interface RawTextStyle {
  fontFamily?: string;
  ascent?: number;
  descent?: number;
}

export interface FontDescriptor {
  family: PdfFontFamily;
  bold: boolean;
  italic: boolean;
}

/**
 * Classify a font from its PostScript name (e.g. "ABCDEF+Arial-BoldMT") and the
 * generic CSS family pdf.js reports ("sans-serif" | "serif" | "monospace").
 */
export function classifyFont(fontName: string | undefined, cssFamily: string | undefined): FontDescriptor {
  const name = (fontName || "").replace(/^[A-Z]{6}\+/, "");
  const css = (cssFamily || "").toLowerCase();
  let family: PdfFontFamily = "sans";
  if (/courier|mono|consol|menlo|inconsolata/i.test(name) || css === "monospace") {
    family = "mono";
  } else if (
    /times|georgia|garamond|cambria|book|minion|palatino|serif(?!.*sans)/i.test(name) &&
    !/sans/i.test(name)
  ) {
    family = "serif";
  } else if (css === "serif" && !/sans|arial|helvetica|verdana|calibri|segoe|roboto/i.test(name)) {
    family = "serif";
  }
  return {
    family,
    bold: /bold|black|heavy|semibold|demi/i.test(name),
    italic: /italic|oblique/i.test(name),
  };
}

const UPRIGHT_EPS = 0.01;

/**
 * Turn pdf.js text items into editable line runs. Only upright, horizontal
 * text is returned; rotated or vertical text is skipped. Neighbouring items on
 * the same baseline with the same size and a small gap are merged, so a user
 * edits a whole line fragment rather than single glyph clusters.
 */
export function buildTextRuns(
  pageNum: number,
  items: RawTextItem[],
  styles: Record<string, RawTextStyle>,
  describeFont: (fontName: string, cssFamily: string | undefined) => FontDescriptor = (n, c) =>
    classifyFont(n, c)
): PdfTextRun[] {
  const runs: PdfTextRun[] = [];
  let current: (PdfTextRun & { fontName: string }) | null = null;

  const flush = () => {
    if (current && current.text.trim()) {
      const { fontName: _ignored, ...run } = current;
      void _ignored;
      runs.push({ ...run, text: run.text.replace(/\s+$/, ""), id: `${pageNum}:${runs.length}` });
    }
    current = null;
  };

  for (const item of items) {
    if (!item || typeof item.str !== "string" || !Array.isArray(item.transform)) continue;
    const [a, b, c, d, e, f] = item.transform;
    const upright = Math.abs(b) < UPRIGHT_EPS && Math.abs(c) < UPRIGHT_EPS && a > 0 && d > 0;
    if (!upright) {
      flush();
      continue;
    }
    const fontSize = Math.abs(d) || item.height || 0;
    if (fontSize <= 0) continue;

    if (!item.str) {
      if (item.hasEOL) flush();
      continue;
    }

    const cur = current as (PdfTextRun & { fontName: string }) | null;
    const sameLine =
      cur !== null &&
      Math.abs(cur.baseline - f) < fontSize * 0.3 &&
      Math.abs(cur.fontSize - fontSize) < 0.6 &&
      cur.fontName === item.fontName;
    const gap = cur ? e - (cur.x + cur.width) : 0;

    if (cur && sameLine && gap > -fontSize * 0.5 && gap < fontSize * 0.8) {
      const needsSpace =
        gap > fontSize * 0.15 && !/\s$/.test(cur.text) && !/^\s/.test(item.str);
      cur.text += (needsSpace ? " " : "") + item.str;
      cur.width = Math.max(cur.width, e + item.width - cur.x);
    } else {
      flush();
      if (!item.str.trim()) {
        if (item.hasEOL) flush();
        continue;
      }
      const style = styles[item.fontName] || {};
      const font = describeFont(item.fontName, style.fontFamily);
      const ascent = typeof style.ascent === "number" && style.ascent > 0 ? style.ascent : 0.8;
      const descent = typeof style.descent === "number" && style.descent < 0 ? style.descent : -0.2;
      current = {
        id: "",
        pageNum,
        text: item.str,
        x: e,
        baseline: f,
        width: item.width,
        fontSize,
        ascent,
        descent,
        family: font.family,
        bold: font.bold,
        italic: font.italic,
        fontName: item.fontName,
      };
    }
    if (item.hasEOL) flush();
  }
  flush();
  return runs;
}

/** Bounding box of a run in PDF user space: [x1, y1, x2, y2], bottom-left origin. */
export function runBox(run: Pick<PdfTextRun, "x" | "baseline" | "width" | "fontSize" | "ascent" | "descent">): [
  number,
  number,
  number,
  number,
] {
  return [
    run.x,
    run.baseline + run.descent * run.fontSize,
    run.x + run.width,
    run.baseline + run.ascent * run.fontSize,
  ];
}

/** Characters outside Latin-1 that the 14 standard PDF fonts (WinAnsi) still encode. */
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

/** Distinct characters the standard PDF fonts cannot draw (they get dropped on export). */
export function findUnsupportedChars(text: string): string[] {
  const bad = new Set<string>();
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    const ok =
      (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || WIN_ANSI_EXTRA.includes(ch);
    if (!ok) bad.add(ch);
  }
  return [...bad];
}

/** Keep only characters the target font can encode; others are dropped. */
export function sanitizeForCharset(text: string, supported: ReadonlySet<number>): string {
  let out = "";
  for (const ch of text.replace(/[\r\n\t]+/g, " ")) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined && supported.has(cp)) out += ch;
  }
  return out;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

export function hexToRgb01(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * Guess background (most common colour on the box border) and ink (inside
 * pixel that differs most from the background) from RGBA samples.
 */
export function pickBackgroundAndInk(
  borderRgba: ArrayLike<number>,
  innerRgba: ArrayLike<number>
): { bgHex: string; inkHex: string } {
  const counts = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < borderRgba.length; i += 4) {
    if (borderRgba[i + 3] < 16) continue;
    // Quantise to 16 levels per channel so anti-aliasing noise groups together.
    const r = borderRgba[i] & 0xf0;
    const g = borderRgba[i + 1] & 0xf0;
    const b = borderRgba[i + 2] & 0xf0;
    const key = `${r},${g},${b}`;
    const slot = counts.get(key);
    if (slot) {
      slot.n += 1;
      slot.r += borderRgba[i];
      slot.g += borderRgba[i + 1];
      slot.b += borderRgba[i + 2];
    } else {
      counts.set(key, { n: 1, r: borderRgba[i], g: borderRgba[i + 1], b: borderRgba[i + 2] });
    }
  }
  let bg = { r: 255, g: 255, b: 255 };
  let best = 0;
  for (const slot of counts.values()) {
    if (slot.n > best) {
      best = slot.n;
      bg = { r: slot.r / slot.n, g: slot.g / slot.n, b: slot.b / slot.n };
    }
  }

  let ink = { r: 0, g: 0, b: 0 };
  let maxDist = -1;
  for (let i = 0; i + 3 < innerRgba.length; i += 4) {
    if (innerRgba[i + 3] < 16) continue;
    const dr = innerRgba[i] - bg.r;
    const dg = innerRgba[i + 1] - bg.g;
    const db = innerRgba[i + 2] - bg.b;
    const dist = dr * dr + dg * dg + db * db;
    if (dist > maxDist) {
      maxDist = dist;
      ink = { r: innerRgba[i], g: innerRgba[i + 1], b: innerRgba[i + 2] };
    }
  }
  if (maxDist < 30 * 30) {
    // Nothing stands out: fall back to black or white, whichever contrasts.
    const lum = 0.299 * bg.r + 0.587 * bg.g + 0.114 * bg.b;
    ink = lum > 128 ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };
  }
  return { bgHex: rgbToHex(bg.r, bg.g, bg.b), inkHex: rgbToHex(ink.r, ink.g, ink.b) };
}

/** CSS font-family stack used to preview a run in the browser. */
export function cssFontStack(family: PdfFontFamily): string {
  if (family === "serif") return '"Times New Roman", Times, serif';
  if (family === "mono") return '"Courier New", Courier, monospace';
  return "Helvetica, Arial, sans-serif";
}
