/** Scan helpers: phone photo to clean PDF, ID card copies, signature cut-out, long scans to pages. */
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import {
  applyFilter,
  crop,
  extractInk,
  findQuad,
  quadSize,
  smartCuts,
  trimMargins,
  warp,
  downscale,
  type Img,
  type Quad,
  type ScanFilter,
} from "@/lib/scan/image";
import { mm, paperDims } from "@/lib/print/units";
import { encodable, hexColor, stem } from "./pdfKit";
import { KitError, bool, num, str, type KitContext, type KitField, type KitOutput, type KitTool, type L10n } from "./types";

const t = (en: string, id: string): L10n => ({ en, id });
const opt = (value: string, en: string, id = en) => ({ value, label: t(en, id) });
const say = (ctx: KitContext, en: string, id: string) => (ctx.locale === "id" ? id : en);

/* ------------------------------------------------------------------ canvas glue */
async function readImg(file: Blob, name: string, ctx: KitContext): Promise<Img> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new KitError(say(ctx, `${name} cannot be read as an image. Use JPG or PNG.`, `${name} tidak bisa dibaca sebagai gambar. Gunakan JPG atau PNG.`));
  }
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  return { data: d.data, width: d.width, height: d.height };
}

async function encode(img: Img, type: "image/jpeg" | "image/png", quality = 0.9): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext("2d")!;
  g.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));
  if (!blob) throw new KitError("The browser could not encode the image.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Turn an image 90° clockwise. */
function rotate90(img: Img): Img {
  const { width: w, height: h, data } = img;
  const out = { data: new Uint8ClampedArray(data.length), width: h, height: w };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) out.data.set(data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (x * h + (h - 1 - y)) * 4);
  return out;
}

/** Straighten the document in a photo, or keep the whole frame when none stands out. */
function straighten(img: Img, detect: boolean, maxSide: number, aspect?: number): { img: Img; found: boolean } {
  const found = detect ? findQuad(img) : null;
  if (!found) return { img: downscale(img, maxSide).img, found: false };
  // Pull the corners 0.6% toward the centre so no sliver of table shows at the edges.
  const cx = found.reduce((a, p) => a + p.x, 0) / 4;
  const cy = found.reduce((a, p) => a + p.y, 0) / 4;
  const q = found.map((p) => ({ x: p.x + (cx - p.x) * 0.012, y: p.y + (cy - p.y) * 0.012 })) as Quad;
  let { w, h } = quadSize(q);
  if (aspect) {
    // Known shape (ID-1 card): trust the proportions, not the perspective-shortened sides.
    if (w >= h) h = w / aspect;
    else w = h / aspect;
  }
  const s = Math.min(1, maxSide / Math.max(w, h));
  return { img: warp(img, q, Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))), found: true };
}

const paperField = (def = "A4", withFit = false): KitField => ({
  key: "paper",
  kind: "select",
  label: t("Page size", "Ukuran halaman"),
  default: def,
  options: [...(withFit ? [opt("fit", "Same as the scan", "Seukuran hasil pindai")] : []), opt("A4", "A4"), opt("F4", "F4 / Folio"), opt("Letter", "Letter"), opt("A5", "A5")],
});

/* ------------------------------------------------------------------ photo → clean scan */
export const photoScan: KitTool = {
  slug: "photo-scan",
  fields: [
    { key: "detect", kind: "toggle", label: t("Find the page edges and straighten", "Cari tepi kertas dan luruskan"), default: true, hint: t("Works best with the page on a darker table.", "Paling rapi bila kertas di atas meja yang lebih gelap.") },
    {
      key: "filter",
      kind: "segmented",
      label: t("Look", "Tampilan"),
      default: "auto",
      options: [opt("auto", "Clean", "Bersih"), opt("bw", "Black & white", "Hitam putih"), opt("gray", "Gray", "Abu-abu"), opt("color", "Vivid", "Cerah"), opt("none", "Original", "Asli")],
    },
    paperField("A4", true),
    { key: "output", kind: "segmented", label: t("Save as", "Simpan sebagai"), default: "pdf", options: [opt("pdf", "One PDF", "Satu PDF"), opt("jpg", "JPG images", "Gambar JPG")] },
    { key: "margin", kind: "number", label: t("Page margin", "Margin halaman"), default: 0, unit: "mm", min: 0, max: 30, advanced: true, when: (p) => p.paper !== "fit" },
    { key: "res", kind: "number", label: t("Longest side", "Sisi terpanjang"), default: 2400, unit: "px", min: 800, max: 5000, decimals: 0, advanced: true },
  ],
  run: async (files, p, ctx) => {
    const filter = (str(p, "filter", "auto") as ScanFilter) || "auto";
    const pages: { jpg: Uint8Array; w: number; h: number; name: string }[] = [];
    let found = 0;
    for (let i = 0; i < files.length; i++) {
      const src = await readImg(files[i], files[i].name, ctx);
      const r = straighten(src, bool(p, "detect"), num(p, "res", 2400));
      if (r.found) found++;
      applyFilter(r.img, filter);
      pages.push({ jpg: await encode(r.img, "image/jpeg", filter === "bw" ? 0.85 : 0.9), w: r.img.width, h: r.img.height, name: files[i].name });
      ctx.onProgress(Math.round(((i + 1) / files.length) * 90));
    }
    const note = bool(p, "detect")
      ? say(ctx, `Page edges found in ${found} of ${files.length} photo(s)`, `Tepi kertas ditemukan di ${found} dari ${files.length} foto`)
      : undefined;
    if (str(p, "output") === "jpg")
      return pages.map((pg, i) => ({ blob: new Blob([pg.jpg.slice().buffer], { type: "image/jpeg" }), filename: `${stem(pg.name)}_scan.jpg`, source: files[i], engine: "browser-canvas", note }));

    const doc = await PDFDocument.create();
    doc.setTitle("Scan");
    doc.setCreator("FormaKnot by IWNOTS");
    const paper = str(p, "paper", "A4");
    const m = mm(num(p, "margin", 0));
    for (const pg of pages) {
      const img = await doc.embedJpg(pg.jpg);
      if (paper === "fit") {
        // 200 dpi nominal so the page prints near the real size of an A4 sheet scan.
        const W = (pg.w / 200) * 72;
        const H = (pg.h / 200) * 72;
        doc.addPage([W, H]).drawImage(img, { x: 0, y: 0, width: W, height: H });
        continue;
      }
      const { w: W, h: H } = paperDims(paper, pg.w > pg.h ? "landscape" : "portrait");
      const s = Math.min((W - 2 * m) / pg.w, (H - 2 * m) / pg.h);
      const page = doc.addPage([W, H]);
      page.drawImage(img, { x: (W - pg.w * s) / 2, y: (H - pg.h * s) / 2, width: pg.w * s, height: pg.h * s });
    }
    const bytes = await doc.save();
    return [{ blob: new Blob([bytes.slice().buffer], { type: "application/pdf" }), filename: `${stem(files[0].name)}_scan.pdf`, engine: "browser-canvas", note }];
  },
};

/* ------------------------------------------------------------------ ID card copy */
const ID1 = { w: 85.6, h: 53.98 };

export const idCardCopy: KitTool = {
  slug: "id-card-copy",
  fields: [
    { key: "detect", kind: "toggle", label: t("Find the card and straighten", "Cari kartu dan luruskan"), default: true, hint: t("Photo the front, then the back, on a plain darker surface.", "Foto bagian depan lalu belakang, di atas permukaan polos yang lebih gelap.") },
    { key: "scale", kind: "segmented", label: t("Size", "Ukuran"), default: "100", options: [opt("100", "Real size", "Ukuran asli"), opt("150", "150%"), opt("200", "200%")] },
    { key: "filter", kind: "segmented", label: t("Colour", "Warna"), default: "none", options: [opt("none", "Original", "Asli"), opt("auto", "Brighter", "Lebih terang"), opt("gray", "Gray", "Abu-abu")] },
    {
      key: "watermark",
      kind: "text",
      label: t("Copy note across the card", "Catatan salinan di atas kartu"),
      default: "",
      placeholder: "Hanya untuk pendaftaran …",
      hint: t("Limits misuse of the copy, e.g. “Only for opening a bank account”.", "Membatasi penyalahgunaan salinan, mis. “Hanya untuk pembukaan rekening”."),
    },
    paperField("A4"),
    { key: "labels", kind: "toggle", label: t("Label front and back", "Beri label depan dan belakang"), default: false, advanced: true },
  ],
  run: async (files, p, ctx) => {
    if (files.length > 12) throw new KitError(say(ctx, "Add at most 12 photos (6 cards).", "Maksimal 12 foto (6 kartu)."));
    const scale = num(p, "scale", 100) / 100;
    const doc = await PDFDocument.create();
    doc.setTitle("ID card copy");
    doc.setCreator("FormaKnot by IWNOTS");
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const small = await doc.embedFont(StandardFonts.Helvetica);
    const { w: W, h: H } = paperDims(str(p, "paper", "A4"), "portrait");
    const note = encodable(font, str(p, "watermark").trim());
    let found = 0;
    for (let i = 0; i < files.length; i += 2) {
      const page = doc.addPage([W, H]);
      const pair = files.slice(i, i + 2);
      for (let k = 0; k < pair.length; k++) {
        const src = await readImg(pair[k], pair[k].name, ctx);
        const r = straighten(src, bool(p, "detect"), 1600, ID1.w / ID1.h);
        if (r.found) found++;
        let img = applyFilter(r.img, (str(p, "filter", "none") as ScanFilter) || "none");
        if (img.height > img.width) img = rotate90(img);
        const cw = mm(ID1.w * scale);
        const ch = mm(ID1.h * scale);
        // Front in the upper half, back in the lower half, both centred.
        const x = (W - cw) / 2;
        const y = k === 0 ? H * 0.75 - ch / 2 : H * 0.3 - ch / 2;
        page.drawImage(await doc.embedJpg(await encode(img, "image/jpeg", 0.92)), { x, y, width: cw, height: ch });
        page.drawRectangle({ x, y, width: cw, height: ch, borderColor: hexColor("#b0b0b0"), borderWidth: 0.4 });
        if (bool(p, "labels")) page.drawText(k === 0 ? say(ctx, "Front", "Depan") : say(ctx, "Back", "Belakang"), { x, y: y + ch + 4, size: 8, font: small, color: rgb(0.4, 0.4, 0.4) });
        if (note) {
          const size = Math.min(cw / Math.max(8, note.length) * 1.6, 16 * scale);
          const tw = font.widthOfTextAtSize(note, size);
          const a = Math.atan2(ch, cw);
          page.drawText(note, {
            x: x + cw / 2 - (Math.cos(a) * tw) / 2 + (Math.sin(a) * size) / 3,
            y: y + ch / 2 - (Math.sin(a) * tw) / 2 - (Math.cos(a) * size) / 3,
            size,
            font,
            color: rgb(0.85, 0.1, 0.1),
            opacity: 0.55,
            rotate: degrees((a * 180) / Math.PI),
          });
        }
      }
      ctx.onProgress(Math.min(95, Math.round(((i + 2) / files.length) * 95)));
    }
    const bytes = await doc.save();
    return [
      {
        blob: new Blob([bytes.slice().buffer], { type: "application/pdf" }),
        filename: `id_card_copy_${str(p, "paper", "A4")}.pdf`,
        engine: "browser-canvas",
        note: bool(p, "detect") ? say(ctx, `Card found in ${found} of ${files.length} photo(s)`, `Kartu ditemukan di ${found} dari ${files.length} foto`) : undefined,
      },
    ];
  },
};

/* ------------------------------------------------------------------ signature extractor */
const INK: Record<string, [number, number, number] | null> = { original: null, black: [20, 20, 24], blue: [18, 52, 150] };

export const signatureExtract: KitTool = {
  slug: "signature-extract",
  fields: [
    { key: "color", kind: "segmented", label: t("Ink colour", "Warna tinta"), default: "black", options: [opt("black", "Black", "Hitam"), opt("blue", "Blue", "Biru"), opt("original", "As photographed", "Seperti di foto")] },
    { key: "sensitivity", kind: "number", label: t("Pick up faint strokes", "Tangkap goresan tipis"), default: 50, unit: "%", min: 0, max: 100, decimals: 0, hint: t("Raise it if parts of the signature go missing; lower it if paper texture shows.", "Naikkan bila ada goresan hilang; turunkan bila tekstur kertas ikut terbawa.") },
    { key: "pad", kind: "number", label: t("Space around the ink", "Ruang di sekitar tinta"), default: 16, unit: "px", min: 0, max: 200, decimals: 0, advanced: true },
    { key: "res", kind: "number", label: t("Longest side", "Sisi terpanjang"), default: 1600, unit: "px", min: 300, max: 4000, decimals: 0, advanced: true },
  ],
  run: async (files, p, ctx) => {
    const out: KitOutput[] = [];
    for (let i = 0; i < files.length; i++) {
      const src = await readImg(files[i], files[i].name, ctx);
      const ink = extractInk(downscale(src, num(p, "res", 1600)).img, { sensitivity: num(p, "sensitivity", 50), color: INK[str(p, "color", "black")] ?? INK.black, pad: Math.round(num(p, "pad", 16)) });
      if (ink.width < 4) throw new KitError(say(ctx, `No ink found in ${files[i].name}. Raise “Pick up faint strokes”.`, `Tinta tidak ditemukan di ${files[i].name}. Naikkan “Tangkap goresan tipis”.`));
      out.push({
        blob: new Blob([(await encode(ink, "image/png")).slice().buffer], { type: "image/png" }),
        filename: `${stem(files[i].name)}_signature.png`,
        source: files[i],
        engine: "browser-canvas",
        note: say(ctx, "Transparent PNG: upload it in PDF Studio → Sign.", "PNG transparan: unggah di PDF Studio → Tanda tangan."),
      });
      ctx.onProgress(Math.round(((i + 1) / files.length) * 100));
    }
    return out;
  },
};

/* ------------------------------------------------------------------ long scan → pages */
export const longScanSplit: KitTool = {
  slug: "long-scan-split",
  fields: [
    paperField("A4"),
    { key: "trim", kind: "toggle", label: t("Trim empty margins first", "Pangkas tepi kosong dulu"), default: true },
    { key: "filter", kind: "segmented", label: t("Look", "Tampilan"), default: "none", options: [opt("none", "Original", "Asli"), opt("auto", "Clean", "Bersih"), opt("bw", "Black & white", "Hitam putih")] },
    { key: "margin", kind: "number", label: t("Page margin", "Margin halaman"), default: 10, unit: "mm", min: 0, max: 30, advanced: true },
  ],
  run: async (files, p, ctx) => {
    const doc = await PDFDocument.create();
    doc.setTitle("Long scan");
    doc.setCreator("FormaKnot by IWNOTS");
    const { w: W, h: H } = paperDims(str(p, "paper", "A4"), "portrait");
    const m = mm(num(p, "margin", 10));
    let pages = 0;
    for (let i = 0; i < files.length; i++) {
      let img = await readImg(files[i], files[i].name, ctx);
      if (bool(p, "trim")) img = trimMargins(img);
      // Cap the width at 1800 px; tall receipts keep their full length.
      img = applyFilter(downscale(img, 1800 * Math.max(1, img.height / img.width)).img, (str(p, "filter", "none") as ScanFilter) || "none");
      // Fit the width; one page holds this many image rows.
      const s = (W - 2 * m) / img.width;
      const pageRows = Math.floor((H - 2 * m) / s);
      const cuts = [0, ...smartCuts(img, pageRows), img.height];
      for (let k = 0; k + 1 < cuts.length; k++) {
        const slice = crop(img, 0, cuts[k], img.width, cuts[k + 1]);
        if (slice.height < 2) continue;
        const jpg = await doc.embedJpg(await encode(slice, "image/jpeg", 0.88));
        const page = doc.addPage([W, H]);
        page.drawImage(jpg, { x: m, y: H - m - slice.height * s, width: slice.width * s, height: slice.height * s });
        pages++;
      }
      ctx.onProgress(Math.round(((i + 1) / files.length) * 95));
    }
    const bytes = await doc.save();
    return [
      {
        blob: new Blob([bytes.slice().buffer], { type: "application/pdf" }),
        filename: `${stem(files[0].name)}_pages.pdf`,
        engine: "browser-canvas",
        note: say(ctx, `${pages} page(s), cut between lines of text`, `${pages} halaman, dipotong di antara baris teks`),
      },
    ];
  },
};

export const SCAN_KITS: KitTool[] = [photoScan, idCardCopy, signatureExtract, longScanSplit];
