/**
 * Browser renderer for print plans (pdf-lib). Source pages are embedded as clipped
 * Form XObjects, so bleed, tiles and creep are all just source rectangles.
 */
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames,
  StandardFonts,
  appendBezierCurve,
  closePath,
  cmyk,
  degrees,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  setLineWidth,
  stroke,
  type PDFPage,
  type PDFRef,
} from "pdf-lib";
import type { Mark, Plan, PrintSpec, Rect, Rotation, SrcPage } from "./plan";
import { mm } from "./units";
import { combineDocs, type CombineOptions, type PageFrame } from "./extras";

const REGISTRATION = cmyk(1, 1, 1, 1);

export interface PreparedSources {
  doc: PDFDocument;
  bytes: Uint8Array;
  pages: SrcPage[];
  names: string[];
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const pageRotation = (page: PDFPage): Rotation => ((((page.getRotation().angle % 360) + 360) % 360) as Rotation);
const boxOf = (b: { x: number; y: number; width: number; height: number }): Box => ({ x: b.x, y: b.y, w: b.width, h: b.height });

/** Map a rect from unrotated page space (relative to crop) to displayed space, and back. */
export function toDisplayed(r: Rect, rot: Rotation, cw: number, ch: number): Rect {
  switch (rot) {
    case 90:
      return { x: r.y, y: cw - r.x - r.w, w: r.h, h: r.w };
    case 180:
      return { x: cw - r.x - r.w, y: ch - r.y - r.h, w: r.w, h: r.h };
    case 270:
      return { x: ch - r.y - r.h, y: r.x, w: r.h, h: r.w };
    default:
      return r;
  }
}

export function toUnrotated(r: Rect, rot: Rotation, cw: number, ch: number): Rect {
  switch (rot) {
    case 90:
      return { x: cw - r.y - r.h, y: r.x, w: r.h, h: r.w };
    case 180:
      return { x: cw - r.x - r.w, y: ch - r.y - r.h, w: r.w, h: r.h };
    case 270:
      return { x: r.y, y: ch - r.x - r.w, w: r.h, h: r.w };
    default:
      return r;
  }
}

/**
 * Where to put the drawing origin so content (unrotated size w×h, already scaled) rotated
 * clockwise by `r` lands exactly on `dest`. pdf-lib (and SVG in a y-up frame) rotate
 * counter-clockwise about the origin, so the caller passes rotate = -r.
 */
export function rotatedOrigin(dest: Rect, r: Rotation): { x: number; y: number } {
  switch (r) {
    case 90:
      return { x: dest.x, y: dest.y + dest.h };
    case 180:
      return { x: dest.x + dest.w, y: dest.y + dest.h };
    case 270:
      return { x: dest.x + dest.w, y: dest.y };
    default:
      return { x: dest.x, y: dest.y };
  }
}

interface PageGeom {
  rot: Rotation;
  crop: Box;
  trimInCrop: Rect; // unrotated, relative to crop lower-left
}

function geometry(page: PDFPage): PageGeom {
  const crop = boxOf(page.getCropBox());
  const trim = boxOf(page.getTrimBox());
  return { rot: pageRotation(page), crop, trimInCrop: { x: trim.x - crop.x, y: trim.y - crop.y, w: trim.w, h: trim.h } };
}

function describe(page: PDFPage): SrcPage {
  const g = geometry(page);
  const media = boxOf(page.getMediaBox());
  const bleedBox = boxOf(page.getBleedBox());
  const t = g.trimInCrop;
  // Bleed actually present: the smaller of BleedBox and MediaBox extent past the trim.
  const ax = g.crop.x + t.x;
  const ay = g.crop.y + t.y;
  const outer = {
    l: Math.min(ax - media.x, ax - bleedBox.x),
    b: Math.min(ay - media.y, ay - bleedBox.y),
    r: Math.min(media.x + media.w - (ax + t.w), bleedBox.x + bleedBox.w - (ax + t.w)),
    t: Math.min(media.y + media.h - (ay + t.h), bleedBox.y + bleedBox.h - (ay + t.h)),
  };
  const d = toDisplayed(t, g.rot, g.crop.w, g.crop.h);
  return { w: d.w, h: d.h, bleed: Math.max(0, Math.min(outer.l, outer.b, outer.r, outer.t)) };
}

/** Combine the files in order and (optionally) synthesise bleed by mirroring or stretching edges. */
export async function prepareSources(
  files: { name: string; bytes: ArrayBuffer | Uint8Array }[],
  spec: Pick<PrintSpec, "bleed">,
  combine?: CombineOptions
): Promise<PreparedSources> {
  const docs: PDFDocument[] = [];
  const names: string[] = [];
  for (const f of files) {
    const doc = await PDFDocument.load(f.bytes, { ignoreEncryption: true });
    docs.push(doc);
    for (let i = 0; i < doc.getPageCount(); i++) names.push(`${f.name} p${i + 1}`);
  }
  let doc: PDFDocument;
  const needsCombine = combine && (combine.mode === "collate" || combine.blankBetween || combine.padTo > 1);
  if (needsCombine) doc = await combineDocs(docs, combine);
  else if (docs.length === 1) doc = docs[0];
  else {
    doc = await PDFDocument.create();
    for (const d of docs) for (const p of await doc.copyPages(d, d.getPageIndices())) doc.addPage(p);
  }

  const bleed = mm(spec.bleed.mm);
  if (bleed > 0 && spec.bleed.generate !== "none") doc = await synthesiseBleed(doc, bleed, spec.bleed.generate);

  const bytes = await doc.save();
  const reloaded = await PDFDocument.load(bytes);
  return { doc: reloaded, bytes, pages: reloaded.getPages().map(describe), names };
}

async function synthesiseBleed(src: PDFDocument, b: number, mode: "mirror" | "stretch"): Promise<PDFDocument> {
  const out = await PDFDocument.create();
  for (const page of src.getPages()) {
    const g = geometry(page);
    const t = { x: g.crop.x + g.trimInCrop.x, y: g.crop.y + g.trimInCrop.y, w: g.trimInCrop.w, h: g.trimInCrop.h };
    const W = t.w + 2 * b;
    const H = t.h + 2 * b;
    const np = out.addPage([W, H]);
    const region = async (x: number, y: number, w: number, h: number) =>
      out.embedPage(page, { left: x, bottom: y, right: x + w, top: y + h });

    if (mode === "stretch") {
      const s = Math.max(W / t.w, H / t.h);
      const e = await region(t.x, t.y, t.w, t.h);
      np.drawPage(e, { x: (W - t.w * s) / 2, y: (H - t.h * s) / 2, xScale: s, yScale: s });
    } else {
      // Edge strips and corners mirrored outward across the trim line, tucked `e` under
      // the page so viewers show no hairline seam; the page itself is drawn last on top.
      const e = 0.5;
      const L = await region(t.x, t.y, b, t.h);
      const R = await region(t.x + t.w - b, t.y, b, t.h);
      const B = await region(t.x, t.y, t.w, b);
      const T = await region(t.x, t.y + t.h - b, t.w, b);
      np.drawPage(L, { x: b + e, y: b, xScale: -1 });
      np.drawPage(R, { x: W - e, y: b, xScale: -1 });
      np.drawPage(B, { x: b, y: b + e, yScale: -1 });
      np.drawPage(T, { x: b, y: H - e, yScale: -1 });
      const corner = async (x: number, y: number, dx: number, dy: number) =>
        np.drawPage(await region(x, y, b, b), { x: dx, y: dy, xScale: -1, yScale: -1 });
      await corner(t.x, t.y, b + e, b + e);
      await corner(t.x + t.w - b, t.y, W - e, b + e);
      await corner(t.x, t.y + t.h - b, b + e, H - e);
      await corner(t.x + t.w - b, t.y + t.h - b, W - e, H - e);
      np.drawPage(await region(t.x, t.y, t.w, t.h), { x: b, y: b });
    }
    np.setRotation(degrees(g.rot));
    np.setTrimBox(b, b, t.w, t.h);
    np.setBleedBox(0, 0, W, H);
  }
  return out;
}

/** Displayed crop frame + trim offset per page, for positioning preview thumbnails. */
export function pageFrames(doc: PDFDocument): PageFrame[] {
  return doc.getPages().map((page) => {
    const g = geometry(page);
    const turned = g.rot === 90 || g.rot === 270;
    const t = toDisplayed(g.trimInCrop, g.rot, g.crop.w, g.crop.h);
    return { cropW: turned ? g.crop.h : g.crop.w, cropH: turned ? g.crop.w : g.crop.h, trimX: t.x, trimY: t.y };
  });
}

/** Path operators for a die-cut shape (rect, rounded rect, ellipse). */
function cutPath(m: Extract<Mark, { kind: "cut" }>) {
  const { x, y, w, h } = m;
  const K = 0.5523;
  if (m.shape === "ellipse") {
    const rx = w / 2;
    const ry = h / 2;
    const cx = x + rx;
    const cy = y + ry;
    return [
      moveTo(cx + rx, cy),
      appendBezierCurve(cx + rx, cy + ry * K, cx + rx * K, cy + ry, cx, cy + ry),
      appendBezierCurve(cx - rx * K, cy + ry, cx - rx, cy + ry * K, cx - rx, cy),
      appendBezierCurve(cx - rx, cy - ry * K, cx - rx * K, cy - ry, cx, cy - ry),
      appendBezierCurve(cx + rx * K, cy - ry, cx + rx, cy - ry * K, cx + rx, cy),
      closePath(),
    ];
  }
  const r = m.shape === "rounded" ? Math.min(m.r, w / 2, h / 2) : 0;
  const c = r * K;
  return [
    moveTo(x + r, y),
    lineTo(x + w - r, y),
    ...(r ? [appendBezierCurve(x + w - r + c, y, x + w, y + r - c, x + w, y + r)] : []),
    lineTo(x + w, y + h - r),
    ...(r ? [appendBezierCurve(x + w, y + h - r + c, x + w - r + c, y + h, x + w - r, y + h)] : []),
    lineTo(x + r, y + h),
    ...(r ? [appendBezierCurve(x + r - c, y + h, x, y + h - r + c, x, y + h - r)] : []),
    lineTo(x, y + r),
    ...(r ? [appendBezierCurve(x, y + r - c, x + r - c, y, x + r, y)] : []),
    closePath(),
  ];
}

/** Render a plan to PDF bytes. */
export async function renderPlan(plan: Plan, src: PDFDocument, meta?: { title?: string }): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  out.setTitle(meta?.title ?? "FormaKnot imposition");
  out.setProducer("FormaKnot Print Studio");
  out.setCreator("FormaKnot by IWNOTS");
  const font = await out.embedFont(StandardFonts.Helvetica);
  const srcPages = src.getPages();
  const geoms = srcPages.map(geometry);
  // "CutContour" spot colour (magenta alternate) that cutting plotters and RIPs recognise.
  let cutCs: PDFRef | null = null;
  const cutColorspace = () =>
    (cutCs ??= out.context.register(
      out.context.obj([
        PDFName.of("Separation"),
        PDFName.of("CutContour"),
        PDFName.of("DeviceCMYK"),
        out.context.obj({ FunctionType: 2, Domain: [0, 1], C0: [0, 0, 0, 0], C1: [0, 1, 0, 0], N: 1 }),
      ])
    ));

  for (const sheet of plan.sheets) {
    const page = out.addPage([sheet.w, sheet.h]);
    for (const p of sheet.placements) {
      if (p.src < 0 || p.srcRect.w <= 0 || p.srcRect.h <= 0) continue;
      const g = geoms[p.src];
      // srcRect is trim-relative in displayed space -> crop-relative -> unrotated -> MediaBox coords.
      const disp = toDisplayed(g.trimInCrop, g.rot, g.crop.w, g.crop.h);
      const abs = { x: disp.x + p.srcRect.x, y: disp.y + p.srcRect.y, w: p.srcRect.w, h: p.srcRect.h };
      const u = toUnrotated(abs, g.rot, g.crop.w, g.crop.h);
      const embedded = await out.embedPage(srcPages[p.src], {
        left: g.crop.x + u.x,
        bottom: g.crop.y + u.y,
        right: g.crop.x + u.x + u.w,
        top: g.crop.y + u.y + u.h,
      });
      const total = ((g.rot + p.rotate) % 360) as Rotation;
      const scale = (p.rotate === 90 || p.rotate === 270 ? p.dest.h : p.dest.w) / p.srcRect.w;
      const o = rotatedOrigin(p.dest, total);
      page.drawPage(embedded, { x: o.x, y: o.y, xScale: scale, yScale: scale, rotate: degrees(-total) });
    }

    for (const m of sheet.marks) {
      if (m.kind === "cut") {
        let resources = page.node.Resources();
        if (!resources) {
          resources = out.context.obj({}) as PDFDict;
          page.node.set(PDFName.of("Resources"), resources);
        }
        let spaces = resources.lookup(PDFName.of("ColorSpace"));
        if (!(spaces instanceof PDFDict)) {
          spaces = out.context.obj({}) as PDFDict;
          resources.set(PDFName.of("ColorSpace"), spaces);
        }
        (spaces as PDFDict).set(PDFName.of("CutContour"), cutColorspace());
        page.pushOperators(
          pushGraphicsState(),
          PDFOperator.of(PDFOperatorNames.StrokingColorspace, [PDFName.of("CutContour")]),
          PDFOperator.of(PDFOperatorNames.StrokingColorN, [PDFNumber.of(1)]),
          setLineWidth(0.5),
          ...cutPath(m),
          stroke(),
          popGraphicsState()
        );
        continue;
      }
      if (m.kind === "line") {
        page.drawLine({
          start: { x: m.x1, y: m.y1 },
          end: { x: m.x2, y: m.y2 },
          thickness: m.width,
          color: REGISTRATION,
          dashArray: m.dash,
        });
      } else if (m.kind === "target") {
        page.drawCircle({ x: m.x, y: m.y, size: m.r * 0.6, borderColor: REGISTRATION, borderWidth: 0.3 });
        page.drawCircle({ x: m.x, y: m.y, size: m.r * 0.3, color: REGISTRATION });
        page.drawLine({ start: { x: m.x - m.r, y: m.y }, end: { x: m.x + m.r, y: m.y }, thickness: 0.3, color: REGISTRATION });
        page.drawLine({ start: { x: m.x, y: m.y - m.r }, end: { x: m.x, y: m.y + m.r }, thickness: 0.3, color: REGISTRATION });
      } else if (m.kind === "patch") {
        page.drawRectangle({ x: m.x, y: m.y, width: m.w, height: m.h, color: cmyk(...m.cmyk) });
      } else if (m.kind === "text") {
        page.drawText(m.text, { x: m.x, y: m.y, size: m.size, font, color: cmyk(0, 0, 0, 1), rotate: m.rotate ? degrees(m.rotate) : undefined });
      }
    }

    if (sheet.trimBox) page.setTrimBox(sheet.trimBox.x, sheet.trimBox.y, sheet.trimBox.w, sheet.trimBox.h);
    if (sheet.bleedBox) {
      const b = sheet.bleedBox;
      const x = Math.max(0, b.x);
      const y = Math.max(0, b.y);
      page.setBleedBox(x, y, Math.min(sheet.w, b.x + b.w) - x, Math.min(sheet.h, b.y + b.h) - y);
    }
  }
  return out.save();
}

/** Plan in the worker's wire format: clips become absolute displayed crop-relative rects. */
export function toWorkerPlan(plan: Plan, frames: PageFrame[]) {
  return {
    sheets: plan.sheets.map((s) => ({
      w: s.w,
      h: s.h,
      placements: s.placements
        .filter((p) => p.src >= 0)
        .map((p) => ({
          src: p.src,
          clip: { x: frames[p.src].trimX + p.srcRect.x, y: frames[p.src].trimY + p.srcRect.y, w: p.srcRect.w, h: p.srcRect.h },
          dest: p.dest,
          rotate: p.rotate,
        })),
      marks: s.marks.filter((m) => m.kind !== "cut").map((m) => {
        if (m.kind === "line") return { kind: m.kind, x: m.x1, y: m.y1, x2: m.x2, y2: m.y2, width: m.width, dash: m.dash ?? [] };
        if (m.kind === "target") return { kind: m.kind, x: m.x, y: m.y, r: m.r };
        if (m.kind === "patch") return { kind: m.kind, x: m.x, y: m.y, w: m.w, h: m.h, cmyk: m.cmyk };
        if (m.kind === "text") return { kind: m.kind, x: m.x, y: m.y, size: m.size, text: m.text.slice(0, 200) };
        return null;
      }).filter((m) => m !== null),
      trim_box: s.trimBox ?? null,
      bleed_box: s.bleedBox ?? null,
    })),
  };
}
