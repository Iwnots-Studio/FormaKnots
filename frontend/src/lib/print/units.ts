/** Print units and paper sizes. PDF user space is 1/72 inch (pt). */

export type Unit = "mm" | "pt" | "in" | "cm";

export const PT_PER: Record<Unit, number> = {
  pt: 1,
  in: 72,
  mm: 72 / 25.4,
  cm: 720 / 25.4,
};

export const toPt = (value: number, unit: Unit): number => value * PT_PER[unit];
export const fromPt = (pt: number, unit: Unit): number => pt / PT_PER[unit];
export const mm = (value: number): number => toPt(value, "mm");

/** Round for display, dropping trailing zeros (12.50 -> 12.5). */
export function fmt(value: number, decimals = 2): string {
  return Number(value.toFixed(decimals)).toString();
}

export interface PaperSize {
  id: string;
  label: string;
  /** Portrait width/height in pt. */
  w: number;
  h: number;
}

const p = (id: string, wMm: number, hMm: number, label = id): PaperSize => ({ id, label, w: mm(wMm), h: mm(hMm) });
const pIn = (id: string, wIn: number, hIn: number, label = id): PaperSize => ({ id, label, w: wIn * 72, h: hIn * 72 });

export const PAPER_SIZES: PaperSize[] = [
  p("A0", 841, 1189),
  p("A1", 594, 841),
  p("A2", 420, 594),
  p("A3", 297, 420),
  p("A4", 210, 297),
  p("A5", 148, 210),
  p("A6", 105, 148),
  p("B3", 353, 500),
  p("B4", 250, 353),
  p("B5", 176, 250),
  p("SRA3", 320, 450),
  p("A3+", 320, 480, "A3+ (32×48 cm, digital print)"),
  p("SRA4", 225, 320),
  p("F4", 215, 330, "F4 / Folio"),
  pIn("Letter", 8.5, 11),
  pIn("Legal", 8.5, 14),
  pIn("Tabloid", 11, 17),
  pIn("13x19", 13, 19, "13×19 (Super B)"),
  p("DL", 99, 210, "DL (99×210)"),
  pIn("3R", 3.5, 5, "3R photo (3.5×5 in)"),
  pIn("4R", 4, 6, "4R photo (4×6 in)"),
  pIn("5R", 5, 7, "5R photo (5×7 in)"),
  p("Card", 85, 55, "Business card 85×55"),
  pIn("CardUS", 3.5, 2, "Business card 3.5×2 in"),
];

export function getPaper(id: string): PaperSize | undefined {
  return PAPER_SIZES.find((s) => s.id.toLowerCase() === id.toLowerCase());
}

/** Paper dimensions in pt with orientation applied. */
export function paperDims(id: string, orientation: "portrait" | "landscape" = "portrait"): { w: number; h: number } {
  const s = getPaper(id) ?? getPaper("A4")!;
  const [a, b] = [Math.min(s.w, s.h), Math.max(s.w, s.h)];
  return orientation === "landscape" ? { w: b, h: a } : { w: a, h: b };
}

/**
 * Parse a field entry like "210/3", "12mm", "1in + 3" into a value in `unit`.
 * Only digits, operators, parentheses and unit suffixes are accepted (no eval of arbitrary code).
 */
export function parseLength(input: string, unit: Unit): number | null {
  const src = input.trim().toLowerCase();
  if (!src) return null;
  const withUnits = src.replace(/(\d*\.?\d+)\s*(mm|cm|pt|in)\b/g, (_, n: string, u: Unit) => String(fromPt(toPt(Number(n), u), unit)));
  const tokens = withUnits.match(/\d*\.?\d+(?:e[+-]?\d+)?|[+\-*/()]|\S/g) ?? [];
  let i = 0;
  // Recursive descent: expr = term (+|- term)*, term = factor (*|/ factor)*, factor = num | -factor | (expr)
  const factor = (): number => {
    const t = tokens[i++];
    if (t === "-") return -factor();
    if (t === "(") {
      const v = expr();
      if (tokens[i++] !== ")") throw new Error("paren");
      return v;
    }
    const n = Number(t);
    if (t === undefined || Number.isNaN(n)) throw new Error("num");
    return n;
  };
  const term = (): number => {
    let v = factor();
    while (tokens[i] === "*" || tokens[i] === "/") v = tokens[i++] === "*" ? v * factor() : v / factor();
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (tokens[i] === "+" || tokens[i] === "-") v = tokens[i++] === "+" ? v + term() : v - term();
    return v;
  };
  try {
    const value = expr();
    return i === tokens.length && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}
