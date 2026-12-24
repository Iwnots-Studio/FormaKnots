/**
 * Browser-only glue between pdf.js and the pure text-run helpers.
 * Everything here needs a live pdf.js document (and a canvas for sampling).
 */
import {
  buildTextRuns,
  classifyFont,
  pickBackgroundAndInk,
  runBox,
  type PdfTextRun,
  type RawTextItem,
  type RawTextStyle,
} from "./textRuns";

/* eslint-disable @typescript-eslint/no-explicit-any */
type PdfJsDoc = any;
type PdfJsPage = any;
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Where a run sits on the rendered page, for overlays. */
export interface RunDisplayGeometry {
  /** Centre of the run as a fraction of the rendered page width / height */
  cx: number;
  cy: number;
  /** Unrotated run size as a fraction of the rendered page WIDTH (keeps aspect) */
  w: number;
  h: number;
  /** Font size as a fraction of the rendered page width */
  fontSize: number;
  /** Clockwise rotation of the rendered page in degrees */
  rotation: number;
}

function fontPsName(page: PdfJsPage, fontName: string): { name?: string; bold?: boolean; italic?: boolean } {
  try {
    const objs = page.commonObjs;
    if (objs && typeof objs.has === "function" && objs.has(fontName)) {
      const font = objs.get(fontName);
      return { name: font?.name, bold: !!(font?.bold || font?.black), italic: !!font?.italic };
    }
  } catch {
    // Font not resolved yet: fall back to the generic family below.
  }
  return {};
}

export async function extractPageTextRuns(doc: PdfJsDoc, pageNum: number): Promise<PdfTextRun[]> {
  const page: PdfJsPage = await doc.getPage(pageNum);
  // Make sure fonts are resolved in commonObjs so bold/italic can be read.
  await page.getOperatorList().catch(() => undefined);
  const content = await page.getTextContent();
  const items = (content.items as RawTextItem[]).filter((it) => typeof it?.str === "string");
  const styles = (content.styles || {}) as Record<string, RawTextStyle>;
  return buildTextRuns(pageNum, items, styles, (fontName, cssFamily) => {
    const info = fontPsName(page, fontName);
    const base = classifyFont(info.name, cssFamily);
    return {
      family: base.family,
      bold: base.bold || !!info.bold,
      italic: base.italic || !!info.italic,
    };
  });
}

export async function getRunDisplayGeometry(
  doc: PdfJsDoc,
  pageNum: number,
  extraRotation: number,
  runs: PdfTextRun[]
): Promise<Record<string, RunDisplayGeometry>> {
  const page: PdfJsPage = await doc.getPage(pageNum);
  const rotation = (((page.rotate || 0) + extraRotation) % 360 + 360) % 360;
  const vp = page.getViewport({ scale: 1, rotation });
  const out: Record<string, RunDisplayGeometry> = {};
  for (const run of runs) {
    const [x1, y1, x2, y2] = runBox(run);
    const [ax, ay, bx, by] = vp.convertToViewportRectangle([x1, y1, x2, y2]);
    out[run.id] = {
      cx: (ax + bx) / 2 / vp.width,
      cy: (ay + by) / 2 / vp.height,
      w: (x2 - x1) / vp.width,
      h: (y2 - y1) / vp.width,
      fontSize: run.fontSize / vp.width,
      rotation,
    };
  }
  return out;
}

const SAMPLE_SCALE = 2;
const canvasCache = new WeakMap<object, Map<number, Promise<{ canvas: HTMLCanvasElement; vp: PdfJsPage }>>>();

function renderForSampling(doc: PdfJsDoc, pageNum: number) {
  let perDoc = canvasCache.get(doc);
  if (!perDoc) {
    perDoc = new Map();
    canvasCache.set(doc, perDoc);
  }
  let pending = perDoc.get(pageNum);
  if (!pending) {
    pending = (async () => {
      const page: PdfJsPage = await doc.getPage(pageNum);
      const vp = page.getViewport({ scale: SAMPLE_SCALE, rotation: 0 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas context unavailable.");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      return { canvas, vp };
    })();
    perDoc.set(pageNum, pending);
    pending.catch(() => perDoc?.delete(pageNum));
  }
  return pending;
}

/** Sample the page render to guess a run's background and text colour. */
export async function sampleRunColors(
  doc: PdfJsDoc,
  run: PdfTextRun
): Promise<{ bgHex: string; inkHex: string }> {
  try {
    const { canvas, vp } = await renderForSampling(doc, run.pageNum);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no ctx");
    const [ax, ay, bx, by] = vp.convertToViewportRectangle(runBox(run));
    const left = Math.max(0, Math.floor(Math.min(ax, bx)));
    const top = Math.max(0, Math.floor(Math.min(ay, by)));
    const right = Math.min(canvas.width, Math.ceil(Math.max(ax, bx)));
    const bottom = Math.min(canvas.height, Math.ceil(Math.max(ay, by)));
    const ring = 3;
    const oLeft = Math.max(0, left - ring);
    const oTop = Math.max(0, top - ring);
    const oW = Math.max(1, Math.min(canvas.width, right + ring) - oLeft);
    const oH = Math.max(1, Math.min(canvas.height, bottom + ring) - oTop);
    const data = ctx.getImageData(oLeft, oTop, oW, oH).data;

    const border: number[] = [];
    const inner: number[] = [];
    for (let y = 0; y < oH; y++) {
      for (let x = 0; x < oW; x++) {
        const gx = oLeft + x;
        const gy = oTop + y;
        const i = (y * oW + x) * 4;
        const inside = gx >= left && gx < right && gy >= top && gy < bottom;
        const target = inside ? inner : border;
        target.push(data[i], data[i + 1], data[i + 2], data[i + 3]);
      }
    }
    return pickBackgroundAndInk(border, inner);
  } catch {
    return { bgHex: "#FFFFFF", inkHex: "#000000" };
  }
}

export function clearSamplingCache(doc: PdfJsDoc): void {
  if (doc) canvasCache.delete(doc);
}
