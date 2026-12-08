/** Daily-life printables: ID photos, photo prints, labels, mail merge, codes, paper, calendars. */
import QRCode from "qrcode";
import { PDFDocument, StandardFonts, type PDFFont } from "pdf-lib";
import { removeBackgroundInBrowser } from "@/lib/client-engines/imageClient";
import { code128Widths, ean13Modules, fillRow, monthName, parseCsv } from "@/lib/make/codes";
import {
  ENVELOPES,
  LABEL_TEMPLATES,
  barsGeometry,
  calendarPdf,
  codeSvg,
  drawCode,
  eanGeometry,
  envelopesPdf,
  labelsPdf,
  paperPdf,
  qrGeometry,
  vcardPayload,
  whatsappPayload,
  wifiPayload,
  type CalendarKind,
  type CodeGeometry,
  type PaperStyle,
} from "@/lib/make/sheets";
import { DEFAULT_SPEC, planJob, type PrintSpec } from "@/lib/print/plan";
import { prepareSources, renderPlan } from "@/lib/print/render";
import { mm } from "@/lib/print/units";
import { encodable, hexColor, loadPdf, pdfBlob, stem } from "./pdfKit";
import { KitError, bool, fileParam, num, str, type KitContext, type KitField, type KitOutput, type KitParams, type KitTool, type L10n } from "./types";

const t = (en: string, id: string): L10n => ({ en, id });
const say = (ctx: KitContext, en: string, id: string) => (ctx.locale === "id" ? id : en);
const opt = (value: string, en: string, id = en) => ({ value, label: t(en, id) });
const pdfOut = (bytes: Uint8Array, filename: string, note?: string, source?: File): KitOutput => ({
  blob: new Blob([bytes.slice().buffer], { type: "application/pdf" }),
  filename,
  note,
  source,
  engine: "browser-pdf-lib",
});
const safeName = (s: string) => s.replace(/[\\/:*?"<>|\n\r\t]+/g, " ").trim().slice(0, 60) || "item";
const IN = 25.4;

/* ------------------------------------------------------------------ shared: photos and sheets */
async function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));
  if (!blob) throw new KitError("The browser could not encode the image.");
  return blob;
}

/**
 * Draw a photo into a pxW × pxH JPEG. "fill" crops to cover, "fit" letterboxes on white.
 * createImageBitmap applies EXIF orientation, so phone photos come out upright.
 */
async function photoJpeg(
  src: Blob,
  pxW: number,
  pxH: number,
  o: { mode: "fill" | "fit"; zoom?: number; shiftY?: number; rotate?: boolean; bg?: string }
): Promise<Uint8Array> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(src);
  } catch {
    throw new KitError("This image format cannot be read by the browser. Convert it to JPG or PNG first.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = pxW;
  canvas.height = pxH;
  const g = canvas.getContext("2d");
  if (!g) throw new KitError("2D canvas unavailable.");
  g.fillStyle = o.bg ?? "#ffffff";
  g.fillRect(0, 0, pxW, pxH);
  g.save();
  if (o.rotate) {
    g.translate(pxW, 0);
    g.rotate(Math.PI / 2);
  }
  const box = o.rotate ? { w: pxH, h: pxW } : { w: pxW, h: pxH };
  const s = (o.mode === "fill" ? Math.max : Math.min)(box.w / bmp.width, box.h / bmp.height) * (o.zoom ?? 1);
  const dw = bmp.width * s;
  const dh = bmp.height * s;
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, (box.w - dw) / 2, (box.h - dh) / 2 + (o.shiftY ?? 0) * box.h, dw, dh);
  g.restore();
  bmp.close();
  return new Uint8Array(await (await canvasBlob(canvas, "image/jpeg", 0.92)).arrayBuffer());
}

type Guides = "none" | "outline" | "crop";

/** Step & repeat / n-up the pages of `doc` onto sheets through the Print Studio planner. */
async function impose(
  doc: PDFDocument,
  o: { sheet: string; mode: "step" | "nup"; gapMm: number; guides: Guides; marginMm?: number; title: string },
  ctx: KitContext
): Promise<{ bytes: Uint8Array; perSheet: number; sheets: number }> {
  const spec: PrintSpec = {
    ...DEFAULT_SPEC,
    mode: o.mode,
    sheet: { ...DEFAULT_SPEC.sheet, size: o.sheet, orientation: "auto" },
    marginMm: o.marginMm ?? 4,
    gutterXMm: o.gapMm,
    gutterYMm: o.gapMm,
    scaling: "actual",
    bleed: { mm: 0, generate: "none" },
    marks: { ...DEFAULT_SPEC.marks, crop: o.guides === "crop", offsetMm: 2, lengthMm: 3 },
  };
  const prepared = await prepareSources([{ name: "items", bytes: await doc.save() }], spec);
  const plan = planJob(spec, prepared.pages);
  if (plan.warnings.includes("overflow") || plan.summary.slots < 1)
    throw new KitError(say(ctx, `This size does not fit on ${o.sheet}. Pick a bigger sheet.`, `Ukuran ini tidak muat di ${o.sheet}. Pilih kertas yang lebih besar.`));
  const bytes = await renderPlan(plan, prepared.doc, { title: o.title });
  return { bytes, perSheet: plan.summary.slots, sheets: plan.sheets.length };
}

function outline(page: import("pdf-lib").PDFPage) {
  const { width, height } = page.getSize();
  page.drawRectangle({ x: 0.15, y: 0.15, width: width - 0.3, height: height - 0.3, borderColor: hexColor("#9a9a9a"), borderWidth: 0.3 });
}

const guidesField = (def: Guides = "outline"): KitField => ({
  key: "guides",
  kind: "segmented",
  label: t("Cutting guides", "Panduan potong"),
  default: def,
  options: [opt("outline", "Thin outline", "Garis tipis"), opt("crop", "Crop marks", "Tanda potong"), opt("none", "None", "Tanpa")],
});

/* ------------------------------------------------------------------ ID / passport photo */
const ID_SIZES: Record<string, [number, number]> = {
  "2x3": [20, 30],
  "3x4": [30, 40],
  "4x6": [40, 60],
  "35x45": [35, 45],
  "2x2in": [2 * IN, 2 * IN],
  "33x48": [33, 48],
};
const BG: Record<string, string> = { white: "#ffffff", red: "#c8102e", blue: "#1e5fbf" };

export const idPhoto: KitTool = {
  slug: "id-photo",
  fields: [
    {
      key: "size",
      kind: "select",
      label: t("Photo size", "Ukuran foto"),
      default: "3x4",
      options: [
        opt("2x3", "2×3 cm"),
        opt("3x4", "3×4 cm"),
        opt("4x6", "4×6 cm"),
        opt("35x45", "35×45 mm (passport, visa Schengen)", "35×45 mm (paspor, visa Schengen)"),
        opt("2x2in", "2×2 in (US passport, visa)", "2×2 in (paspor/visa AS)"),
        opt("33x48", "33×48 mm (China visa)", "33×48 mm (visa Tiongkok)"),
        opt("custom", "Custom", "Kustom"),
      ],
    },
    { key: "w", kind: "number", label: t("Width", "Lebar"), default: 30, unit: "mm", min: 10, max: 150, when: (p) => p.size === "custom" },
    { key: "h", kind: "number", label: t("Height", "Tinggi"), default: 40, unit: "mm", min: 10, max: 200, when: (p) => p.size === "custom" },
    {
      key: "bg",
      kind: "segmented",
      label: t("Background", "Latar"),
      default: "keep",
      options: [opt("keep", "Keep", "Asli"), opt("white", "White", "Putih"), opt("red", "Red", "Merah"), opt("blue", "Blue", "Biru"), opt("custom", "Other", "Lain")],
      hint: t("Swapping works best with a plain wall behind you.", "Ganti latar paling rapi bila foto diambil di depan dinding polos."),
    },
    { key: "bgColor", kind: "color", label: t("Background colour", "Warna latar"), default: "#e8eef6", when: (p) => p.bg === "custom" },
    { key: "zoom", kind: "number", label: t("Zoom", "Perbesar"), default: 100, unit: "%", min: 100, max: 300, decimals: 0 },
    { key: "shift", kind: "number", label: t("Move photo down", "Geser foto ke bawah"), default: 0, unit: "%", min: -40, max: 40, decimals: 0, hint: t("Negative moves it up.", "Nilai negatif menggeser ke atas.") },
    {
      key: "sheet",
      kind: "select",
      label: t("Print on", "Cetak di"),
      default: "4R",
      options: [opt("4R", "4R photo paper (4×6 in)", "Kertas foto 4R (4×6 in)"), opt("3R", "3R photo paper"), opt("5R", "5R photo paper"), opt("A4", "A4"), opt("A3+", "A3+ (32×48 cm)"), opt("Letter", "Letter")],
    },
    guidesField(),
    { key: "gap", kind: "number", label: t("Gap between photos", "Jarak antar foto"), default: 2, unit: "mm", min: 0, max: 20, advanced: true },
    { key: "jpg", kind: "toggle", label: t("Also save one photo as JPG", "Simpan juga satu foto JPG"), default: true, advanced: true },
  ],
  run: async (files, p, ctx) => {
    const [wMm, hMm] = str(p, "size") === "custom" ? [num(p, "w", 30), num(p, "h", 40)] : (ID_SIZES[str(p, "size")] ?? ID_SIZES["3x4"]);
    const bgKey = str(p, "bg", "keep");
    const out: KitOutput[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let src: Blob = file;
      if (bgKey !== "keep") {
        const hex = bgKey === "custom" ? str(p, "bgColor", "#ffffff") : BG[bgKey];
        src = (await removeBackgroundInBrowser(file, { bgMode: "solid", bgColorHex: hex, outputFormat: "png" })).blob;
      }
      const dpi = 300;
      const jpg = await photoJpeg(src, Math.round((wMm / IN) * dpi), Math.round((hMm / IN) * dpi), {
        mode: "fill",
        zoom: num(p, "zoom", 100) / 100,
        shiftY: num(p, "shift", 0) / 100,
      });
      const doc = await PDFDocument.create();
      const page = doc.addPage([mm(wMm), mm(hMm)]);
      page.drawImage(await doc.embedJpg(jpg), { x: 0, y: 0, width: mm(wMm), height: mm(hMm) });
      if (str(p, "guides") === "outline") outline(page);
      const sheet = str(p, "sheet", "4R");
      const r = await impose(doc, { sheet, mode: "step", gapMm: num(p, "gap", 2), guides: str(p, "guides") as Guides, marginMm: 3, title: `${stem(file.name)} ID photos` }, ctx);
      const label = `${+wMm.toFixed(1)}×${+hMm.toFixed(1)} mm`;
      out.push(pdfOut(r.bytes, `${stem(file.name)}_photo_${+wMm.toFixed(1)}x${+hMm.toFixed(1)}mm_${sheet}.pdf`, say(ctx, `${r.perSheet} photos (${label}) on ${sheet}`, `${r.perSheet} foto (${label}) di ${sheet}`), file));
      if (bool(p, "jpg")) out.push({ blob: new Blob([jpg.slice().buffer], { type: "image/jpeg" }), filename: `${stem(file.name)}_photo.jpg`, engine: "browser-canvas" });
      ctx.onProgress(Math.round(((i + 1) / files.length) * 100));
    }
    return out;
  },
};

/* ------------------------------------------------------------------ photo prints */
const PRINT_SIZES: Record<string, [number, number]> = {
  wallet: [2.5 * IN, 3.5 * IN],
  "3R": [3.5 * IN, 5 * IN],
  "4R": [4 * IN, 6 * IN],
  "5R": [5 * IN, 7 * IN],
  "8R": [8 * IN, 10 * IN],
  square: [100, 100],
  A6: [105, 148],
  A5: [148, 210],
  A4: [210, 297],
};

export const photoPrints: KitTool = {
  slug: "photo-prints",
  fields: [
    {
      key: "size",
      kind: "select",
      label: t("Print size", "Ukuran cetak"),
      default: "4R",
      options: [
        opt("wallet", "Wallet (2.5×3.5 in)", "Dompet (2.5×3.5 in)"),
        opt("3R", "3R (3.5×5 in)"),
        opt("4R", "4R (4×6 in)"),
        opt("5R", "5R (5×7 in)"),
        opt("8R", "8R (8×10 in)"),
        opt("square", "Square 10×10 cm", "Persegi 10×10 cm"),
        opt("A6", "A6"),
        opt("A5", "A5"),
        opt("A4", "A4"),
      ],
    },
    {
      key: "sheet",
      kind: "select",
      label: t("Print on", "Cetak di"),
      default: "A4",
      options: [opt("same", "Paper the same size (one per page)", "Kertas seukuran (satu per halaman)"), opt("A4", "A4"), opt("Letter", "Letter"), opt("A3", "A3"), opt("A3+", "A3+ (32×48 cm)"), opt("4R", "4R photo paper", "Kertas foto 4R")],
    },
    { key: "fit", kind: "segmented", label: t("Framing", "Pembingkaian"), default: "fill", options: [opt("fill", "Fill (crop edges)", "Penuh (potong tepi)"), opt("fit", "Whole photo", "Foto utuh")] },
    { key: "border", kind: "number", label: t("White border", "Bingkai putih"), default: 0, unit: "mm", min: 0, max: 30 },
    { key: "caption", kind: "segmented", label: t("Caption", "Keterangan"), default: "none", options: [opt("none", "None", "Tanpa"), opt("name", "File name", "Nama file"), opt("date", "Date", "Tanggal")] },
    { key: "rotate", kind: "toggle", label: t("Turn landscape photos to fit", "Putar foto lanskap agar pas"), default: true, advanced: true },
    { ...guidesField(), when: (p) => p.sheet !== "same" },
    { key: "gap", kind: "number", label: t("Gap between prints", "Jarak antar cetakan"), default: 3, unit: "mm", min: 0, max: 20, advanced: true, when: (p) => p.sheet !== "same" },
  ],
  run: async (files, p, ctx) => {
    const [wMm, hMm] = PRINT_SIZES[str(p, "size", "4R")] ?? PRINT_SIZES["4R"];
    const border = mm(num(p, "border", 0));
    const caption = str(p, "caption", "none");
    const capH = caption === "none" ? 0 : mm(7);
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const W = mm(wMm);
    const H = mm(hMm);
    const dateFmt = new Intl.DateTimeFormat(ctx.locale === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const bw = W - 2 * border;
      const bh = H - 2 * border - capH;
      if (bw < mm(10) || bh < mm(10)) throw new KitError(say(ctx, "The border leaves no room for the photo.", "Bingkai terlalu lebar, foto tidak muat."));
      const probe = await createImageBitmap(file).catch(() => null);
      if (!probe) throw new KitError(say(ctx, `${file.name} cannot be read as an image.`, `${file.name} tidak bisa dibaca sebagai gambar.`));
      const landscape = probe.width > probe.height;
      probe.close();
      const turn = bool(p, "rotate") && landscape !== bw > bh;
      const dpi = 300;
      const jpg = await photoJpeg(file, Math.round((bw / 72) * dpi), Math.round((bh / 72) * dpi), { mode: str(p, "fit") === "fit" ? "fit" : "fill", rotate: turn });
      const page = doc.addPage([W, H]);
      page.drawImage(await doc.embedJpg(jpg), { x: border, y: border + capH, width: bw, height: bh });
      if (capH) {
        const text = encodable(font, caption === "name" ? stem(file.name) : dateFmt.format(new Date(file.lastModified)));
        const size = Math.min(9, capH * 0.5);
        const tw = font.widthOfTextAtSize(text, size);
        page.drawText(text, { x: (W - Math.min(tw, W - 2 * border)) / 2, y: border + (capH - size) / 2 + 1, size, font, color: hexColor("#444444") });
      }
      if (str(p, "guides") === "outline" && str(p, "sheet") !== "same") outline(page);
      ctx.onProgress(Math.round(((i + 1) / files.length) * 90));
    }
    const sheet = str(p, "sheet", "A4");
    if (sheet === "same") return [pdfOut(await doc.save(), `photo_prints_${str(p, "size")}.pdf`, say(ctx, `${files.length} prints`, `${files.length} cetakan`))];
    const r = await impose(doc, { sheet, mode: "nup", gapMm: num(p, "gap", 3), guides: str(p, "guides") as Guides, title: "Photo prints" }, ctx);
    return [pdfOut(r.bytes, `photo_prints_${str(p, "size")}_on_${sheet}.pdf`, say(ctx, `${files.length} prints, ${r.perSheet} per ${sheet} sheet, ${r.sheets} sheets`, `${files.length} cetakan, ${r.perSheet} per lembar ${sheet}, ${r.sheets} lembar`))];
  },
};

/* ------------------------------------------------------------------ labels & envelopes */
const clean = (font: PDFFont, s: string) => encodable(font, s);

async function csvRows(p: KitParams, key: string): Promise<Record<string, string>[] | null> {
  const f = fileParam(p, key);
  if (!f) return null;
  return parseCsv(await f.text()).rows.slice(0, 5000);
}

const blocks = (text: string) =>
  text
    .split(/\r?\n\s*\r?\n/)
    .map((b) => b.replace(/\r/g, "").trim())
    .filter(Boolean);

export const labelsEnvelopes: KitTool = {
  slug: "labels-envelopes",
  needsFiles: false,
  fields: [
    { key: "what", kind: "segmented", label: t("Make", "Buat"), default: "labels", options: [opt("labels", "Label sheet", "Lembar label"), opt("envelopes", "Envelopes", "Amplop")] },
    { key: "template", kind: "select", label: t("Label sheet", "Lembar label"), default: "a4-21", options: LABEL_TEMPLATES.map((l) => opt(l.id, l.label)), when: (p) => p.what !== "envelopes" },
    { key: "envelope", kind: "select", label: t("Envelope size", "Ukuran amplop"), default: "DL", options: Object.entries(ENVELOPES).map(([k, v]) => opt(k, v.label)), when: (p) => p.what === "envelopes" },
    { key: "sender", kind: "textarea", label: t("Sender (top left)", "Pengirim (kiri atas)"), default: "", rows: 3, when: (p) => p.what === "envelopes" },
    {
      key: "text",
      kind: "textarea",
      label: t("Addresses or text, blank line between each", "Alamat atau teks, pisahkan dengan baris kosong"),
      default: "Ayu Lestari\nJl. Melati No. 12\nBandung 40115\n\nBudi Santoso\nJl. Kenanga 4\nSurabaya 60111",
      rows: 7,
    },
    { key: "data", kind: "file", label: t("Or a spreadsheet (CSV)", "Atau spreadsheet (CSV)"), accept: ".csv,.tsv,.txt,text/csv", default: null, hint: t("Export from Excel or Sheets as CSV.", "Ekspor dari Excel atau Sheets sebagai CSV.") },
    { key: "rowTemplate", kind: "textarea", label: t("Layout for each row", "Susunan tiap baris"), default: "{Name}\n{Address}\n{City} {Postcode}", rows: 3, when: (p) => p.data instanceof File, hint: t("Column names in braces.", "Nama kolom di dalam kurung kurawal.") },
    { key: "copies", kind: "number", label: t("Copies of each", "Salinan tiap label"), default: 1, min: 1, max: 500, decimals: 0, when: (p) => p.what !== "envelopes" },
    { key: "fill", kind: "toggle", label: t("Repeat to fill the sheet", "Ulangi sampai lembar penuh"), default: false, when: (p) => p.what !== "envelopes" },
    { key: "startAt", kind: "number", label: t("Start at label number", "Mulai dari label ke"), default: 1, min: 1, max: 80, decimals: 0, advanced: true, when: (p) => p.what !== "envelopes", hint: t("Reuse a sheet that is partly used.", "Pakai lagi lembar yang sudah terpakai sebagian.") },
    { key: "size", kind: "number", label: t("Largest text size", "Ukuran teks maksimum"), default: 12, unit: "pt", min: 5, max: 48, advanced: true, when: (p) => p.what !== "envelopes" },
    { key: "align", kind: "segmented", label: t("Alignment", "Perataan"), default: "left", options: [opt("left", "Left", "Kiri"), opt("center", "Centre", "Tengah")], advanced: true, when: (p) => p.what !== "envelopes" },
    { key: "bold", kind: "toggle", label: t("Bold text", "Teks tebal"), default: false, advanced: true, when: (p) => p.what !== "envelopes" },
    { key: "outline", kind: "toggle", label: t("Show label outlines (for a test print)", "Tampilkan garis label (untuk uji cetak)"), default: false, advanced: true, when: (p) => p.what !== "envelopes" },
  ],
  run: async (_files, p, ctx) => {
    const rows = await csvRows(p, "data");
    let items = rows ? rows.map((r) => fillRow(str(p, "rowTemplate"), r).replace(/\n\s*\n/g, "\n").trim()) : blocks(str(p, "text"));
    if (!items.length) throw new KitError(say(ctx, "Add some text or a CSV file first.", "Isi teks atau pilih file CSV dulu."));
    ctx.onProgress(30);
    if (str(p, "what") === "envelopes") {
      const doc = await envelopesPdf(str(p, "envelope", "DL"), str(p, "sender"), items, clean);
      return [pdfOut(await doc.save(), `envelopes_${str(p, "envelope", "DL")}.pdf`, say(ctx, `${items.length} envelopes`, `${items.length} amplop`))];
    }
    const template = LABEL_TEMPLATES.find((l) => l.id === str(p, "template")) ?? LABEL_TEMPLATES[0];
    const copies = Math.max(1, Math.round(num(p, "copies", 1)));
    items = items.flatMap((it) => Array(copies).fill(it));
    const per = template.cols * template.rows;
    const startAt = num(p, "startAt", 1);
    if (bool(p, "fill")) {
      const used = (startAt - 1 + items.length) % per;
      for (let k = 0; used && k < per - used; k++) items.push(items[k % items.length]);
    }
    const doc = await labelsPdf({ template, labels: items, startAt, maxSize: num(p, "size", 12), align: str(p, "align") === "center" ? "center" : "left", bold: bool(p, "bold"), outline: bool(p, "outline") }, clean);
    return [pdfOut(await doc.save(), `labels_${template.id}.pdf`, say(ctx, `${items.length} labels on ${doc.getPageCount()} sheets`, `${items.length} label di ${doc.getPageCount()} lembar`))];
  },
};

/* ------------------------------------------------------------------ mail merge */
export interface MergeField {
  x: number;
  y: number;
  xPct: boolean;
  yPct: boolean;
  size: number;
  align: "left" | "center" | "right";
  bold: boolean;
  family: "sans" | "serif" | "mono";
  color: string;
  template: string;
}

/** "50%, 45%, 32, center, bold, serif, #1d2a5c | {Name}" — x/y from the top-left, % of the page or mm. */
export function parseMergeFields(text: string): MergeField[] {
  const out: MergeField[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.trim().startsWith("#")) return;
    const bar = line.indexOf("|");
    if (bar < 0) throw new KitError(`Line ${i + 1}: put "|" between the position and the text, e.g. 50%, 45%, 28, center | {Name}`);
    const parts = line.slice(0, bar).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const nums = parts.filter((s) => /^-?\d+(\.\d+)?(%|mm)?$/.test(s));
    if (nums.length < 2) throw new KitError(`Line ${i + 1}: give at least x and y, e.g. 50%, 45%`);
    const f: MergeField = {
      x: parseFloat(nums[0]),
      y: parseFloat(nums[1]),
      xPct: nums[0].endsWith("%"),
      yPct: nums[1].endsWith("%"),
      size: nums[2] ? parseFloat(nums[2]) : 14,
      align: parts.includes("left") ? "left" : parts.includes("right") ? "right" : "center",
      bold: parts.includes("bold"),
      family: parts.includes("serif") ? "serif" : parts.includes("mono") ? "mono" : "sans",
      color: parts.find((s) => /^#[0-9a-f]{6}$/.test(s)) ?? "#1a1a1a",
      template: line.slice(bar + 1).trim(),
    };
    out.push(f);
  });
  return out;
}

const FONT_OF = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold],
} as const;

export const mailMerge: KitTool = {
  slug: "mail-merge",
  fields: [
    {
      key: "rows",
      kind: "textarea",
      label: t("Names and details (paste from a spreadsheet)", "Nama dan data (tempel dari spreadsheet)"),
      default: "Name,Event,Date\nAyu Lestari,Workshop Desain Grafis,7 Desember 2026\nBudi Santoso,Workshop Desain Grafis,7 Desember 2026",
      rows: 5,
      hint: t("First row holds the column names.", "Baris pertama berisi nama kolom."),
    },
    { key: "data", kind: "file", label: t("Or a CSV file", "Atau file CSV"), accept: ".csv,.tsv,.txt,text/csv", default: null },
    {
      key: "fields",
      kind: "textarea",
      label: t("Where each line of text goes", "Letak tiap baris teks"),
      default: "50%, 46%, 30, center, bold | {Name}\n50%, 56%, 14, center | {Event}\n50%, 84%, 11, center | {Date}",
      rows: 4,
      hint: t("x, y from the top-left (% or mm), size, then options: left/center/right, bold, serif, mono, #colour.", "x, y dari kiri atas (% atau mm), ukuran, lalu opsi: left/center/right, bold, serif, mono, #warna."),
    },
    { key: "paper", kind: "select", label: t("Page size for image backgrounds", "Ukuran halaman untuk latar gambar"), default: "A4", options: [opt("A4", "A4"), opt("Letter", "Letter"), opt("F4", "F4"), opt("A5", "A5")], advanced: true },
    { key: "output", kind: "segmented", label: t("Save as", "Simpan sebagai"), default: "merged", options: [opt("merged", "One PDF", "Satu PDF"), opt("separate", "A PDF per row", "PDF per baris")] },
  ],
  run: async (files, p, ctx) => {
    const bgFile = files[0];
    const rows = (await csvRows(p, "data")) ?? parseCsv(str(p, "rows")).rows;
    if (!rows.length) throw new KitError(say(ctx, "Add at least one row under the column names.", "Tambahkan minimal satu baris di bawah nama kolom."));
    const fields = parseMergeFields(str(p, "fields"));
    if (!fields.length) throw new KitError(say(ctx, "Add at least one text line to place.", "Tambahkan minimal satu baris teks."));
    const isPdf = /\.pdf$/i.test(bgFile.name) || bgFile.type === "application/pdf";
    const bgPdf = isPdf ? await loadPdf(bgFile, bgFile.name) : null;
    const bgBytes = isPdf ? null : new Uint8Array(await bgFile.arrayBuffer());

    const build = async (subset: Record<string, string>[]) => {
      const doc = await PDFDocument.create();
      doc.setCreator("FormaKnot by IWNOTS");
      let draw: (page: import("pdf-lib").PDFPage) => void;
      let size: [number, number];
      if (bgPdf) {
        const emb = await doc.embedPage(bgPdf.getPage(0));
        size = [emb.width, emb.height];
        draw = (page) => page.drawPage(emb, { x: 0, y: 0 });
      } else {
        const img = /\.png$/i.test(bgFile.name) || bgFile.type === "image/png" ? await doc.embedPng(bgBytes!) : await doc.embedJpg(bgBytes!).catch(() => null);
        if (!img) throw new KitError(say(ctx, "Use a PDF, PNG or JPG as the background.", "Gunakan latar PDF, PNG atau JPG."));
        const base = { A4: [210, 297], Letter: [8.5 * IN, 11 * IN], F4: [215, 330], A5: [148, 210] }[str(p, "paper", "A4")] ?? [210, 297];
        const [a, b] = img.width > img.height ? [base[1], base[0]] : base;
        size = [mm(a), mm(b)];
        draw = (page) => page.drawImage(img, { x: 0, y: 0, width: size[0], height: size[1] });
      }
      const fonts = new Map<string, PDFFont>();
      const fontFor = async (f: MergeField) => {
        const name = FONT_OF[f.family][f.bold ? 1 : 0];
        if (!fonts.has(name)) fonts.set(name, await doc.embedFont(name));
        return fonts.get(name)!;
      };
      for (const row of subset) {
        const page = doc.addPage(size);
        draw(page);
        const [W, H] = size;
        for (const f of fields) {
          const font = await fontFor(f);
          const text = encodable(font, fillRow(f.template, row));
          if (!text.trim()) continue;
          const x = f.xPct ? (f.x / 100) * W : mm(f.x);
          const yTop = f.yPct ? (f.y / 100) * H : mm(f.y);
          // Shrink to stay on the page, measured from the anchor.
          const room = f.align === "center" ? 2 * Math.min(x, W - x) : f.align === "left" ? W - x : x;
          let s = f.size;
          while (s > 5 && font.widthOfTextAtSize(text, s) > room - mm(4)) s -= 0.5;
          const tw = font.widthOfTextAtSize(text, s);
          page.drawText(text, { x: f.align === "center" ? x - tw / 2 : f.align === "right" ? x - tw : x, y: H - yTop - s * 0.35, size: s, font, color: hexColor(f.color) });
        }
      }
      return doc;
    };

    if (str(p, "output") === "separate") {
      const out: KitOutput[] = [];
      const used = new Map<string, number>();
      for (let i = 0; i < rows.length; i++) {
        const doc = await build([rows[i]]);
        const base = safeName(Object.values(rows[i])[0] ?? `row ${i + 1}`);
        const n = (used.get(base) ?? 0) + 1;
        used.set(base, n);
        out.push({ blob: await pdfBlob(doc), filename: `${base}${n > 1 ? ` (${n})` : ""}.pdf`, engine: "browser-pdf-lib" });
        ctx.onProgress(Math.round(((i + 1) / rows.length) * 100));
      }
      return out;
    }
    const doc = await build(rows);
    return [{ blob: await pdfBlob(doc), filename: `${stem(bgFile.name)}_merged.pdf`, engine: "browser-pdf-lib", note: say(ctx, `${rows.length} pages, one per row`, `${rows.length} halaman, satu per baris`), source: bgFile }];
  },
};

/* ------------------------------------------------------------------ QR & barcodes */
export function codeFor(p: KitParams): { geo: CodeGeometry; label: string; widthMm: number } {
  const type = str(p, "type", "qr");
  if (type === "code128") {
    const value = str(p, "value128").trim();
    const widths = code128Widths(value);
    const modules = widths.reduce((a, b) => a + b, 0) + 20;
    const width = num(p, "width", 50);
    const height = (num(p, "height", 15) / width) * modules;
    return { geo: barsGeometry(widths, height, bool(p, "human") ? value : undefined), label: value, widthMm: width };
  }
  if (type === "ean13") {
    const { modules, digits } = ean13Modules(str(p, "ean"));
    const width = num(p, "width", 37.29);
    const total = modules.length + 18;
    return { geo: eanGeometry(modules, digits, (num(p, "height", 22.85) / width) * total), label: digits, widthMm: width };
  }
  const kind = str(p, "content", "text");
  const payload =
    kind === "wifi"
      ? wifiPayload(str(p, "ssid"), str(p, "password"), (str(p, "security", "WPA") as "WPA" | "WEP" | "nopass") || "WPA", bool(p, "hidden"))
      : kind === "vcard"
        ? vcardPayload({ name: str(p, "name"), phone: str(p, "phone"), email: str(p, "email"), org: str(p, "org") })
        : kind === "whatsapp"
          ? whatsappPayload(str(p, "phone"), str(p, "message"))
          : str(p, "text");
  if (!payload.trim() || (kind === "wifi" && !str(p, "ssid").trim()) || (kind === "vcard" && !str(p, "name").trim()) || (kind === "whatsapp" && !str(p, "phone").trim()))
    throw new KitError("Fill in what the code should contain.");
  const qr = QRCode.create(payload, { errorCorrectionLevel: (str(p, "ecc", "M") as "L" | "M" | "Q" | "H") || "M" });
  return { geo: qrGeometry(qr.modules), label: kind === "wifi" ? `Wi-Fi: ${str(p, "ssid")}` : kind === "text" ? payload : str(p, "name") || str(p, "phone"), widthMm: num(p, "width", 40) };
}

const isQr = (p: KitParams) => (p.type ?? "qr") === "qr";
const qrIs = (k: string) => (p: KitParams) => isQr(p) && (p.content ?? "text") === k;

export const qrBarcode: KitTool = {
  slug: "qr-barcode",
  needsFiles: false,
  fields: [
    { key: "type", kind: "segmented", label: t("Code", "Kode"), default: "qr", options: [opt("qr", "QR code", "Kode QR"), opt("code128", "Barcode 128"), opt("ean13", "EAN-13")] },
    {
      key: "content",
      kind: "select",
      label: t("QR contains", "Isi QR"),
      default: "text",
      options: [opt("text", "Link or text", "Tautan atau teks"), opt("wifi", "Wi-Fi login", "Login Wi-Fi"), opt("vcard", "Contact card", "Kartu kontak"), opt("whatsapp", "WhatsApp chat", "Chat WhatsApp")],
      when: isQr,
    },
    { key: "text", kind: "textarea", label: t("Link or text", "Tautan atau teks"), default: "https://example.com", rows: 2, when: qrIs("text") },
    { key: "ssid", kind: "text", label: t("Network name", "Nama jaringan"), default: "", when: qrIs("wifi") },
    { key: "password", kind: "text", label: t("Password", "Kata sandi"), default: "", when: qrIs("wifi") },
    { key: "security", kind: "segmented", label: t("Security", "Keamanan"), default: "WPA", options: [opt("WPA", "WPA/WPA2"), opt("WEP", "WEP"), opt("nopass", "Open", "Terbuka")], when: qrIs("wifi"), advanced: true },
    { key: "hidden", kind: "toggle", label: t("Hidden network", "Jaringan tersembunyi"), default: false, when: qrIs("wifi"), advanced: true },
    { key: "name", kind: "text", label: t("Name", "Nama"), default: "", when: qrIs("vcard") },
    { key: "phone", kind: "text", label: t("Phone", "Telepon"), default: "", placeholder: "0812…", when: (p) => qrIs("vcard")(p) || qrIs("whatsapp")(p) },
    { key: "email", kind: "text", label: t("Email", "Email"), default: "", when: qrIs("vcard") },
    { key: "org", kind: "text", label: t("Company", "Perusahaan"), default: "", when: qrIs("vcard"), advanced: true },
    { key: "message", kind: "text", label: t("Opening message", "Pesan pembuka"), default: "", when: qrIs("whatsapp") },
    { key: "value128", kind: "text", label: t("Value", "Nilai"), default: "FK-0001", when: (p) => p.type === "code128" },
    { key: "ean", kind: "text", label: t("12 or 13 digits", "12 atau 13 digit"), default: "899999900001", when: (p) => p.type === "ean13", hint: t("The check digit is added for you.", "Digit pemeriksa ditambahkan otomatis.") },
    { key: "width", kind: "number", label: t("Width", "Lebar"), default: 40, unit: "mm", min: 10, max: 300 },
    { key: "height", kind: "number", label: t("Bar height", "Tinggi batang"), default: 15, unit: "mm", min: 5, max: 150, when: (p) => !isQr(p), advanced: true },
    { key: "human", kind: "toggle", label: t("Print the value under the bars", "Cetak nilai di bawah batang"), default: true, when: (p) => p.type === "code128", advanced: true },
    { key: "ecc", kind: "segmented", label: t("Damage tolerance", "Toleransi rusak"), default: "M", options: [opt("L", "7%"), opt("M", "15%"), opt("Q", "25%"), opt("H", "30%")], when: isQr, advanced: true },
    { key: "caption", kind: "text", label: t("Caption under the code", "Keterangan di bawah kode"), default: "", advanced: true },
    { key: "fg", kind: "color", label: t("Code colour", "Warna kode"), default: "#000000", advanced: true },
    { key: "bg", kind: "color", label: t("Background", "Latar"), default: "#ffffff", advanced: true },
    { key: "output", kind: "segmented", label: t("Save as", "Simpan sebagai"), default: "pdf", options: [opt("pdf", "PDF"), opt("svg", "SVG"), opt("png", "PNG"), opt("sheet", "Sticker sheet", "Lembar stiker")] },
    { key: "sheet", kind: "select", label: t("Sheet", "Lembar"), default: "A4", options: [opt("A4", "A4"), opt("A3+", "A3+ (32×48 cm)"), opt("Letter", "Letter"), opt("A5", "A5")], when: (p) => p.output === "sheet" },
  ],
  run: async (_files, p, ctx) => {
    // EAN-13 is defined at 37.29 mm wide; the field default is for QR.
    const params = p.type === "ean13" && num(p, "width") === 40 ? { ...p, width: 37.29 } : p;
    let code: ReturnType<typeof codeFor>;
    try {
      code = codeFor(params);
    } catch (err) {
      throw err instanceof KitError ? err : new KitError(err instanceof Error ? err.message : String(err));
    }
    const { geo, widthMm } = code;
    const modMm = widthMm / geo.w;
    const fg = str(p, "fg", "#000000");
    const bg = str(p, "bg", "#ffffff");
    const caption = str(p, "caption").trim();
    const base = safeName(str(p, "type") === "qr" ? `qr_${str(p, "content", "text")}` : `${str(p, "type")}_${code.label}`);
    const output = str(p, "output", "pdf");
    ctx.onProgress(40);

    if (output === "svg") {
      const svg = codeSvg(geo, modMm, fg, bg);
      return [{ blob: new Blob([svg], { type: "image/svg+xml" }), filename: `${base}.svg`, engine: "browser-vector" }];
    }
    if (output === "png") {
      const px = 300 / IN; // 300 dpi
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(geo.w * modMm * px);
      canvas.height = Math.round(geo.h * modMm * px);
      const g = canvas.getContext("2d")!;
      g.fillStyle = bg;
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = fg;
      const k = modMm * px;
      for (const r of geo.rects) g.fillRect(Math.round(r.x * k), Math.round(r.y * k), Math.ceil(r.w * k), Math.ceil(r.h * k));
      for (const tx of geo.texts) {
        g.font = `${tx.size * k}px Helvetica, Arial, sans-serif`;
        g.textAlign = tx.anchor === "middle" ? "center" : "left";
        g.fillText(tx.text, tx.x * k, tx.y * k);
      }
      return [{ blob: await canvasBlob(canvas, "image/png"), filename: `${base}.png`, engine: "browser-canvas" }];
    }

    // PDF: the code with a small margin and optional caption.
    const doc = await PDFDocument.create();
    doc.setTitle(code.label.slice(0, 80));
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pad = mm(3);
    const capSize = caption ? Math.max(7, Math.min(12, mm(widthMm) / 14)) : 0;
    const W = mm(geo.w * modMm) + 2 * pad;
    const H = mm(geo.h * modMm) + 2 * pad + (caption ? capSize * 1.6 : 0);
    const page = doc.addPage([W, H]);
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: hexColor(bg) });
    drawCode(page, font, geo, pad, H - pad, mm(modMm), hexColor(fg));
    if (caption) {
      const text = encodable(font, caption);
      const s = Math.min(capSize, (capSize * (W - 2 * pad)) / Math.max(1, font.widthOfTextAtSize(text, capSize)));
      page.drawText(text, { x: (W - font.widthOfTextAtSize(text, s)) / 2, y: pad, size: s, font, color: hexColor(fg) });
    }
    if (output === "sheet") {
      outline(page);
      const r = await impose(doc, { sheet: str(p, "sheet", "A4"), mode: "step", gapMm: 2, guides: "none", marginMm: 8, title: "Code sheet" }, ctx);
      return [pdfOut(r.bytes, `${base}_sheet.pdf`, say(ctx, `${r.perSheet} codes per sheet`, `${r.perSheet} kode per lembar`))];
    }
    return [pdfOut(await doc.save(), `${base}.pdf`)];
  },
};

/* ------------------------------------------------------------------ paper generator */
const PAPER_STYLES: { value: PaperStyle; en: string; id: string; spacing: number; hint?: L10n }[] = [
  { value: "graph", en: "Graph (squared)", id: "Kotak-kotak (milimeter blok)", spacing: 5 },
  { value: "dot", en: "Dot grid", id: "Titik (dot grid)", spacing: 5 },
  { value: "lined", en: "Lined", id: "Bergaris", spacing: 8 },
  { value: "handwriting", en: "Handwriting practice (4 lines)", id: "Latihan menulis (buku halus)", spacing: 4 },
  { value: "calligraphy", en: "Calligraphy guides", id: "Panduan kaligrafi", spacing: 6 },
  { value: "isometric", en: "Isometric", id: "Isometrik", spacing: 6 },
  { value: "hex", en: "Hexagon", id: "Heksagon", spacing: 6 },
  { value: "music", en: "Music staff", id: "Paranada (not balok)", spacing: 2 },
  { value: "cornell", en: "Cornell notes", id: "Catatan Cornell", spacing: 8 },
];

export const paperGenerator: KitTool = {
  slug: "paper-generator",
  needsFiles: false,
  fields: [
    { key: "style", kind: "select", label: t("Paper", "Jenis kertas"), default: "graph", options: PAPER_STYLES.map((s) => opt(s.value, s.en, s.id)) },
    ...PAPER_STYLES.map(
      (s): KitField => ({
        key: `sp_${s.value}`,
        kind: "number",
        label: s.value === "music" ? t("Space between staff lines", "Jarak antar garis paranada") : s.value === "calligraphy" ? t("x-height", "Tinggi huruf x") : t("Spacing", "Jarak"),
        default: s.spacing,
        unit: "mm",
        min: 1,
        max: 40,
        step: 0.5,
        decimals: 1,
        when: (p) => (p.style ?? "graph") === s.value,
      })
    ),
    { key: "major", kind: "number", label: t("Bold line every (cells)", "Garis tebal tiap (kotak)"), default: 5, min: 0, max: 20, decimals: 0, when: (p) => (p.style ?? "graph") === "graph", hint: t("0 turns it off.", "0 untuk mematikan.") },
    { key: "marginLine", kind: "toggle", label: t("Red margin line", "Garis margin merah"), default: true, when: (p) => p.style === "lined" },
    { key: "paper", kind: "select", label: t("Paper size", "Ukuran kertas"), default: "A4", options: ["A4", "A5", "A3", "A3+", "B5", "Letter", "F4"].map((v) => opt(v, v)) },
    { key: "orientation", kind: "segmented", label: t("Orientation", "Orientasi"), default: "portrait", options: [opt("portrait", "Portrait", "Potret"), opt("landscape", "Landscape", "Lanskap")] },
    { key: "pages", kind: "number", label: t("Pages", "Halaman"), default: 1, min: 1, max: 200, decimals: 0 },
    { key: "color", kind: "color", label: t("Line colour", "Warna garis"), default: "#7d8fb0", advanced: true },
    { key: "weight", kind: "number", label: t("Line weight", "Tebal garis"), default: 0.3, unit: "pt", min: 0.1, max: 2, step: 0.05, decimals: 2, advanced: true },
    { key: "margin", kind: "number", label: t("Margin", "Margin"), default: 8, unit: "mm", min: 0, max: 40, advanced: true },
  ],
  run: async (_files, p, ctx) => {
    const style = (str(p, "style", "graph") as PaperStyle) || "graph";
    const def = PAPER_STYLES.find((s) => s.value === style) ?? PAPER_STYLES[0];
    const doc = await paperPdf({
      style,
      paper: str(p, "paper", "A4"),
      orientation: str(p, "orientation") === "landscape" ? "landscape" : "portrait",
      spacingMm: num(p, `sp_${style}`, def.spacing),
      marginMm: num(p, "margin", 8),
      color: hexColor(str(p, "color", "#7d8fb0")),
      weightPt: num(p, "weight", 0.3),
      majorEvery: Math.round(num(p, "major", 5)),
      marginLine: bool(p, "marginLine"),
      pages: Math.round(num(p, "pages", 1)),
    });
    ctx.onProgress(100);
    return [pdfOut(await doc.save(), `${style}_paper_${str(p, "paper", "A4")}.pdf`, say(ctx, `${def.en}, ${doc.getPageCount()} page(s)`, `${def.id}, ${doc.getPageCount()} halaman`))];
  },
};

/* ------------------------------------------------------------------ calendars & planners */
const now = new Date();
const DEFAULT_YEAR = now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();

export const calendarPlanner: KitTool = {
  slug: "calendar-planner",
  needsFiles: false,
  fields: [
    {
      key: "kind",
      kind: "select",
      label: t("Make", "Buat"),
      default: "month",
      options: [
        opt("month", "Monthly calendar (a page a month)", "Kalender bulanan (satu halaman per bulan)"),
        opt("year", "Year at a glance (one page)", "Kalender setahun (satu halaman)"),
        opt("weekly", "Weekly planner", "Agenda mingguan"),
        opt("habit", "Habit tracker", "Pelacak kebiasaan"),
        opt("checklist", "Checklist / to-do", "Daftar periksa / to-do"),
      ],
    },
    { key: "year", kind: "number", label: t("Year", "Tahun"), default: DEFAULT_YEAR, min: 1900, max: 2200, decimals: 0, when: (p) => p.kind !== "checklist" },
    {
      key: "month",
      kind: "select",
      label: t("Starting month", "Bulan awal"),
      default: "0",
      options: Array.from({ length: 12 }, (_, i) => opt(String(i), monthName("en", i), monthName("id", i))),
      when: (p) => p.kind !== "checklist",
    },
    { key: "months", kind: "number", label: t("Number of months", "Jumlah bulan"), default: 12, min: 1, max: 24, decimals: 0, when: (p) => (p.kind ?? "month") === "month" || p.kind === "habit" },
    { key: "weeks", kind: "number", label: t("Number of weeks", "Jumlah minggu"), default: 4, min: 1, max: 60, decimals: 0, when: (p) => p.kind === "weekly" },
    { key: "items", kind: "textarea", label: t("Items, one per line", "Isi, satu per baris"), default: "", rows: 5, placeholder: "…", when: (p) => p.kind === "habit" || p.kind === "checklist", hint: t("Leave empty for blank rows.", "Kosongkan untuk baris kosong.") },
    { key: "rows", kind: "number", label: t("Rows", "Jumlah baris"), default: 12, min: 1, max: 40, decimals: 0, when: (p) => p.kind === "habit" || p.kind === "checklist" },
    { key: "title", kind: "text", label: t("Title", "Judul"), default: "", when: (p) => p.kind === "year" || p.kind === "habit" || p.kind === "checklist" },
    { key: "weekStart", kind: "segmented", label: t("Week starts on", "Minggu dimulai"), default: "1", options: [opt("1", "Monday", "Senin"), opt("0", "Sunday", "Minggu")], when: (p) => p.kind !== "checklist" && p.kind !== "habit" },
    { key: "lang", kind: "segmented", label: t("Language", "Bahasa"), default: "ui", options: [opt("ui", "Same as app", "Ikuti aplikasi"), opt("id", "Indonesia"), opt("en", "English")], advanced: true },
    { key: "paper", kind: "select", label: t("Paper size", "Ukuran kertas"), default: "A4", options: ["A4", "A3", "A3+", "A5", "Letter", "F4"].map((v) => opt(v, v)), advanced: true },
    { key: "accent", kind: "color", label: t("Accent colour", "Warna aksen"), default: "#2f4fd8", advanced: true },
  ],
  run: async (_files, p, ctx) => {
    const kind = (str(p, "kind", "month") as CalendarKind) || "month";
    const lang = str(p, "lang", "ui");
    const doc = await calendarPdf({
      kind,
      year: Math.round(num(p, "year", DEFAULT_YEAR)),
      month: Math.max(0, Math.min(11, Math.round(Number(str(p, "month", "0"))))),
      months: Math.round(num(p, "months", 12)),
      weekStart: str(p, "weekStart", "1") === "0" ? 0 : 1,
      locale: lang === "en" || lang === "id" ? lang : ctx.locale,
      paper: str(p, "paper", "A4"),
      accent: hexColor(str(p, "accent", "#2f4fd8")),
      title: str(p, "title").trim(),
      items: str(p, "items").split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 40),
      rows: Math.round(kind === "weekly" ? num(p, "weeks", 4) : num(p, "rows", 12)),
    });
    ctx.onProgress(100);
    return [pdfOut(await doc.save(), `${kind}_${kind === "checklist" ? "list" : num(p, "year", DEFAULT_YEAR)}.pdf`, say(ctx, `${doc.getPageCount()} page(s)`, `${doc.getPageCount()} halaman`))];
  },
};

export const MAKE_KITS: KitTool[] = [idPhoto, photoPrints, labelsEnvelopes, mailMerge, qrBarcode, paperGenerator, calendarPlanner];
