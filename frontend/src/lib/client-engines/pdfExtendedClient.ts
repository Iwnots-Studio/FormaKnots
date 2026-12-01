import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
  rgb,
} from "pdf-lib";
import type { PdfCompareResult, PdfFormFieldInfo } from "@/lib/api/client";
import {
  exportStudioPdfInBrowser,
  parsePageRangeClient,
  type StudioAnnotationItem,
} from "./pdfClient";

async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.06,
    Number.isFinite(g) ? g : 0.09,
    Number.isFinite(b) ? b : 0.16,
  ];
}

async function renderPdfPagesCompact(
  rawBytes: ArrayBuffer,
  options: {
    dpi: number;
    quality01: number;
    grayscale?: boolean;
    stripMetadata?: boolean;
    contrastBoost?: boolean;
  },
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: rawBytes.slice(0) }).promise;
  const out = await PDFDocument.create();
  if (options.stripMetadata) {
    out.setTitle("");
    out.setAuthor("");
    out.setSubject("");
    out.setKeywords([]);
  }
  out.setProducer("FormaKnot by IWNOTS");

  const scale = Math.max(0.75, Math.min(3.5, options.dpi / 72));
  try {
    for (let p = 1; p <= doc.numPages; p += 1) {
      const page = await doc.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const filters: string[] = [];
      if (options.grayscale) filters.push("grayscale(100%)");
      if (options.contrastBoost) filters.push("contrast(112%)");
      if (filters.length > 0 && "filter" in ctx) {
        ctx.filter = filters.join(" ");
      }

      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      ctx.filter = "none";

      const jpgBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Image encode failed"))),
          "image/jpeg",
          Math.max(0.15, Math.min(0.95, options.quality01))
        );
      });
      const jpgBytes = await jpgBlob.arrayBuffer();
      const embedded = await out.embedJpg(jpgBytes);
      const newPage = out.addPage([baseVp.width, baseVp.height]);
      newPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseVp.width,
        height: baseVp.height,
      });
      onProgress?.(Math.min(95, Math.round((p / doc.numPages) * 90)));
    }
  } finally {
    await doc.destroy();
  }

  const outBytes = await out.save({ useObjectStreams: true });
  onProgress?.(100);
  return new Blob([new Uint8Array(outBytes)], { type: "application/pdf" });
}

export async function compressPdfInBrowser(
  file: File,
  options: {
    mode: "basic" | "strong" | "target_size" | "custom";
    targetBytes?: number | null;
    dpi?: number;
    quality?: number;
    grayscale?: boolean;
    stripMetadata?: boolean;
  },
  onProgress?: (pct: number) => void
): Promise<{
  blob: Blob;
  originalBytes: number;
  outputBytes: number;
  savedPercent: number;
  targetReached: boolean | null;
  engineUsed: string;
}> {
  const buf = await file.arrayBuffer();
  let outBlob: Blob;
  let targetReached: boolean | null = null;
  let engine = "browser-pdfjs-compress";

  if (options.mode === "basic") {
    const src = await PDFDocument.load(buf);
    if (options.stripMetadata) {
      src.setTitle("");
      src.setAuthor("");
      src.setSubject("");
      src.setKeywords([]);
    }
    const streamBytes = await src.save({ useObjectStreams: true });
    const streamBlob = new Blob([new Uint8Array(streamBytes)], { type: "application/pdf" });
    if (streamBlob.size < file.size * 0.92) {
      outBlob = streamBlob;
      engine = "browser-pdf-lib-stream";
    } else {
      const compact = await renderPdfPagesCompact(
        buf,
        {
          dpi: 135,
          quality01: 0.82,
          grayscale: options.grayscale,
          stripMetadata: options.stripMetadata,
        },
        onProgress
      );
      outBlob = compact.size <= file.size || options.stripMetadata ? compact : streamBlob;
    }
  } else if (options.mode === "target_size" && options.targetBytes) {
    const target = Math.max(1024, options.targetBytes);
    if (!options.grayscale) {
      const quickDoc = await PDFDocument.load(buf);
      if (options.stripMetadata) {
        quickDoc.setTitle("");
        quickDoc.setAuthor("");
        quickDoc.setSubject("");
        quickDoc.setKeywords([]);
      }
      const quickBytes = await quickDoc.save({ useObjectStreams: true });
      const quickBlob = new Blob([new Uint8Array(quickBytes)], { type: "application/pdf" });
      if (quickBlob.size <= target) {
        onProgress?.(100);
        const savedQuick = Math.max(0, file.size - quickBlob.size);
        return {
          blob: quickBlob,
          originalBytes: file.size,
          outputBytes: quickBlob.size,
          savedPercent: file.size > 0 ? Number(((savedQuick / file.size) * 100).toFixed(2)) : 0,
          targetReached: true,
          engineUsed: "browser-pdf-lib-stream",
        };
      }
    }

    let lo = 22;
    let hi = 88;
    let bestUnder: Blob | null = null;
    let smallest: Blob | null = null;

    for (let step = 0; step < 5 && lo <= hi; step += 1) {
      const q = Math.floor((lo + hi) / 2);
      const dpi = q < 45 ? 82 : q < 70 ? 105 : 130;
      const cand = await renderPdfPagesCompact(
        buf,
        {
          dpi,
          quality01: q / 100,
          grayscale: options.grayscale,
          stripMetadata: options.stripMetadata,
        },
        (p) => onProgress?.(Math.round(p * 0.85))
      );
      if (!smallest || cand.size < smallest.size) smallest = cand;
      if (cand.size <= target) {
        bestUnder = cand;
        lo = q + 1;
      } else {
        hi = q - 1;
      }
    }

    if (bestUnder) {
      outBlob = bestUnder;
      targetReached = true;
    } else {
      outBlob =
        smallest ||
        (await renderPdfPagesCompact(buf, {
          dpi: 72,
          quality01: 0.25,
          grayscale: true,
          stripMetadata: options.stripMetadata,
        }));
      targetReached = outBlob.size <= target;
    }
    engine = "browser-pdfjs-target";
  } else {
    const dpi = options.mode === "strong" ? 105 : Math.max(60, Math.min(300, options.dpi || 135));
    const q = options.mode === "strong" ? 56 : Math.max(20, Math.min(95, options.quality || 78));
    outBlob = await renderPdfPagesCompact(
      buf,
      {
        dpi,
        quality01: q / 100,
        grayscale: options.grayscale,
        stripMetadata: options.stripMetadata,
      },
      onProgress
    );
  }

  onProgress?.(100);
  const saved = Math.max(0, file.size - outBlob.size);
  const savedPercent = file.size > 0 ? Number(((saved / file.size) * 100).toFixed(2)) : 0;
  return {
    blob: outBlob,
    originalBytes: file.size,
    outputBytes: outBlob.size,
    savedPercent,
    targetReached,
    engineUsed: engine,
  };
}

export async function addPageNumbersInBrowser(
  file: File,
  options: {
    position: "bottom-center" | "bottom-right" | "bottom-left" | "top-right";
    template: string;
    startNum: number;
    fontSize: number;
    colorHex: string;
    marginPt: number;
  }
): Promise<Blob> {
  const doc = await PDFDocument.load(await file.arrayBuffer());
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [r, g, b] = hexToRgbTuple(options.colorHex || "#334155");
  const pages = doc.getPages();
  const totalDisplay = pages.length + options.startNum - 1;

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const num = options.startNum + idx;
    const label = (options.template || "{page} / {total}")
      .replace(/\{page\}/g, String(num))
      .replace(/\{total\}/g, String(totalDisplay));
    const tw = font.widthOfTextAtSize(label, options.fontSize);
    const margin = Math.max(8, options.marginPt);

    let x = Math.max(margin, (width - tw) / 2);
    let y = margin;
    if (options.position === "bottom-right") {
      x = Math.max(margin, width - margin - tw);
    } else if (options.position === "bottom-left") {
      x = margin;
    } else if (options.position === "top-right") {
      x = Math.max(margin, width - margin - tw);
      y = Math.max(margin, height - margin - options.fontSize);
    }

    page.drawText(label, {
      x,
      y,
      size: options.fontSize,
      font,
      color: rgb(r, g, b),
    });
  });

  const out = await doc.save();
  return new Blob([new Uint8Array(out)], { type: "application/pdf" });
}

export async function layoutPdfInBrowser(
  file: File,
  options: {
    cropLeftPt: number;
    cropRightPt: number;
    cropTopPt: number;
    cropBottomPt: number;
    nup: 1 | 2 | 4;
    pageSize: "A4" | "Letter";
  }
): Promise<Blob> {
  const src = await PDFDocument.load(await file.arrayBuffer());
  const croppedDoc = await PDFDocument.create();
  const pages = await croppedDoc.copyPages(src, src.getPageIndices());

  for (const p of pages) {
    const { width, height } = p.getSize();
    const l = Math.max(0, options.cropLeftPt);
    const b = Math.max(0, options.cropBottomPt);
    const w = Math.max(24, width - l - Math.max(0, options.cropRightPt));
    const h = Math.max(24, height - b - Math.max(0, options.cropTopPt));
    if (l > 0 || b > 0 || options.cropRightPt > 0 || options.cropTopPt > 0) {
      p.setCropBox(l, b, w, h);
    }
    croppedDoc.addPage(p);
  }

  if (options.nup === 1) {
    const out = await croppedDoc.save();
    return new Blob([new Uint8Array(out)], { type: "application/pdf" });
  }

  const baseDims: Record<"A4" | "Letter", [number, number]> = {
    A4: [595.28, 841.89],
    Letter: [612, 792],
  };
  let [sw, sh] = baseDims[options.pageSize] || baseDims.A4;
  const cols = 2;
  const rows = options.nup === 2 ? 1 : 2;
  if (options.nup === 2) {
    [sw, sh] = [sh, sw];
  }

  const nupDoc = await PDFDocument.create();
  const allCropped = croppedDoc.getPages();
  const perSheet = cols * rows;
  const cellW = sw / cols;
  const cellH = sh / rows;

  for (let start = 0; start < allCropped.length; start += perSheet) {
    const sheet = nupDoc.addPage([sw, sh]);
    for (let slot = 0; slot < perSheet; slot += 1) {
      const idx = start + slot;
      if (idx >= allCropped.length) break;
      const srcPage = allCropped[idx];
      if (!srcPage.node.Contents()) continue;
      const embedded = await nupDoc.embedPage(srcPage);
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const boxW = Math.max(20, cellW - 16);
      const boxH = Math.max(20, cellH - 16);
      const scale = Math.min(boxW / Math.max(1, embedded.width), boxH / Math.max(1, embedded.height));
      const dw = embedded.width * scale;
      const dh = embedded.height * scale;
      const x = col * cellW + (cellW - dw) / 2;
      const y = sh - (row + 1) * cellH + (cellH - dh) / 2;
      sheet.drawPage(embedded, { x, y, width: dw, height: dh });
    }
  }

  const out = await nupDoc.save();
  return new Blob([new Uint8Array(out)], { type: "application/pdf" });
}

export async function pdfToImagesInBrowser(
  file: File,
  options: {
    format: "png" | "jpg" | "webp";
    dpi: number;
    pageRange: string;
    upscaleFactor?: number;
  },
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const indices = parsePageRangeClient(options.pageRange || "all", doc.numPages);
  const zip = new JSZip();
  const stem = file.name.replace(/\.[^.]+$/, "");
  const mime =
    options.format === "jpg" ? "image/jpeg" : options.format === "webp" ? "image/webp" : "image/png";
  const factor = Math.max(1, Math.min(2.5, options.upscaleFactor || 1));
  const scale = Math.min(4, (Math.max(72, options.dpi || 150) / 72) * factor);

  try {
    for (let i = 0; i < indices.length; i += 1) {
      const pageNum = indices[i] + 1;
      const page = await doc.getPage(pageNum);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Encode failed"))), mime, 0.92);
      });
      zip.file(`${stem}_page_${pageNum}.${options.format}`, await blob.arrayBuffer());
      onProgress?.(Math.min(95, Math.round(((i + 1) / indices.length) * 90)));
    }
  } finally {
    await doc.destroy();
  }

  const zipBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  onProgress?.(100);
  return zipBlob;
}

export async function upscalePdfInBrowser(
  file: File,
  options: {
    targetDpi: number;
    scaleFactor: number;
    enhanceContrast?: boolean;
  },
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const effDpi = Math.min(280, Math.round(Math.max(120, options.targetDpi) * Math.min(1.8, Math.max(1, options.scaleFactor))));
  return renderPdfPagesCompact(
    await file.arrayBuffer(),
    {
      dpi: effDpi,
      quality01: 0.92,
      contrastBoost: options.enhanceContrast !== false,
    },
    onProgress
  );
}

export async function extractPdfTextInBrowser(
  file: File,
  targetFormat: "txt" | "md" | "html",
  pageRange = "all"
): Promise<{ blob: Blob; filename: string; textPreview: string }> {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const indices = parsePageRangeClient(pageRange, doc.numPages);
  const stem = file.name.replace(/\.[^.]+$/, "");
  const parts: string[] = [];

  try {
    for (const idx of indices) {
      const page = await doc.getPage(idx + 1);
      const tc = await page.getTextContent();
      const text = tc.items
        .map((it) => (it && typeof it === "object" && "str" in it ? String((it as { str: unknown }).str || "") : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (targetFormat === "md") {
        parts.push(`## Page ${idx + 1}\n\n${text}`);
      } else if (targetFormat === "html") {
        parts.push(`<section><h2>Page ${idx + 1}</h2><p>${text.replace(/</g, "&lt;")}</p></section>`);
      } else {
        parts.push(`--- Page ${idx + 1} ---\n${text}`);
      }
    }
  } finally {
    await doc.destroy();
  }

  const joined = parts.join(targetFormat === "html" ? "\n<hr/>\n" : "\n\n");
  const mime =
    targetFormat === "html" ? "text/html" : targetFormat === "md" ? "text/markdown" : "text/plain";
  return {
    blob: new Blob([joined], { type: mime }),
    filename: `${stem}.${targetFormat}`,
    textPreview: joined,
  };
}

export async function comparePdfsInBrowser(
  fileA: File,
  fileB: File,
  maxPages = 8
): Promise<PdfCompareResult> {
  const pdfjs = await loadPdfJs();
  const docA = await pdfjs.getDocument({ data: await fileA.arrayBuffer() }).promise;
  const docB = await pdfjs.getDocument({ data: await fileB.arrayBuffer() }).promise;

  try {
    const pagesA = docA.numPages;
    const pagesB = docB.numPages;
    const limit = Math.min(Math.max(pagesA, pagesB), maxPages);
    const changedPages: number[] = [];
    const textDiffs: Array<{ page: number; diff: string }> = [];
    const visualDiffs: PdfCompareResult["visual_diffs"] = [];
    const simScores: number[] = [];

    for (let idx = 0; idx < limit; idx += 1) {
      const pageNum = idx + 1;
      const pA = idx < pagesA ? await docA.getPage(pageNum) : null;
      const pB = idx < pagesB ? await docB.getPage(pageNum) : null;

      const textA = pA
        ? (await pA.getTextContent()).items
            .map((it) => ("str" in it ? String((it as { str: unknown }).str || "") : ""))
            .join(" ")
            .trim()
        : "";
      const textB = pB
        ? (await pB.getTextContent()).items
            .map((it) => ("str" in it ? String((it as { str: unknown }).str || "") : ""))
            .join(" ")
            .trim()
        : "";

      const wordsA = new Set(textA.split(/\s+/).filter(Boolean));
      const wordsB = new Set(textB.split(/\s+/).filter(Boolean));
      const union = new Set([...wordsA, ...wordsB]).size;
      const common = [...wordsA].filter((w) => wordsB.has(w)).length;
      const ratio = union === 0 ? 100 : Math.round((common / union) * 10000) / 100;
      simScores.push(ratio);

      if (textA !== textB) {
        changedPages.push(pageNum);
        textDiffs.push({
          page: pageNum,
          diff: `- A: ${textA.slice(0, 320)}\n+ B: ${textB.slice(0, 320)}`,
        });
      }

      if (pA && pB) {
        const vpA = pA.getViewport({ scale: 1.0 });
        const vpB = pB.getViewport({ scale: 1.0 });
        const w = Math.max(1, Math.round(vpA.width));
        const h = Math.max(1, Math.round(vpA.height));

        const cA = document.createElement("canvas");
        cA.width = w;
        cA.height = h;
        const ctxA = cA.getContext("2d");

        const cB = document.createElement("canvas");
        cB.width = w;
        cB.height = h;
        const ctxB = cB.getContext("2d");

        if (ctxA && ctxB) {
          await pA.render({ canvasContext: ctxA, viewport: vpA }).promise;
          await pB.render({
            canvasContext: ctxB,
            viewport: pB.getViewport({
              scale: Math.min(w / Math.max(1, vpB.width), h / Math.max(1, vpB.height)),
            }),
          }).promise;

          const dataA = ctxA.getImageData(0, 0, w, h).data;
          const imgB = ctxB.getImageData(0, 0, w, h);
          const dataB = imgB.data;
          let pixelDiff = false;

          for (let px = 0; px < dataA.length; px += 4) {
            const delta =
              Math.abs(dataA[px] - dataB[px]) +
              Math.abs(dataA[px + 1] - dataB[px + 1]) +
              Math.abs(dataA[px + 2] - dataB[px + 2]);
            if (delta > 36) {
              pixelDiff = true;
              dataB[px] = 239;
              dataB[px + 1] = Math.round(dataB[px + 1] * 0.35);
              dataB[px + 2] = Math.round(dataB[px + 2] * 0.35);
            }
          }
          if (pixelDiff && !changedPages.includes(pageNum)) {
            changedPages.push(pageNum);
          }
          if (pixelDiff || idx === 0) {
            ctxB.putImageData(imgB, 0, 0);
            const dataUrl = cB.toDataURL("image/png");
            visualDiffs.push({
              page: pageNum,
              changed: pixelDiff,
              image_b64: dataUrl.replace(/^data:image\/png;base64,/, ""),
            });
          }
        }
      }
    }

    const avgSim =
      simScores.length > 0
        ? Math.round((simScores.reduce((a, b) => a + b, 0) / simScores.length) * 100) / 100
        : 100;
    return {
      page_count_a: pagesA,
      page_count_b: pagesB,
      changed_pages: Array.from(new Set(changedPages)).sort((a, b) => a - b),
      similarity_percent: avgSim,
      text_diffs: textDiffs,
      visual_diffs: visualDiffs,
    };
  } finally {
    await docA.destroy();
    await docB.destroy();
  }
}

export async function inspectPdfFormsInBrowser(file: File): Promise<{
  field_count: number;
  fields: PdfFormFieldInfo[];
}> {
  const doc = await PDFDocument.load(await file.arrayBuffer());
  const form = doc.getForm();
  const fields: PdfFormFieldInfo[] = form.getFields().map((field) => {
    const name = field.getName();
    let fieldType = "Text";
    let value: string | boolean | null = "";
    let options: string[] = [];

    if (field instanceof PDFCheckBox) {
      fieldType = "CheckBox";
      value = field.isChecked();
    } else if (field instanceof PDFDropdown) {
      fieldType = "ComboBox";
      options = field.getOptions();
      value = field.getSelected()[0] ?? "";
    } else if (field instanceof PDFRadioGroup) {
      fieldType = "RadioButton";
      options = field.getOptions();
      value = field.getSelected() ?? "";
    } else if (field instanceof PDFTextField) {
      fieldType = "Text";
      value = field.getText() ?? "";
    }

    return { page: 1, name, field_type: fieldType, value, options };
  });
  return { field_count: fields.length, fields };
}

export async function fillPdfFormsInBrowser(
  file: File,
  values: Record<string, string | boolean>,
  flatten: boolean
): Promise<Blob> {
  const doc = await PDFDocument.load(await file.arrayBuffer());
  const form = doc.getForm();

  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values)) continue;
    const val = values[name];
    if (field instanceof PDFCheckBox) {
      if (val === true || val === "true") field.check();
      else field.uncheck();
    } else if (field instanceof PDFDropdown || field instanceof PDFRadioGroup) {
      if (typeof val === "string" && val) field.select(val);
    } else if (field instanceof PDFTextField) {
      field.setText(typeof val === "string" ? val : String(val));
    }
  }

  if (flatten) {
    form.flatten();
  }
  const out = await doc.save();
  return new Blob([new Uint8Array(out)], { type: "application/pdf" });
}

export async function exportStudioPdfWithRedactionsInBrowser(
  file: File,
  pageOrder: number[],
  rotations: Record<number, number>,
  annotations: StudioAnnotationItem[],
  redactions: Array<{ page: number; x: number; y: number; width: number; height: number }>
): Promise<Blob> {
  const baseBlob = await exportStudioPdfInBrowser(file, pageOrder, rotations, annotations);
  if (redactions.length === 0) return baseBlob;

  const pdfjs = await loadPdfJs();
  const srcDoc = await pdfjs.getDocument({ data: await baseBlob.arrayBuffer() }).promise;
  const vectorDoc = await PDFDocument.load(await baseBlob.arrayBuffer());
  const outDoc = await PDFDocument.create();
  outDoc.setProducer("FormaKnot by IWNOTS");

  try {
    for (let p = 1; p <= srcDoc.numPages; p += 1) {
      const pageReds = redactions.filter((r) => r.page === p);
      if (pageReds.length === 0) {
        const [copied] = await outDoc.copyPages(vectorDoc, [p - 1]);
        outDoc.addPage(copied);
        continue;
      }

      const page = await srcDoc.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      ctx.fillStyle = "#000000";
      for (const red of pageReds) {
        ctx.fillRect(
          red.x * canvas.width,
          red.y * canvas.height,
          red.width * canvas.width,
          red.height * canvas.height
        );
      }

      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Encode failed"))), "image/png");
      });
      const embedded = await outDoc.embedPng(await pngBlob.arrayBuffer());
      const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseVp.width,
        height: baseVp.height,
      });
    }
  } finally {
    await srcDoc.destroy();
  }

  const outBytes = await outDoc.save();
  return new Blob([new Uint8Array(outBytes)], { type: "application/pdf" });
}
