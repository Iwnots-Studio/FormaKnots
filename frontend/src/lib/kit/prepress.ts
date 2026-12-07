/** Print production+ kits: separations proof, preflight report, hairline fix, grayscale. */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { preflight as preflightLite } from "@/lib/print/extras";
import { renderPages } from "./acrobat";
import { encodable, loadPdf, pdfBlob, stem } from "./pdfKit";
import { KitError, num, type KitOutput, type KitTool, type L10n } from "./types";

const t = (en: string, id: string): L10n => ({ en, id });

/* ------------------------------------------------------------------ colour maths */
/** Estimated CMYK (0..1) from sRGB (0..255) with grey-component replacement. */
export function rgbToCmyk(r: number, g: number, b: number, gcr = 0.6): [number, number, number, number] {
  const c0 = 1 - r / 255;
  const m0 = 1 - g / 255;
  const y0 = 1 - b / 255;
  const k = Math.min(c0, m0, y0) * gcr;
  if (k >= 0.9999) return [0, 0, 0, 1];
  const s = 1 - k;
  return [(c0 - k) / s, (m0 - k) / s, (y0 - k) / s, k].map((v) => Math.min(1, Math.max(0, v))) as [number, number, number, number];
}

export interface InkStats {
  maxTac: number;
  overLimitShare: number;
  coverage: [number, number, number, number];
}

/** Per-plate ink maps and total-area-coverage stats for one rendered page. */
export function separate(data: Uint8ClampedArray, limitPct: number, gcr = 0.6) {
  const n = data.length / 4;
  const plates = [new Uint8ClampedArray(n), new Uint8ClampedArray(n), new Uint8ClampedArray(n), new Uint8ClampedArray(n)];
  const tac = new Float32Array(n);
  const sum = [0, 0, 0, 0];
  let maxTac = 0;
  let over = 0;
  for (let i = 0; i < n; i++) {
    const cmyk = rgbToCmyk(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], gcr);
    let total = 0;
    for (let p = 0; p < 4; p++) {
      plates[p][i] = Math.round(cmyk[p] * 255);
      sum[p] += cmyk[p];
      total += cmyk[p];
    }
    tac[i] = total * 100;
    if (tac[i] > maxTac) maxTac = tac[i];
    if (tac[i] > limitPct) over++;
  }
  const stats: InkStats = { maxTac, overLimitShare: n ? over / n : 0, coverage: sum.map((s) => (n ? s / n : 0)) as InkStats["coverage"] };
  return { plates, tac, stats };
}

const PLATE_RGB: [number, number, number][] = [
  [0, 174, 239],
  [236, 0, 140],
  [255, 221, 0],
  [35, 31, 32],
];

function canvasPng(w: number, h: number, paint: (img: ImageData) => void): Promise<Uint8Array> {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  paint(img);
  ctx.putImageData(img, 0, 0);
  return new Promise((res) => c.toBlob(async (b) => res(new Uint8Array(await b!.arrayBuffer())), "image/png"));
}

export const separations: KitTool = {
  slug: "separations-pdf",
  fields: [
    { key: "limit", kind: "number", label: t("Total ink limit", "Batas total tinta"), hint: t("Coated paper ~300%, uncoated ~260%", "Kertas coated ~300%, uncoated ~260%"), default: 300, unit: "%", min: 160, max: 400, decimals: 0 },
    { key: "dpi", kind: "number", label: t("Detail", "Detail"), default: 72, unit: "dpi", min: 36, max: 150, decimals: 0, advanced: true },
  ],
  run: async (files, p, ctx) => {
    const out: KitOutput[] = [];
    for (const file of files) {
      const proof = await PDFDocument.create();
      const font = await proof.embedFont(StandardFonts.Helvetica);
      const bold = await proof.embedFont(StandardFonts.HelveticaBold);
      const limit = num(p, "limit", 300);
      const summary: string[] = [];
      await renderPages(file, num(p, "dpi", 72) / 72, async (i, img) => {
        const { plates, tac, stats } = separate(img.data, limit);
        const W = 842;
        const H = 595;
        const page = proof.addPage([W, H]);
        page.drawText(encodable(bold, `${file.name} · page ${i + 1}`), { x: 28, y: H - 34, size: 12, font: bold });
        page.drawText(
          `Estimate from screen colours. Max total ink ${Math.round(stats.maxTac)}% · ${(stats.overLimitShare * 100).toFixed(2)}% of the page above ${limit}%`,
          { x: 28, y: H - 50, size: 8.5, font, color: rgb(0.35, 0.35, 0.35) }
        );
        const cells = ["Composite", "Cyan", "Magenta", "Yellow", "Black", `Total ink > ${limit}%`];
        const cw = (W - 28 * 2 - 16 * 2) / 3;
        const chH = (H - 80 - 28 - 20 - 16) / 2;
        for (let c = 0; c < 6; c++) {
          const png = await canvasPng(img.width, img.height, (o) => {
            for (let k = 0; k < img.width * img.height; k++) {
              let r: number, g: number, b: number;
              if (c === 0) [r, g, b] = [img.data[k * 4], img.data[k * 4 + 1], img.data[k * 4 + 2]];
              else if (c <= 4) {
                const ink = plates[c - 1][k] / 255;
                const [pr, pg, pb] = PLATE_RGB[c - 1];
                [r, g, b] = [255 - ink * (255 - pr), 255 - ink * (255 - pg), 255 - ink * (255 - pb)];
              } else {
                const v = tac[k];
                if (v > limit) [r, g, b] = [230, 40, 50];
                else if (v > limit - 40) [r, g, b] = [250, 190, 40];
                else {
                  const shade = 255 - Math.round((v / 400) * 140);
                  [r, g, b] = [shade, shade, shade];
                }
              }
              o.data.set([r, g, b, 255], k * 4);
            }
          });
          const emb = await proof.embedPng(png);
          const col = c % 3;
          const row = Math.floor(c / 3);
          const x0 = 28 + col * (cw + 16);
          const yTop = H - 80 - row * (chH + 20 + 16);
          const s = Math.min(cw / emb.width, chH / emb.height);
          page.drawImage(emb, { x: x0 + (cw - emb.width * s) / 2, y: yTop - chH + (chH - emb.height * s) / 2, width: emb.width * s, height: emb.height * s });
          const pct = c >= 1 && c <= 4 ? ` · ${Math.round(stats.coverage[c - 1] * 100)}% avg` : "";
          page.drawText(`${cells[c]}${pct}`, { x: x0, y: yTop - chH - 13, size: 9, font: bold });
        }
        summary.push(`p${i + 1}: ${Math.round(stats.maxTac)}%`);
        ctx.onProgress(Math.min(95, 10 + i * 5));
      });
      out.push({ blob: await pdfBlob(proof), filename: `${stem(file.name)}_separations.pdf`, source: file, note: `Max total ink ${summary.join(", ")}` });
    }
    return out;
  },
};

/* ------------------------------------------------------------------ report writer */
type Row = string[];

/** Minimal tabular report PDF (A4) with automatic page breaks. */
export async function reportPdf(title: string, blocks: ({ heading: string } | { text: string; tone?: "ok" | "warn" | "error" } | { table: Row[]; widths: number[] })[]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const M = 40;
  let page: PDFPage = doc.addPage([595, 842]);
  let y = 842 - M;
  const need = (h: number) => {
    if (y - h < M) {
      page = doc.addPage([595, 842]);
      y = 842 - M;
    }
  };
  const line = (text: string, f: PDFFont, size: number, x = M, color = rgb(0.1, 0.1, 0.1)) => {
    page.drawText(encodable(f, text), { x, y, size, font: f, color });
  };
  need(30);
  line(title, bold, 16);
  y -= 26;
  for (const b of blocks) {
    if ("heading" in b) {
      need(30);
      y -= 8;
      line(b.heading, bold, 11.5);
      y -= 18;
    } else if ("text" in b) {
      const color = b.tone === "error" ? rgb(0.75, 0.13, 0.17) : b.tone === "warn" ? rgb(0.6, 0.36, 0) : b.tone === "ok" ? rgb(0.1, 0.48, 0.3) : rgb(0.2, 0.2, 0.2);
      for (const chunk of wrap(b.text, font, 9.5, 595 - 2 * M)) {
        need(14);
        line(chunk, font, 9.5, M, color);
        y -= 13.5;
      }
    } else {
      for (const [ri, row] of b.table.entries()) {
        need(15);
        let x = M;
        row.forEach((cell, ci) => {
          const w = b.widths[ci];
          let s = encodable(font, cell);
          while (s.length > 1 && (ri === 0 ? bold : font).widthOfTextAtSize(s, 9) > w - 6) s = s.slice(0, -2) + "…";
          page.drawText(s, { x, y, size: 9, font: ri === 0 ? bold : font, color: rgb(0.15, 0.15, 0.15) });
          x += w;
        });
        if (ri === 0) page.drawLine({ start: { x: M, y: y - 4 }, end: { x: 595 - M, y: y - 4 }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
        y -= ri === 0 ? 16 : 13.5;
      }
      y -= 6;
    }
  }
  return pdfBlob(doc);
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (font.widthOfTextAtSize(encodable(font, next), size) > width && cur) {
      out.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

/* ------------------------------------------------------------------ preflight report */
export interface PreflightIssue {
  severity: "error" | "warn" | "info";
  message: string;
  page?: number;
}

export interface PreflightPro {
  engine: "worker" | "browser";
  pages: { index: number; width_mm: number; height_mm: number; rotation: number; bleed_mm: number; min_ppi: number | null; hairlines: number }[];
  fonts: { name: string; embedded: boolean; subset: boolean }[];
  spot_colors: string[];
  issues: PreflightIssue[];
}

async function preflightInBrowser(file: File, wantBleed: number): Promise<PreflightPro> {
  const doc = await loadPdf(file, file.name);
  const r = preflightLite(doc, wantBleed);
  const issues: PreflightIssue[] = [];
  if (r.mixedSizes) issues.push({ severity: "warn", message: "Pages have different sizes." });
  for (const pg of r.pages) {
    if (wantBleed > 0 && pg.bleedMm + 0.05 < wantBleed) issues.push({ severity: "error", page: pg.index + 1, message: `Bleed is ${pg.bleedMm} mm, ${wantBleed} mm needed.` });
    if (pg.rotation % 360) issues.push({ severity: "info", page: pg.index + 1, message: `Page carries a ${pg.rotation}° rotation flag.` });
  }
  if (r.fontsNotEmbedded.length) issues.push({ severity: "error", message: `Fonts not embedded: ${r.fontsNotEmbedded.join(", ")}.` });
  issues.push({ severity: "info", message: "Image resolution, colour spaces and hairlines need the worker; they were not checked." });
  return {
    engine: "browser",
    pages: r.pages.map((pg) => ({ index: pg.index, width_mm: pg.wMm, height_mm: pg.hMm, rotation: pg.rotation, bleed_mm: pg.bleedMm, min_ppi: null, hairlines: 0 })),
    fonts: r.fontsNotEmbedded.map((name) => ({ name, embedded: false, subset: false })),
    spot_colors: [],
    issues,
  };
}

export const preflightPro: KitTool = {
  slug: "preflight-pdf",
  fields: [
    { key: "bleed", kind: "number", label: t("Required bleed", "Bleed yang diminta"), default: 3, unit: "mm", min: 0, max: 10, step: 0.5 },
    { key: "ppi", kind: "number", label: t("Minimum image resolution", "Resolusi gambar minimum"), default: 240, unit: "ppi", min: 72, max: 600, decimals: 0 },
    { key: "line", kind: "number", label: t("Thinnest printable line", "Garis tertipis yang tercetak"), default: 0.25, unit: "pt", min: 0.05, max: 1, step: 0.05, advanced: true },
  ],
  run: async (files, p, ctx) => {
    const out: KitOutput[] = [];
    for (const file of files) {
      let rep: PreflightPro;
      if (ctx.worker) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("options_json", JSON.stringify({ want_bleed_mm: num(p, "bleed", 3), min_ppi: num(p, "ppi", 240), min_line_pt: num(p, "line", 0.25) }));
        rep = JSON.parse(await (await ctx.worker("/api/v1/pdf/preflight", fd, "preflight.json")).blob.text()) as PreflightPro;
      } else {
        rep = await preflightInBrowser(file, num(p, "bleed", 3));
      }
      const errors = rep.issues.filter((i) => i.severity === "error").length;
      const warns = rep.issues.filter((i) => i.severity === "warn").length;
      const verdict = errors ? `${errors} problems to fix before printing, ${warns} warnings.` : warns ? `Printable, with ${warns} warnings worth a look.` : "Ready to print: no problems found.";
      const blob = await reportPdf(`Preflight report · ${file.name}`, [
        { text: `${new Date().toLocaleString()} · checked ${rep.engine === "worker" ? "with the FormaKnot worker (full)" : "in the browser (basic)"}` },
        { text: verdict, tone: errors ? "error" : warns ? "warn" : "ok" },
        { heading: "Findings" },
        ...(rep.issues.length
          ? rep.issues.map((i) => ({ text: `${i.severity.toUpperCase()}${i.page ? ` · page ${i.page}` : ""} · ${i.message}`, tone: i.severity === "info" ? undefined : i.severity }))
          : [{ text: "None.", tone: "ok" as const }]),
        { heading: "Pages" },
        {
          widths: [50, 120, 70, 90, 90, 95],
          table: [
            ["Page", "Trim (mm)", "Bleed", "Lowest ppi", "Hairlines", "Rotation"],
            ...rep.pages.map((pg) => [
              String(pg.index + 1),
              `${pg.width_mm} × ${pg.height_mm}`,
              `${pg.bleed_mm} mm`,
              pg.min_ppi === null ? "—" : String(Math.round(pg.min_ppi)),
              String(pg.hairlines),
              `${pg.rotation}°`,
            ]),
          ],
        },
        ...(rep.fonts.length
          ? [
              { heading: "Fonts" },
              { widths: [300, 100, 115], table: [["Font", "Embedded", "Subset"], ...rep.fonts.map((f) => [f.name, f.embedded ? "yes" : "NO", f.subset ? "yes" : "no"])] },
            ]
          : []),
        ...(rep.spot_colors.length ? [{ heading: "Spot colours" }, { text: rep.spot_colors.join(", ") }] : []),
      ]);
      out.push({ blob, filename: `${stem(file.name)}_preflight.pdf`, source: file, note: verdict, engine: rep.engine === "worker" ? "fastapi-pymupdf-preflight" : "browser-pdf-lib" });
    }
    return out;
  },
};

/* ------------------------------------------------------------------ worker fixes */
export const fixHairlines: KitTool = {
  slug: "fix-hairlines-pdf",
  fields: [{ key: "min", kind: "number", label: t("Make lines at least", "Tebalkan garis minimal"), default: 0.25, unit: "pt", min: 0.1, max: 2, step: 0.05 }],
  run: async (files, p, ctx) => {
    if (!ctx.worker) throw new KitError("Fixing hairlines rewrites the drawing instructions, which needs the FormaKnot worker. Turn off Browser-Only mode or connect a worker.");
    const out: KitOutput[] = [];
    for (const file of files) {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("options_json", JSON.stringify({ min_pt: num(p, "min", 0.25) }));
      const r = await ctx.worker("/api/v1/pdf/fix-hairlines", fd, `${stem(file.name)}_lines-fixed.pdf`);
      out.push({ blob: r.blob, filename: r.filename, source: file, engine: "fastapi-pikepdf" });
    }
    return out;
  },
};

async function rasterGray(file: File, dpi: number): Promise<Blob> {
  const doc = await PDFDocument.create();
  await renderPages(file, dpi / 72, async (_i, img) => {
    for (let k = 0; k < img.data.length; k += 4) {
      const v = Math.round(0.2126 * img.data[k] + 0.7152 * img.data[k + 1] + 0.0722 * img.data[k + 2]);
      img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
    }
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    c.getContext("2d")!.putImageData(img, 0, 0);
    const jpg = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/jpeg", 0.9));
    const emb = await doc.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
    const w = (img.width * 72) / dpi;
    const h = (img.height * 72) / dpi;
    doc.addPage([w, h]).drawImage(emb, { x: 0, y: 0, width: w, height: h });
  });
  return pdfBlob(doc);
}

export const grayscale: KitTool = {
  slug: "grayscale-pdf",
  fields: [{ key: "dpi", kind: "number", label: t("Resolution if converted in the browser", "Resolusi bila diubah di browser"), default: 200, unit: "dpi", min: 96, max: 400, decimals: 0, advanced: true }],
  run: async (files, p, ctx) => {
    const out: KitOutput[] = [];
    for (const file of files) {
      if (ctx.worker) {
        try {
          const fd = new FormData();
          fd.append("file", file);
          const r = await ctx.worker("/api/v1/pdf/grayscale", fd, `${stem(file.name)}_gray.pdf`);
          out.push({ blob: r.blob, filename: r.filename, source: file, engine: "fastapi-ghostscript" });
          continue;
        } catch {
          // worker without Ghostscript: fall back to the browser raster path below
        }
      }
      out.push({
        blob: await rasterGray(file, num(p, "dpi", 200)),
        filename: `${stem(file.name)}_gray.pdf`,
        source: file,
        engine: "browser-raster-gray",
        note: "Converted as images in the browser: text is no longer selectable.",
      });
    }
    return out;
  },
};

export const PREPRESS_KITS: KitTool[] = [separations, preflightPro, fixHairlines, grayscale];
