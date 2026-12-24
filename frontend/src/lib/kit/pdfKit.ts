/** Shared pdf-lib helpers for kit tools. Coordinates are PDF points, y-up. */
import { PDFDocument, degrees, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { parsePageRangeClient } from "@/lib/client-engines/pdfClient";
import { KitError, type Position9 } from "./types";

export async function loadPdf(file: File | Blob, name = "file"): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt/i.test(msg)) throw new KitError(`${name} is password-protected. Unlock it first.`);
    throw new KitError(`${name} is not a readable PDF.`);
  }
}

export async function pdfBlob(doc: PDFDocument): Promise<Blob> {
  const bytes = await doc.save();
  return new Blob([bytes.slice().buffer], { type: "application/pdf" });
}

export const stem = (name: string) => name.replace(/\.[^.]+$/, "");

/** "all", "odd", "even", "first", "last", or "1-3, 5" (1-based) -> 0-based indices. */
export function pageIndices(spec: string, total: number): number[] {
  const s = spec.trim().toLowerCase();
  if (!s || s === "all") return Array.from({ length: total }, (_, i) => i);
  if (s === "odd") return Array.from({ length: total }, (_, i) => i).filter((i) => i % 2 === 0);
  if (s === "even") return Array.from({ length: total }, (_, i) => i).filter((i) => i % 2 === 1);
  if (s === "first") return total ? [0] : [];
  if (s === "last") return total ? [total - 1] : [];
  try {
    return parsePageRangeClient(s, total);
  } catch (err) {
    throw new KitError(err instanceof Error ? err.message : "Invalid page range.");
  }
}

export function hexColor(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const v = m ? parseInt(m[1], 16) : 0;
  return rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255);
}

/**
 * The page as the reader sees it: displayed width/height plus a mapping from displayed
 * coordinates (y-up, origin at the displayed bottom-left of the crop box) to PDF space.
 * Text drawn with `angle` reads upright whatever the page's /Rotate.
 */
export function displayedFrame(page: PDFPage) {
  const crop = page.getCropBox();
  const rot = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const cw = crop.width;
  const ch = crop.height;
  const turned = rot === 90 || rot === 270;
  const toPdf = (X: number, Y: number) => {
    let u = X;
    let v = Y;
    if (rot === 90) [u, v] = [cw - Y, X];
    else if (rot === 180) [u, v] = [cw - X, ch - Y];
    else if (rot === 270) [u, v] = [Y, ch - X];
    return { x: crop.x + u, y: crop.y + v };
  };
  return { w: turned ? ch : cw, h: turned ? cw : ch, rot, toPdf, angle: rot };
}

/** Lower-left corner of a box (bw × bh) anchored at a 9-point position inside w × h with a margin. */
export function anchorBox(pos: Position9, w: number, h: number, bw: number, bh: number, margin: number) {
  const col = pos[1] === "l" ? 0 : pos[1] === "c" ? 1 : 2;
  const row = pos[0] === "t" ? 0 : pos[0] === "m" ? 1 : 2;
  const x = col === 0 ? margin : col === 1 ? (w - bw) / 2 : w - margin - bw;
  const y = row === 0 ? h - margin - bh : row === 1 ? (h - bh) / 2 : margin;
  return { x, y };
}

/** Draw single-line text at displayed coordinates (baseline-left), upright on rotated pages. */
export function drawUpright(
  page: PDFPage,
  text: string,
  opts: { x: number; y: number; size: number; font: PDFFont; color: RGB; opacity?: number; extraAngle?: number }
) {
  const f = displayedFrame(page);
  const p = f.toPdf(opts.x, opts.y);
  page.drawText(text, {
    x: p.x,
    y: p.y,
    size: opts.size,
    font: opts.font,
    color: opts.color,
    opacity: opts.opacity,
    rotate: degrees(f.angle + (opts.extraAngle ?? 0)),
  });
}

/** Characters the standard fonts cannot encode become '?', so drawing never throws mid-file. */
export function encodable(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of text) {
    if (ch === "\n") {
      out += ch;
      continue;
    }
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += "?";
    }
  }
  return out;
}

export function fillTokens(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
