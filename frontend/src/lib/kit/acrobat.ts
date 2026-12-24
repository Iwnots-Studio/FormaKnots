/** Acrobat-style PDF tools (browser, pdf-lib) plus worker-backed redaction. */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
  PDFString,
  StandardFonts,
  decodePDFRawStream,
  degrees,
  rgb,
  type PDFPage,
  type PDFRawStream,
} from "pdf-lib";
import { toUnrotated } from "@/lib/print/render";
import { mm } from "@/lib/print/units";
import {
  anchorBox,
  displayedFrame,
  drawUpright,
  encodable,
  fillTokens,
  hexColor,
  loadPdf,
  pageIndices,
  pdfBlob,
  stem,
} from "./pdfKit";
import { KitError, bool, fileParam, num, str, type KitField, type KitOutput, type KitTool, type L10n, type Position9 } from "./types";

const t = (en: string, id: string): L10n => ({ en, id });
const pagesField = (def = "all", advanced = true): KitField => ({
  key: "pages",
  kind: "text",
  label: t("Pages", "Halaman"),
  hint: t("all, odd, even, first, last or 1-3, 5", "all, odd, even, first, last atau 1-3, 5"),
  default: def,
  advanced,
});
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

async function eachPdf(files: File[], ctx: { onProgress: (p: number) => void }, fn: (file: File, i: number) => Promise<KitOutput | KitOutput[]>) {
  const out: KitOutput[] = [];
  for (let i = 0; i < files.length; i++) {
    const r = await fn(files[i], i);
    out.push(...(Array.isArray(r) ? r : [r]));
    ctx.onProgress(Math.round(((i + 1) / files.length) * 100));
  }
  return out;
}

/* ------------------------------------------------------------------ headers & footers */
const SLOT_KEYS = ["hl", "hc", "hr", "fl", "fc", "fr"] as const;

export const headerFooter: KitTool = {
  slug: "header-footer-pdf",
  fields: [
    { key: "hc", kind: "text", label: t("Header (centre)", "Header (tengah)"), default: "", placeholder: "{title}" },
    { key: "fc", kind: "text", label: t("Footer (centre)", "Footer (tengah)"), default: "{page} / {total}" },
    { key: "hl", kind: "text", label: t("Header (left)", "Header (kiri)"), default: "", advanced: true },
    { key: "hr", kind: "text", label: t("Header (right)", "Header (kanan)"), default: "", advanced: true, placeholder: "{date}" },
    { key: "fl", kind: "text", label: t("Footer (left)", "Footer (kiri)"), default: "", advanced: true, placeholder: "{file}" },
    { key: "fr", kind: "text", label: t("Footer (right)", "Footer (kanan)"), default: "", advanced: true },
    { key: "size", kind: "number", label: t("Text size", "Ukuran teks"), default: 9, unit: "pt", min: 5, max: 36 },
    { key: "color", kind: "color", label: t("Colour", "Warna"), default: "#333333", advanced: true },
    { key: "margin", kind: "number", label: t("Distance from edge", "Jarak dari tepi"), default: 10, unit: "mm", min: 2, max: 60, advanced: true },
    { key: "start", kind: "number", label: t("First page number", "Nomor halaman awal"), default: 1, min: 0, max: 99999, decimals: 0, advanced: true },
    { key: "skipFirst", kind: "toggle", label: t("Skip the first page (cover)", "Lewati halaman pertama (sampul)"), default: false, advanced: true },
    pagesField(),
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      const doc = await loadPdf(file, file.name);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const size = num(p, "size", 9);
      const color = hexColor(str(p, "color", "#333333"));
      const margin = mm(num(p, "margin", 10));
      const pages = doc.getPages();
      const picked = pageIndices(str(p, "pages", "all"), pages.length).filter((i) => !(bool(p, "skipFirst") && i === 0));
      const vars = { total: pages.length, date: today(), file: stem(file.name), title: doc.getTitle() || stem(file.name) };
      for (const i of picked) {
        const page = pages[i];
        const { w, h } = displayedFrame(page);
        for (const key of SLOT_KEYS) {
          const raw = str(p, key).trim();
          if (!raw) continue;
          const text = encodable(font, fillTokens(raw, { ...vars, page: num(p, "start", 1) + i }));
          const tw = font.widthOfTextAtSize(text, size);
          const x = key[1] === "l" ? margin : key[1] === "c" ? (w - tw) / 2 : w - margin - tw;
          const y = key[0] === "h" ? h - margin - size * 0.75 : margin;
          drawUpright(page, text, { x, y, size, font, color });
        }
      }
      return { blob: await pdfBlob(doc), filename: `${stem(file.name)}_header-footer.pdf`, source: file };
    }),
};

/* ------------------------------------------------------------------ Bates numbering */
export const bates: KitTool = {
  slug: "bates-pdf",
  fields: [
    { key: "prefix", kind: "text", label: t("Prefix", "Awalan"), default: "DOC-" },
    { key: "start", kind: "number", label: t("Start at", "Mulai dari"), default: 1, min: 0, max: 1e9, decimals: 0 },
    { key: "digits", kind: "number", label: t("Digits", "Jumlah digit"), default: 6, min: 1, max: 12, decimals: 0 },
    { key: "suffix", kind: "text", label: t("Suffix", "Akhiran"), default: "", advanced: true },
    {
      key: "pos",
      kind: "select",
      label: t("Position", "Posisi"),
      default: "br",
      options: [
        { value: "br", label: t("Bottom right", "Kanan bawah") },
        { value: "bc", label: t("Bottom centre", "Tengah bawah") },
        { value: "bl", label: t("Bottom left", "Kiri bawah") },
        { value: "tr", label: t("Top right", "Kanan atas") },
        { value: "tl", label: t("Top left", "Kiri atas") },
      ],
    },
    { key: "size", kind: "number", label: t("Text size", "Ukuran teks"), default: 9, unit: "pt", min: 5, max: 30, advanced: true },
    { key: "margin", kind: "number", label: t("Distance from edge", "Jarak dari tepi"), default: 8, unit: "mm", min: 2, max: 40, advanced: true },
    { key: "continue", kind: "toggle", label: t("Continue numbering across files", "Lanjutkan nomor antar file"), default: true },
  ],
  run: async (files, p, ctx) => {
    let n = Math.floor(num(p, "start", 1));
    const digits = Math.floor(num(p, "digits", 6));
    const label = (k: number) => `${str(p, "prefix")}${String(k).padStart(digits, "0")}${str(p, "suffix")}`;
    return eachPdf(files, ctx, async (file, fi) => {
      if (fi > 0 && !bool(p, "continue")) n = Math.floor(num(p, "start", 1));
      const doc = await loadPdf(file, file.name);
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const size = num(p, "size", 9);
      const margin = mm(num(p, "margin", 8));
      const first = n;
      for (const page of doc.getPages()) {
        const { w, h } = displayedFrame(page);
        const text = label(n++);
        const tw = font.widthOfTextAtSize(text, size);
        const at = anchorBox(str(p, "pos", "br") as Position9, w, h, tw, size, margin);
        drawUpright(page, text, { x: at.x, y: at.y, size, font, color: rgb(0, 0, 0) });
      }
      return {
        blob: await pdfBlob(doc),
        filename: `${stem(file.name)}_${label(first)}-${label(n - 1)}.pdf`,
        source: file,
        note: `${label(first)} – ${label(n - 1)}`,
      };
    });
  },
};

/* ------------------------------------------------------------------ bookmarks */
export interface OutlineItem {
  title: string;
  page: number;
  children: OutlineItem[];
}

/** "3 Title", "3: Title" or "3 - Title"; two spaces or a tab per nesting level. */
export function parseOutlineList(text: string, pageCount: number): OutlineItem[] {
  const root: OutlineItem[] = [];
  const stack: { level: number; item: OutlineItem }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const indent = raw.match(/^[\t ]*/)![0].replace(/\t/g, "  ").length;
    const level = Math.floor(indent / 2);
    const m = /^\s*(\d+)\s*[:.\-–]?\s*(.+)$/.exec(raw);
    if (!m) throw new KitError(`Bookmark line needs a page number first: "${raw.trim()}"`);
    const page = Math.min(Math.max(1, Number(m[1])), pageCount) - 1;
    const item: OutlineItem = { title: m[2].trim(), page, children: [] };
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    (stack.length ? stack[stack.length - 1].item.children : root).push(item);
    stack.push({ level, item });
  }
  return root;
}

/** Replace the document outline (bookmarks) with `items`. */
export function writeOutline(doc: PDFDocument, items: OutlineItem[]) {
  const ctx = doc.context;
  const pageRefs = doc.getPages().map((pg) => pg.ref);
  const outlinesRef = ctx.nextRef();
  const build = (list: OutlineItem[], parent: PDFRef): { first: PDFRef; last: PDFRef; count: number } | null => {
    if (!list.length) return null;
    const refs = list.map(() => ctx.nextRef());
    let count = list.length;
    list.forEach((it, i) => {
      const dict = ctx.obj({}) as PDFDict;
      dict.set(PDFName.of("Title"), PDFHexString.fromText(it.title));
      dict.set(PDFName.of("Parent"), parent);
      dict.set(PDFName.of("Dest"), ctx.obj([pageRefs[it.page], PDFName.of("Fit")]));
      if (i > 0) dict.set(PDFName.of("Prev"), refs[i - 1]);
      if (i < list.length - 1) dict.set(PDFName.of("Next"), refs[i + 1]);
      const kids = build(it.children, refs[i]);
      if (kids) {
        dict.set(PDFName.of("First"), kids.first);
        dict.set(PDFName.of("Last"), kids.last);
        dict.set(PDFName.of("Count"), PDFNumber.of(kids.count));
        count += kids.count;
      }
      ctx.assign(refs[i], dict);
    });
    return { first: refs[0], last: refs[refs.length - 1], count };
  };
  const top = build(items, outlinesRef);
  const outlines = ctx.obj({ Type: "Outlines" }) as PDFDict;
  if (top) {
    outlines.set(PDFName.of("First"), top.first);
    outlines.set(PDFName.of("Last"), top.last);
    outlines.set(PDFName.of("Count"), PDFNumber.of(top.count));
  }
  ctx.assign(outlinesRef, outlines);
  if (top) {
    doc.catalog.set(PDFName.of("Outlines"), outlinesRef);
    doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
  } else {
    doc.catalog.delete(PDFName.of("Outlines"));
  }
}

/** Biggest-font lines on each page become headings (heuristic for documents without an outline). */
export function pickHeadings(pages: { size: number; text: string }[][], maxPerPage = 2): OutlineItem[] {
  const all = pages.flat().filter((l) => l.text.trim().length >= 3 && l.text.length <= 90);
  if (!all.length) return [];
  const sizes = all.map((l) => l.size).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)];
  const out: OutlineItem[] = [];
  pages.forEach((lines, page) => {
    lines
      .filter((l) => l.size >= body * 1.3 && l.text.trim().length >= 3 && l.text.length <= 90)
      .sort((a, b) => b.size - a.size)
      .slice(0, maxPerPage)
      .forEach((l) => out.push({ title: l.text.trim(), page, children: [] }));
  });
  return out;
}

async function headingsFromPdf(file: File): Promise<{ size: number; text: string }[][]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: { size: number; text: string }[][] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    const lines = new Map<string, { size: number; text: string }>();
    for (const item of content.items as { str: string; transform: number[] }[]) {
      if (!item.str?.trim()) continue;
      const size = Math.round(Math.hypot(item.transform[0], item.transform[1]) * 10) / 10;
      const key = `${Math.round(item.transform[5])}`;
      const line = lines.get(key) ?? { size, text: "" };
      line.text += (line.text ? " " : "") + item.str.trim();
      line.size = Math.max(line.size, size);
      lines.set(key, line);
    }
    pages.push([...lines.values()]);
  }
  void doc.destroy();
  return pages;
}

export const bookmarks: KitTool = {
  slug: "bookmarks-pdf",
  fields: [
    {
      key: "mode",
      kind: "segmented",
      label: t("Bookmarks from", "Bookmark dari"),
      default: "list",
      options: [
        { value: "list", label: t("My list", "Daftar saya") },
        { value: "headings", label: t("Headings", "Judul") },
        { value: "pages", label: t("Each page", "Tiap halaman") },
        { value: "remove", label: t("Remove all", "Hapus semua") },
      ],
    },
    {
      key: "list",
      kind: "textarea",
      label: t("Page and title per line", "Halaman dan judul per baris"),
      hint: t("Indent with two spaces to nest", "Menjorok dua spasi untuk sub-bab"),
      default: "1 Cover\n2 Introduction\n  3 Background\n5 Results",
      rows: 6,
      when: (p) => p.mode === "list",
    },
    { key: "pageTitle", kind: "text", label: t("Title", "Judul"), default: "Page {page}", when: (p) => p.mode === "pages" },
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      const doc = await loadPdf(file, file.name);
      const count = doc.getPageCount();
      const mode = str(p, "mode", "list");
      const items =
        mode === "list"
          ? parseOutlineList(str(p, "list"), count)
          : mode === "pages"
            ? Array.from({ length: count }, (_, i) => ({ title: fillTokens(str(p, "pageTitle", "Page {page}"), { page: i + 1 }), page: i, children: [] }))
            : mode === "headings"
              ? pickHeadings(await headingsFromPdf(file))
              : [];
      if (mode === "headings" && !items.length) throw new KitError("No headings found. Try 'My list' instead.");
      writeOutline(doc, items);
      return { blob: await pdfBlob(doc), filename: `${stem(file.name)}_bookmarks.pdf`, source: file, note: `${items.length} bookmarks` };
    }),
};

/* ------------------------------------------------------------------ insert / replace pages */
export const insertPages: KitTool = {
  slug: "insert-pages-pdf",
  fields: [
    {
      key: "mode",
      kind: "segmented",
      label: t("Action", "Aksi"),
      default: "insert",
      options: [
        { value: "insert", label: t("Insert", "Sisipkan") },
        { value: "replace", label: t("Replace", "Ganti") },
      ],
    },
    { key: "other", kind: "file", accept: ".pdf,application/pdf", label: t("PDF to add", "PDF yang ditambahkan"), default: null },
    { key: "after", kind: "number", label: t("Insert after page (0 = at start)", "Sisipkan setelah halaman (0 = di awal)"), default: 0, min: 0, max: 99999, decimals: 0, when: (p) => p.mode === "insert" },
    { key: "range", kind: "text", label: t("Pages to replace", "Halaman yang diganti"), default: "1", when: (p) => p.mode === "replace" },
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      const other = fileParam(p, "other");
      if (!other) throw new KitError("Choose the PDF to insert in the settings panel.");
      const doc = await loadPdf(file, file.name);
      const add = await loadPdf(other, other.name);
      const copied = await doc.copyPages(add, add.getPageIndices());
      if (str(p, "mode") === "replace") {
        const idx = pageIndices(str(p, "range", "1"), doc.getPageCount());
        const at = Math.min(...idx);
        [...idx].sort((a, b) => b - a).forEach((i) => doc.removePage(i));
        copied.forEach((pg, k) => doc.insertPage(at + k, pg));
      } else {
        const at = Math.min(Math.max(0, Math.floor(num(p, "after"))), doc.getPageCount());
        copied.forEach((pg, k) => doc.insertPage(at + k, pg));
      }
      return { blob: await pdfBlob(doc), filename: `${stem(file.name)}_edited.pdf`, source: file, note: `${doc.getPageCount()} pages` };
    }),
};

/* ------------------------------------------------------------------ extract / delete pages */
export const extractPages: KitTool = {
  slug: "extract-pages-pdf",
  fields: [
    {
      key: "mode",
      kind: "segmented",
      label: t("Action", "Aksi"),
      default: "extract",
      options: [
        { value: "extract", label: t("Keep these pages", "Ambil halaman ini") },
        { value: "delete", label: t("Delete these pages", "Hapus halaman ini") },
      ],
    },
    pagesField("1-2", false),
    { key: "separate", kind: "toggle", label: t("One file per page", "Satu file per halaman"), default: false, advanced: true, when: (p) => p.mode === "extract" },
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      const src = await loadPdf(file, file.name);
      const picked = pageIndices(str(p, "pages", "1"), src.getPageCount());
      const keep = str(p, "mode") === "delete" ? src.getPageIndices().filter((i) => !picked.includes(i)) : picked;
      if (!keep.length) throw new KitError("That would leave no pages.");
      const make = async (idx: number[]) => {
        const out = await PDFDocument.create();
        (await out.copyPages(src, idx)).forEach((pg) => out.addPage(pg));
        return pdfBlob(out);
      };
      if (bool(p, "separate") && str(p, "mode") !== "delete") {
        return Promise.all(keep.map(async (i) => ({ blob: await make([i]), filename: `${stem(file.name)}_p${i + 1}.pdf`, source: file })));
      }
      return { blob: await make(keep), filename: `${stem(file.name)}_${str(p, "mode") === "delete" ? "trimmed" : "extract"}.pdf`, source: file, note: `${keep.length} pages` };
    }),
};

/* ------------------------------------------------------------------ crop */
/** Bounding box of non-white pixels (displayed orientation, y-down), or null when blank. */
export function inkBounds(data: Uint8ClampedArray, w: number, h: number, threshold = 245) {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] > 16 && (data[i] < threshold || data[i + 1] < threshold || data[i + 2] < threshold)) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

export async function renderPages(file: File, scale: number, each: (i: number, img: ImageData) => void | Promise<void>) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const c2d = canvas.getContext("2d", { willReadFrequently: true })!;
      c2d.fillStyle = "#fff";
      c2d.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: c2d, viewport: vp }).promise;
      await each(i - 1, c2d.getImageData(0, 0, canvas.width, canvas.height));
    }
  } finally {
    void doc.destroy();
  }
}

/** Set the crop box from margins given in the page's displayed orientation. */
function cropDisplayed(page: PDFPage, left: number, bottom: number, right: number, top: number) {
  const f = displayedFrame(page);
  const crop = page.getCropBox();
  const disp = { x: left, y: bottom, w: Math.max(10, f.w - left - right), h: Math.max(10, f.h - bottom - top) };
  const u = toUnrotated(disp, f.rot, crop.width, crop.height);
  page.setCropBox(crop.x + u.x, crop.y + u.y, u.w, u.h);
  page.setTrimBox(crop.x + u.x, crop.y + u.y, u.w, u.h);
}

export const cropPdf: KitTool = {
  slug: "crop-pdf",
  fields: [
    {
      key: "mode",
      kind: "segmented",
      label: t("Crop by", "Potong berdasarkan"),
      default: "auto",
      options: [
        { value: "auto", label: t("Trim white space", "Buang tepi putih") },
        { value: "margins", label: t("Exact margins", "Margin pasti") },
      ],
    },
    { key: "pad", kind: "number", label: t("Keep around content", "Sisakan di sekitar isi"), default: 4, unit: "mm", min: 0, max: 50, when: (p) => p.mode === "auto" },
    { key: "top", kind: "number", label: t("Top", "Atas"), default: 10, unit: "mm", min: 0, max: 500, when: (p) => p.mode === "margins" },
    { key: "bottom", kind: "number", label: t("Bottom", "Bawah"), default: 10, unit: "mm", min: 0, max: 500, when: (p) => p.mode === "margins" },
    { key: "left", kind: "number", label: t("Left", "Kiri"), default: 10, unit: "mm", min: 0, max: 500, when: (p) => p.mode === "margins" },
    { key: "right", kind: "number", label: t("Right", "Kanan"), default: 10, unit: "mm", min: 0, max: 500, when: (p) => p.mode === "margins" },
    pagesField(),
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      const doc = await loadPdf(file, file.name);
      const pages = doc.getPages();
      const picked = new Set(pageIndices(str(p, "pages", "all"), pages.length));
      if (str(p, "mode") === "margins") {
        for (const i of picked) cropDisplayed(pages[i], mm(num(p, "left")), mm(num(p, "bottom")), mm(num(p, "right")), mm(num(p, "top")));
      } else {
        const scale = 0.6;
        const pad = mm(num(p, "pad", 4));
        await renderPages(file, scale, (i, img) => {
          if (!picked.has(i)) return;
          const b = inkBounds(img.data, img.width, img.height);
          if (!b) return;
          const f = displayedFrame(pages[i]);
          const left = Math.max(0, b.x0 / scale - pad);
          const right = Math.max(0, f.w - b.x1 / scale - pad);
          const top = Math.max(0, b.y0 / scale - pad);
          const bottom = Math.max(0, f.h - b.y1 / scale - pad);
          cropDisplayed(pages[i], left, bottom, right, top);
        });
      }
      return { blob: await pdfBlob(doc), filename: `${stem(file.name)}_cropped.pdf`, source: file };
    }),
};

/* ------------------------------------------------------------------ rotate */
export const rotatePdf: KitTool = {
  slug: "rotate-pdf",
  fields: [
    {
      key: "angle",
      kind: "segmented",
      label: t("Turn", "Putar"),
      default: "90",
      options: [
        { value: "90", label: t("90° right", "90° kanan") },
        { value: "180", label: t("180°", "180°") },
        { value: "270", label: t("90° left", "90° kiri") },
      ],
    },
    {
      key: "only",
      kind: "select",
      label: t("Which pages", "Halaman mana"),
      default: "all",
      options: [
        { value: "all", label: t("All selected pages", "Semua halaman terpilih") },
        { value: "landscape", label: t("Only landscape pages", "Hanya halaman lanskap") },
        { value: "portrait", label: t("Only portrait pages", "Hanya halaman potret") },
      ],
    },
    pagesField(),
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      const doc = await loadPdf(file, file.name);
      const pages = doc.getPages();
      let turned = 0;
      for (const i of pageIndices(str(p, "pages", "all"), pages.length)) {
        const f = displayedFrame(pages[i]);
        const only = str(p, "only", "all");
        if ((only === "landscape" && f.w <= f.h) || (only === "portrait" && f.w > f.h)) continue;
        pages[i].setRotation(degrees((f.rot + Number(str(p, "angle", "90"))) % 360));
        turned++;
      }
      return { blob: await pdfBlob(doc), filename: `${stem(file.name)}_rotated.pdf`, source: file, note: `${turned} pages turned` };
    }),
};

/* ------------------------------------------------------------------ background */
/** Draw with pdf-lib, then move the new content stream in front of the page's own content. */
function drawBehind(page: PDFPage, draw: () => void) {
  draw();
  const contents = page.node.Contents();
  if (contents instanceof PDFArray && contents.size() > 1) {
    const last = contents.get(contents.size() - 1);
    contents.remove(contents.size() - 1);
    contents.insert(0, last);
  }
}

export const backgroundPdf: KitTool = {
  slug: "background-pdf",
  fields: [
    {
      key: "kind",
      kind: "segmented",
      label: t("Background", "Latar"),
      default: "color",
      options: [
        { value: "color", label: t("Colour", "Warna") },
        { value: "image", label: t("Image", "Gambar") },
        { value: "pdf", label: t("PDF page", "Halaman PDF") },
      ],
    },
    { key: "color", kind: "color", label: t("Colour", "Warna"), default: "#fff6e5", when: (p) => p.kind === "color" },
    { key: "art", kind: "file", accept: ".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf", label: t("Image or PDF", "Gambar atau PDF"), default: null, when: (p) => p.kind !== "color" },
    { key: "opacity", kind: "number", label: t("Opacity", "Opasitas"), default: 100, unit: "%", min: 5, max: 100 },
    pagesField(),
  ],
  run: async (files, p, ctx) => {
    const art = fileParam(p, "art");
    const kind = str(p, "kind", "color");
    if (kind !== "color" && !art) throw new KitError("Choose the background image or PDF in the settings panel.");
    return eachPdf(files, ctx, async (file) => {
      const doc = await loadPdf(file, file.name);
      const opacity = num(p, "opacity", 100) / 100;
      const bytes = art ? new Uint8Array(await art.arrayBuffer()) : null;
      const img =
        kind === "image" && bytes ? (art!.type === "image/png" || art!.name.toLowerCase().endsWith(".png") ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)) : null;
      const bgPage = kind === "pdf" && bytes ? (await doc.embedPdf(bytes, [0]))[0] : null;
      const pages = doc.getPages();
      for (const i of pageIndices(str(p, "pages", "all"), pages.length)) {
        const page = pages[i];
        const box = page.getCropBox();
        drawBehind(page, () => {
          if (img) page.drawImage(img, { x: box.x, y: box.y, width: box.width, height: box.height, opacity });
          else if (bgPage) page.drawPage(bgPage, { x: box.x, y: box.y, xScale: box.width / bgPage.width, yScale: box.height / bgPage.height, opacity });
          else page.drawRectangle({ x: box.x, y: box.y, width: box.width, height: box.height, color: hexColor(str(p, "color", "#fff6e5")), opacity });
        });
      }
      return { blob: await pdfBlob(doc), filename: `${stem(file.name)}_background.pdf`, source: file };
    });
  },
};

/* ------------------------------------------------------------------ stamps */
const STAMPS: Record<string, { en: string; id: string; color: [number, number, number] }> = {
  approved: { en: "APPROVED", id: "DISETUJUI", color: [0.09, 0.5, 0.27] },
  draft: { en: "DRAFT", id: "DRAF", color: [0.45, 0.45, 0.45] },
  confidential: { en: "CONFIDENTIAL", id: "RAHASIA", color: [0.75, 0.13, 0.17] },
  paid: { en: "PAID", id: "LUNAS", color: [0.09, 0.5, 0.27] },
  received: { en: "RECEIVED", id: "DITERIMA", color: [0.15, 0.3, 0.75] },
  void: { en: "VOID", id: "BATAL", color: [0.75, 0.13, 0.17] },
  copy: { en: "COPY", id: "SALINAN", color: [0.3, 0.3, 0.55] },
};

export const stampPdf: KitTool = {
  slug: "stamp-pdf",
  fields: [
    {
      key: "preset",
      kind: "select",
      label: t("Stamp", "Stempel"),
      default: "approved",
      options: [
        ...Object.entries(STAMPS).map(([value, s]) => ({ value, label: { en: s.en, id: s.id } })),
        { value: "custom", label: t("Custom text", "Teks sendiri") },
      ],
    },
    { key: "text", kind: "text", label: t("Stamp text", "Teks stempel"), default: "CHECKED", when: (p) => p.preset === "custom" },
    { key: "lang", kind: "segmented", label: t("Language", "Bahasa"), default: "id", options: [{ value: "id", label: t("Indonesian", "Indonesia") }, { value: "en", label: t("English", "Inggris") }], when: (p) => p.preset !== "custom" },
    { key: "dated", kind: "toggle", label: t("Add today's date", "Tambah tanggal hari ini"), default: true },
    { key: "pos", kind: "position", label: t("Position", "Posisi"), default: "tr" },
    {
      key: "on",
      kind: "segmented",
      label: t("On", "Di"),
      default: "first",
      options: [
        { value: "first", label: t("First page", "Halaman 1") },
        { value: "all", label: t("Every page", "Semua") },
        { value: "last", label: t("Last page", "Terakhir") },
      ],
    },
    { key: "scale", kind: "number", label: t("Size", "Ukuran"), default: 100, unit: "%", min: 40, max: 300, advanced: true },
    { key: "angle", kind: "number", label: t("Tilt", "Kemiringan"), default: -12, unit: "°", min: -45, max: 45, advanced: true },
    { key: "opacity", kind: "number", label: t("Opacity", "Opasitas"), default: 85, unit: "%", min: 10, max: 100, advanced: true },
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      const doc = await loadPdf(file, file.name);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const reg = await doc.embedFont(StandardFonts.Helvetica);
      const preset = STAMPS[str(p, "preset", "approved")];
      const label = encodable(bold, preset ? (str(p, "lang", "id") === "en" ? preset.en : preset.id) : str(p, "text", "CHECKED").toUpperCase());
      const [r, g, b] = preset?.color ?? [0.15, 0.3, 0.75];
      const color = rgb(r, g, b);
      const s = num(p, "scale", 100) / 100;
      const size = 20 * s;
      const pad = 8 * s;
      const dateText = bool(p, "dated") ? today() : "";
      const dateSize = 8 * s;
      const bw = Math.max(bold.widthOfTextAtSize(label, size), dateText ? reg.widthOfTextAtSize(dateText, dateSize) : 0) + pad * 2;
      const bh = size + pad * 2 + (dateText ? dateSize + 3 * s : 0);
      const theta = (num(p, "angle", -12) * Math.PI) / 180;
      const opacity = num(p, "opacity", 85) / 100;
      const pages = doc.getPages();
      const on = str(p, "on", "first");
      const targets = on === "all" ? pages.map((_, i) => i) : on === "last" ? [pages.length - 1] : [0];
      for (const i of targets) {
        const page = pages[i];
        const f = displayedFrame(page);
        const at = anchorBox(str(p, "pos", "tr") as Position9, f.w, f.h, bw, bh, mm(14));
        // Stamp-local point -> displayed (rotated about the box centre) -> PDF space.
        const cx = at.x + bw / 2;
        const cy = at.y + bh / 2;
        const place = (lx: number, ly: number) => {
          const dx = lx - bw / 2;
          const dy = ly - bh / 2;
          return f.toPdf(cx + dx * Math.cos(theta) - dy * Math.sin(theta), cy + dx * Math.sin(theta) + dy * Math.cos(theta));
        };
        const rot = degrees(f.angle + (theta * 180) / Math.PI);
        const o1 = place(0, 0);
        page.drawRectangle({ x: o1.x, y: o1.y, width: bw, height: bh, borderColor: color, borderWidth: 2.2 * s, opacity: 0, borderOpacity: opacity, rotate: rot });
        const o2 = place(3 * s, 3 * s);
        page.drawRectangle({ x: o2.x, y: o2.y, width: bw - 6 * s, height: bh - 6 * s, borderColor: color, borderWidth: 0.8 * s, opacity: 0, borderOpacity: opacity, rotate: rot });
        const tx = place((bw - bold.widthOfTextAtSize(label, size)) / 2, bh - pad - size * 0.8);
        page.drawText(label, { x: tx.x, y: tx.y, size, font: bold, color, opacity, rotate: rot });
        if (dateText) {
          const dx = place((bw - reg.widthOfTextAtSize(dateText, dateSize)) / 2, pad * 0.9);
          page.drawText(dateText, { x: dx.x, y: dx.y, size: dateSize, font: reg, color, opacity, rotate: rot });
        }
      }
      return { blob: await pdfBlob(doc), filename: `${stem(file.name)}_stamped.pdf`, source: file };
    }),
};

/* ------------------------------------------------------------------ flatten */
export const flattenPdf: KitTool = {
  slug: "flatten-pdf",
  fields: [
    {
      key: "mode",
      kind: "segmented",
      label: t("Flatten", "Ratakan"),
      default: "forms",
      options: [
        { value: "forms", label: t("Form fields", "Isian formulir") },
        { value: "raster", label: t("Whole page (print-safe)", "Seluruh halaman (aman cetak)") },
      ],
    },
    { key: "annots", kind: "toggle", label: t("Also remove comments and markups", "Hapus juga komentar dan markup"), default: false, when: (p) => p.mode === "forms" },
    { key: "dpi", kind: "number", label: t("Resolution", "Resolusi"), default: 200, unit: "dpi", min: 72, max: 600, decimals: 0, when: (p) => p.mode === "raster" },
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      if (str(p, "mode") === "raster") {
        const out = await PDFDocument.create();
        const dpi = num(p, "dpi", 200);
        await renderPages(file, dpi / 72, async (_i, img) => {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          canvas.getContext("2d")!.putImageData(img, 0, 0);
          const jpg = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), "image/jpeg", 0.9));
          const emb = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
          const w = (img.width * 72) / dpi;
          const h = (img.height * 72) / dpi;
          out.addPage([w, h]).drawImage(emb, { x: 0, y: 0, width: w, height: h });
        });
        return { blob: await pdfBlob(out), filename: `${stem(file.name)}_flat.pdf`, source: file };
      }
      const doc = await loadPdf(file, file.name);
      const fields = doc.getForm().getFields().length;
      if (fields) doc.getForm().flatten();
      if (bool(p, "annots")) for (const page of doc.getPages()) page.node.delete(PDFName.of("Annots"));
      return { blob: await pdfBlob(doc), filename: `${stem(file.name)}_flat.pdf`, source: file, note: `${fields} fields flattened` };
    }),
};

/* ------------------------------------------------------------------ sanitize */
function lookupDict(d: PDFDict | undefined, key: string): PDFDict | undefined {
  const v = d?.lookup(PDFName.of(key));
  return v instanceof PDFDict ? v : undefined;
}

function isJsAction(d: PDFDict | undefined): boolean {
  return d?.lookup(PDFName.of("S")) === PDFName.of("JavaScript");
}

export async function sanitizeDoc(doc: PDFDocument, o: { js: boolean; embedded: boolean; links: boolean; annots: boolean; metadata: boolean; forms: boolean }) {
  const removed: Record<string, number> = { scripts: 0, files: 0, links: 0, annotations: 0, metadata: 0 };
  const cat = doc.catalog;
  const names = lookupDict(cat, "Names");
  if (o.js) {
    if (names?.has(PDFName.of("JavaScript"))) {
      names.delete(PDFName.of("JavaScript"));
      removed.scripts++;
    }
    const open = cat.lookup(PDFName.of("OpenAction"));
    if (open instanceof PDFDict && isJsAction(open)) {
      cat.delete(PDFName.of("OpenAction"));
      removed.scripts++;
    }
    if (cat.has(PDFName.of("AA"))) {
      cat.delete(PDFName.of("AA"));
      removed.scripts++;
    }
  }
  if (o.embedded && names?.has(PDFName.of("EmbeddedFiles"))) {
    names.delete(PDFName.of("EmbeddedFiles"));
    removed.files++;
  }
  for (const page of doc.getPages()) {
    if (o.js && page.node.has(PDFName.of("AA"))) {
      page.node.delete(PDFName.of("AA"));
      removed.scripts++;
    }
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    if (o.annots) {
      removed.annotations += annots.size();
      page.node.delete(PDFName.of("Annots"));
      continue;
    }
    for (let i = annots.size() - 1; i >= 0; i--) {
      const a = annots.lookup(i);
      if (!(a instanceof PDFDict)) continue;
      const sub = a.lookup(PDFName.of("Subtype"));
      if ((o.links && sub === PDFName.of("Link")) || (o.embedded && sub === PDFName.of("FileAttachment"))) {
        annots.remove(i);
        removed[sub === PDFName.of("Link") ? "links" : "files"]++;
        continue;
      }
      if (o.js) {
        if (isJsAction(lookupDict(a, "A"))) {
          a.delete(PDFName.of("A"));
          removed.scripts++;
        }
        if (a.has(PDFName.of("AA"))) {
          a.delete(PDFName.of("AA"));
          removed.scripts++;
        }
      }
    }
  }
  if (o.js) {
    for (const field of doc.getForm().getFields()) {
      if (field.acroField.dict.has(PDFName.of("AA"))) {
        field.acroField.dict.delete(PDFName.of("AA"));
        removed.scripts++;
      }
    }
  }
  if (o.forms && doc.getForm().getFields().length) doc.getForm().flatten();
  if (o.metadata) {
    const info = doc.context.trailerInfo.Info;
    if (info) {
      doc.context.trailerInfo.Info = undefined;
      removed.metadata++;
    }
    if (cat.has(PDFName.of("Metadata"))) {
      cat.delete(PDFName.of("Metadata"));
      removed.metadata++;
    }
  }
  return removed;
}

export const sanitizePdf: KitTool = {
  slug: "sanitize-pdf",
  fields: [
    { key: "js", kind: "toggle", label: t("Scripts and auto-actions", "Skrip dan aksi otomatis"), default: true },
    { key: "embedded", kind: "toggle", label: t("Attached files", "File lampiran"), default: true },
    { key: "metadata", kind: "toggle", label: t("Author, title and hidden metadata", "Penulis, judul dan metadata tersembunyi"), default: true },
    { key: "links", kind: "toggle", label: t("Links", "Tautan"), default: false },
    { key: "annots", kind: "toggle", label: t("All comments and markups", "Semua komentar dan markup"), default: false, advanced: true },
    { key: "forms", kind: "toggle", label: t("Flatten form fields", "Ratakan isian formulir"), default: false, advanced: true },
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      const doc = await loadPdf(file, file.name);
      const r = await sanitizeDoc(doc, {
        js: bool(p, "js"),
        embedded: bool(p, "embedded"),
        links: bool(p, "links"),
        annots: bool(p, "annots"),
        metadata: bool(p, "metadata"),
        forms: bool(p, "forms"),
      });
      const note = Object.entries(r)
        .filter(([, n]) => n)
        .map(([k, n]) => `${n} ${k}`)
        .join(", ");
      return { blob: await pdfBlob(doc), filename: `${stem(file.name)}_clean.pdf`, source: file, note: note || "Nothing risky found" };
    }),
};

/* ------------------------------------------------------------------ attachments */
function fileSpecs(doc: PDFDocument): { name: string; spec: PDFDict }[] {
  const out: { name: string; spec: PDFDict }[] = [];
  const walk = (node: PDFDict | undefined) => {
    if (!node) return;
    const names = node.lookup(PDFName.of("Names"));
    if (names instanceof PDFArray) {
      for (let i = 0; i + 1 < names.size(); i += 2) {
        const spec = names.lookup(i + 1);
        const key = names.lookup(i);
        if (spec instanceof PDFDict) out.push({ name: key instanceof PDFString || key instanceof PDFHexString ? key.decodeText() : `file${i / 2 + 1}`, spec });
      }
    }
    const kids = node.lookup(PDFName.of("Kids"));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i) as PDFDict);
  };
  walk(lookupDict(lookupDict(doc.catalog, "Names"), "EmbeddedFiles"));
  for (const page of doc.getPages()) {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = 0; i < annots.size(); i++) {
      const a = annots.lookup(i);
      if (a instanceof PDFDict && a.lookup(PDFName.of("Subtype")) === PDFName.of("FileAttachment")) {
        const spec = lookupDict(a, "FS");
        if (spec) out.push({ name: "", spec });
      }
    }
  }
  return out;
}

export function listAttachments(doc: PDFDocument): { name: string; bytes: Uint8Array }[] {
  return fileSpecs(doc).flatMap(({ name, spec }, i) => {
    const ef = lookupDict(spec, "EF");
    const stream = ef?.lookup(PDFName.of("UF")) ?? ef?.lookup(PDFName.of("F"));
    if (!(stream instanceof PDFStream)) return [];
    const fname = spec.lookup(PDFName.of("UF")) ?? spec.lookup(PDFName.of("F"));
    const label = fname instanceof PDFString || fname instanceof PDFHexString ? fname.decodeText() : name || `attachment_${i + 1}`;
    return [{ name: label.replace(/[\\/]/g, "_"), bytes: decodePDFRawStream(stream as PDFRawStream).decode() }];
  });
}

export const attachmentsPdf: KitTool = {
  slug: "attachments-pdf",
  fields: [
    {
      key: "mode",
      kind: "segmented",
      label: t("Action", "Aksi"),
      default: "add",
      options: [
        { value: "add", label: t("Attach files", "Lampirkan file") },
        { value: "extract", label: t("Save attachments", "Ambil lampiran") },
      ],
    },
  ],
  run: async (files, p) => {
    const [first, ...rest] = files;
    if (!first?.name.toLowerCase().endsWith(".pdf")) throw new KitError("The first file must be the PDF.");
    const doc = await loadPdf(first, first.name);
    if (str(p, "mode") === "extract") {
      const found = listAttachments(doc);
      if (!found.length) throw new KitError("This PDF has no attachments.");
      return found.map((f) => ({ blob: new Blob([f.bytes.slice().buffer]), filename: f.name, source: first }));
    }
    if (!rest.length) throw new KitError("Add the files to attach after the PDF in the file list.");
    for (const f of rest) await doc.attach(new Uint8Array(await f.arrayBuffer()), f.name, { mimeType: f.type || "application/octet-stream", creationDate: new Date(f.lastModified) });
    return [{ blob: await pdfBlob(doc), filename: `${stem(first.name)}_with-attachments.pdf`, source: first, note: `${rest.length} files attached` }];
  },
};

/* ------------------------------------------------------------------ remove blank pages */
/** Share of pixels that carry ink (not near-white). */
export function inkRatio(data: Uint8ClampedArray, threshold = 240): number {
  let ink = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) if (data[i] < threshold || data[i + 1] < threshold || data[i + 2] < threshold) ink++;
  return n ? ink / n : 0;
}

export const removeBlankPages: KitTool = {
  slug: "remove-blank-pages-pdf",
  fields: [
    { key: "tolerance", kind: "number", label: t("Counts as blank below", "Dianggap kosong di bawah"), hint: t("Share of the page with ink", "Bagian halaman yang bertinta"), default: 0.3, unit: "%", min: 0, max: 5, step: 0.1, decimals: 2 },
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      const src = await loadPdf(file, file.name);
      const blank: number[] = [];
      await renderPages(file, 0.35, (i, img) => {
        if (inkRatio(img.data) * 100 < num(p, "tolerance", 0.3)) blank.push(i);
      });
      if (blank.length === src.getPageCount()) throw new KitError("Every page looks blank; nothing was removed.");
      [...blank].sort((a, b) => b - a).forEach((i) => src.removePage(i));
      return {
        blob: await pdfBlob(src),
        filename: `${stem(file.name)}_no-blanks.pdf`,
        source: file,
        note: blank.length ? `Removed pages ${blank.map((i) => i + 1).join(", ")}` : "No blank pages found",
      };
    }),
};

/* ------------------------------------------------------------------ redact by search (worker) */
export const redactSearch: KitTool = {
  slug: "redact-search-pdf",
  fields: [
    { key: "terms", kind: "textarea", label: t("Words to black out (one per line)", "Kata yang disensor (satu per baris)"), default: "", rows: 4 },
    { key: "emails", kind: "toggle", label: t("Email addresses", "Alamat email"), default: true },
    { key: "phones", kind: "toggle", label: t("Phone numbers", "Nomor telepon"), default: true },
    { key: "idnums", kind: "toggle", label: t("ID numbers (16-digit NIK)", "Nomor identitas (NIK 16 digit)"), default: true },
    { key: "cards", kind: "toggle", label: t("Card numbers", "Nomor kartu"), default: false },
    { key: "fill", kind: "segmented", label: t("Box colour", "Warna kotak"), default: "black", options: [{ value: "black", label: t("Black", "Hitam") }, { value: "white", label: t("White", "Putih") }], advanced: true },
  ],
  run: (files, p, ctx) =>
    eachPdf(files, ctx, async (file) => {
      if (!ctx.worker) {
        throw new KitError(
          "True redaction removes the text itself, which needs the FormaKnot worker. Turn off Browser-Only mode or connect a worker."
        );
      }
      const fd = new FormData();
      fd.append("file", file);
      fd.append(
        "options_json",
        JSON.stringify({
          terms: str(p, "terms").split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 200),
          presets: ["emails", "phones", "idnums", "cards"].filter((k) => bool(p, k)),
          fill: str(p, "fill", "black"),
        })
      );
      const r = await ctx.worker("/api/v1/pdf/redact-search", fd, `${stem(file.name)}_redacted.pdf`);
      return { blob: r.blob, filename: r.filename, source: file, engine: "fastapi-pymupdf-redact" };
    }),
};

export const ACROBAT_KITS: KitTool[] = [
  headerFooter,
  bates,
  bookmarks,
  insertPages,
  extractPages,
  cropPdf,
  rotatePdf,
  backgroundPdf,
  stampPdf,
  flattenPdf,
  sanitizePdf,
  attachmentsPdf,
  removeBlankPages,
  redactSearch,
];
