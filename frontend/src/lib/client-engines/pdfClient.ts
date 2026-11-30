import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [Number.isFinite(r) ? r : 0.15, Number.isFinite(g) ? g : 0.39, Number.isFinite(b) ? b : 0.92];
}

export function parsePageRangeClient(rangeStr: string, totalPages: number): number[] {
  const cleaned = rangeStr.trim().toLowerCase();
  if (!cleaned || cleaned === "all") {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const indices: number[] = [];
  for (const part of cleaned.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes("-")) {
      const [sRaw, eRaw] = token.split("-", 2);
      const start = Number(sRaw.trim());
      const end = Number(eRaw.trim());
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > totalPages || start > end) {
        throw new Error(`Invalid page range: ${token}`);
      }
      for (let p = start; p <= end; p++) indices.push(p - 1);
    } else {
      const p = Number(token);
      if (!Number.isInteger(p) || p < 1 || p > totalPages) {
        throw new Error(`Invalid page number: ${token}`);
      }
      indices.push(p - 1);
    }
  }
  if (indices.length === 0) throw new Error("No valid pages specified.");
  return indices;
}

export async function mergePdfsInBrowser(files: File[]): Promise<Blob> {
  if (files.length < 2) throw new Error("Select at least 2 PDF files to merge.");
  const merged = await PDFDocument.create();
  for (const file of files) {
    const bytes = await file.arrayBuffer();
    const doc = await PDFDocument.load(bytes);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
  }
  const out = await merged.save();
  return new Blob([new Uint8Array(out)], { type: "application/pdf" });
}

export async function splitPdfInBrowser(
  file: File,
  options: { pageRange?: string; everyN?: number }
): Promise<Array<{ name: string; blob: Blob }>> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes);
  const total = src.getPageCount();
  const stem = file.name.replace(/\.pdf$/i, "");

  if (options.pageRange && options.pageRange.trim()) {
    const indices = parsePageRangeClient(options.pageRange, total);
    const part = await PDFDocument.create();
    const copied = await part.copyPages(src, indices);
    copied.forEach((p) => part.addPage(p));
    const out = await part.save();
    return [{ name: `${stem}_extracted.pdf`, blob: new Blob([new Uint8Array(out)], { type: "application/pdf" }) }];
  }

  const step = Math.max(1, options.everyN || 1);
  const results: Array<{ name: string; blob: Blob }> = [];
  let partNum = 1;
  for (let start = 0; start < total; start += step) {
    const indices: number[] = [];
    for (let idx = start; idx < Math.min(total, start + step); idx++) indices.push(idx);
    const part = await PDFDocument.create();
    const copied = await part.copyPages(src, indices);
    copied.forEach((p) => part.addPage(p));
    const out = await part.save();
    results.push({
      name: `${stem}_part_${partNum}.pdf`,
      blob: new Blob([new Uint8Array(out)], { type: "application/pdf" }),
    });
    partNum++;
  }
  return results;
}

export async function watermarkPdfInBrowser(
  file: File,
  options: {
    text: string;
    opacity: number;
    angle: number;
    fontSize: number;
    colorHex: string;
    position: "center" | "tiled" | "top-right" | "bottom-right" | "custom";
    customX?: number;
    customY?: number;
    pages: string;
  }
): Promise<Blob> {
  const doc = await PDFDocument.load(await file.arrayBuffer());
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const [r, g, b] = hexToRgbTuple(options.colorHex);
  const selected = new Set(parsePageRangeClient(options.pages, doc.getPageCount()));

  doc.getPages().forEach((page, idx) => {
    if (!selected.has(idx)) return;
    const { width, height } = page.getSize();
    if (options.position === "tiled") {
      const stepX = Math.max(160, width / 3);
      const stepY = Math.max(140, height / 4);
      for (let y = 60; y < height; y += stepY) {
        for (let x = 40; x < width; x += stepX) {
          page.drawText(options.text, {
            x,
            y,
            size: options.fontSize * 0.65,
            font,
            color: rgb(r, g, b),
            opacity: options.opacity,
            rotate: degrees(-options.angle),
          });
        }
      }
    } else {
      const x =
        options.position === "custom"
          ? width * (options.customX ?? 0.5)
          : options.position === "top-right" || options.position === "bottom-right"
            ? width * 0.56
            : width * 0.22;
      const y =
        options.position === "custom"
          ? height * (1 - (options.customY ?? 0.5))
          : options.position === "top-right"
            ? height * 0.85
            : options.position === "bottom-right"
              ? height * 0.1
              : height * 0.48;
      page.drawText(options.text, {
        x,
        y,
        size: options.fontSize,
        font,
        color: rgb(r, g, b),
        opacity: options.opacity,
        rotate: degrees(-options.angle),
      });
    }
  });

  const out = await doc.save();
  return new Blob([new Uint8Array(out)], { type: "application/pdf" });
}

export async function imagesToPdfInBrowser(
  files: File[],
  options: { pageSize: "A4" | "Letter" | "Legal"; marginMm: number }
): Promise<Blob> {
  const dims = {
    A4: [595.28, 841.89],
    Letter: [612, 792],
    Legal: [612, 1008],
  } as const;
  const [baseW, baseH] = dims[options.pageSize] || dims.A4;
  const margin = options.marginMm * 2.83465;

  const pdf = await PDFDocument.create();
  for (const file of files) {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Image encode failed"))), "image/jpeg", 0.92);
    });
    const jpgBytes = await jpegBlob.arrayBuffer();
    const embedded = await pdf.embedJpg(jpgBytes);

    const landscape = bitmap.width > bitmap.height;
    const pw = landscape ? baseH : baseW;
    const ph = landscape ? baseW : baseH;
    const page = pdf.addPage([pw, ph]);
    const availW = Math.max(20, pw - margin * 2);
    const availH = Math.max(20, ph - margin * 2);
    const scale = Math.min(availW / embedded.width, availH / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    page.drawImage(embedded, {
      x: (pw - drawW) / 2,
      y: (ph - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }
  const out = await pdf.save();
  return new Blob([new Uint8Array(out)], { type: "application/pdf" });
}

export async function stripPdfMetadataInBrowser(file: File): Promise<Blob> {
  const doc = await PDFDocument.load(await file.arrayBuffer());
  doc.setTitle("");
  doc.setAuthor("");
  doc.setSubject("");
  doc.setKeywords([]);
  doc.setProducer("FormaKnot by IWNOTS");
  doc.setCreator("FormaKnot by IWNOTS");
  const out = await doc.save();
  return new Blob([new Uint8Array(out)], { type: "application/pdf" });
}

export interface StudioAnnotationItem {
  id: string;
  type: "text" | "image";
  page: number; // 1-based
  x: number; // 0..1 from left
  y: number; // 0..1 from top
  width: number; // 0..1
  height: number; // 0..1
  text?: string;
  fontSize?: number;
  colorHex?: string;
  rotateDeg?: number; // -180..180 clockwise
  imageDataUrl?: string;
}

function centerRotatedOrigin(
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotateDeg: number
): { x: number; y: number } {
  const phi = (-rotateDeg * Math.PI) / 180;
  return {
    x: cx - (w / 2) * Math.cos(phi) + (h / 2) * Math.sin(phi),
    y: cy - (w / 2) * Math.sin(phi) - (h / 2) * Math.cos(phi),
  };
}

export async function exportStudioPdfInBrowser(
  file: File,
  pageOrder: number[],
  rotations: Record<number, number>,
  annotations: StudioAnnotationItem[]
): Promise<Blob> {
  const src = await PDFDocument.load(await file.arrayBuffer());
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);

  for (let newIdx = 0; newIdx < pageOrder.length; newIdx++) {
    const origPageNum = pageOrder[newIdx];
    const [copied] = await outDoc.copyPages(src, [origPageNum - 1]);
    const baseRot = copied.getRotation().angle;
    const extraRot = rotations[origPageNum] || 0;
    const totalRot = ((baseRot + extraRot) % 360 + 360) % 360;

    let outPage = copied;
    if (totalRot !== 0) {
      const { width: rawW, height: rawH } = copied.getSize();
      copied.setRotation(degrees(0));
      const embedded = await outDoc.embedPage(copied);
      const isRightAngle = totalRot === 90 || totalRot === 270;
      const effW = isRightAngle ? rawH : rawW;
      const effH = isRightAngle ? rawW : rawH;
      outPage = outDoc.addPage([effW, effH]);

      if (totalRot === 90) {
        outPage.drawPage(embedded, { x: 0, y: rawW, rotate: degrees(-90) });
      } else if (totalRot === 180) {
        outPage.drawPage(embedded, { x: rawW, y: rawH, rotate: degrees(180) });
      } else if (totalRot === 270) {
        outPage.drawPage(embedded, { x: rawH, y: 0, rotate: degrees(90) });
      }
    } else {
      outDoc.addPage(outPage);
    }

    const targetPageNum = newIdx + 1;
    const { width, height } = outPage.getSize();
    const pageAnns = annotations.filter((a) => a.page === targetPageNum);

    for (const ann of pageAnns) {
      const rotDeg = ann.rotateDeg || 0;
      const boxW = ann.width * width;
      const boxH = ann.height * height;
      const cx = ann.x * width + boxW / 2;
      const cy = height - ann.y * height - boxH / 2;

      if (ann.type === "text" && ann.text) {
        const [r, g, b] = hexToRgbTuple(ann.colorHex || "#0F172A");
        const size = ann.fontSize || 14;
        const estTextW = Math.min(boxW, font.widthOfTextAtSize(ann.text, size));
        const txOrigin = centerRotatedOrigin(
          ann.x * width + estTextW / 2,
          height - ann.y * height - size * 0.85,
          estTextW,
          size * 0.8,
          rotDeg
        );
        outPage.drawText(ann.text, {
          x: txOrigin.x,
          y: Math.max(8, txOrigin.y),
          size,
          font,
          color: rgb(r, g, b),
          rotate: degrees(-rotDeg),
        });
      } else if (ann.type === "image" && ann.imageDataUrl) {
        const res = await fetch(ann.imageDataUrl);
        const bytes = await res.arrayBuffer();
        const img = ann.imageDataUrl.includes("image/png")
          ? await outDoc.embedPng(bytes)
          : await outDoc.embedJpg(bytes);
        const origin = centerRotatedOrigin(cx, cy, boxW, boxH, rotDeg);
        outPage.drawImage(img, {
          x: origin.x,
          y: Math.max(0, origin.y),
          width: boxW,
          height: boxH,
          rotate: degrees(-rotDeg),
        });
      }
    }
  }

  const out = await outDoc.save();
  return new Blob([new Uint8Array(out)], { type: "application/pdf" });
}

export interface ClientPdfRepositionOptions {
  offsetXPt: number;
  offsetYPt: number;
  scalePercent: number;
  rotateDeg: 0 | 90 | 180 | 270;
  targetPageSize: "original" | "A4" | "Letter" | "Legal";
  orientation: "auto" | "portrait" | "landscape";
  align: "custom" | "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
  mirrorEvenPages: boolean;
  pageRange: string;
}

const CLIENT_PAPER_SIZES: Record<string, [number, number]> = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
  Legal: [612, 1008],
};

function resolveClientSheetSize(
  srcW: number,
  srcH: number,
  rotateDeg: number,
  targetPageSize: string,
  orientation: string
): [number, number] {
  const swapped = rotateDeg === 90 || rotateDeg === 270;
  const rotW = swapped ? srcH : srcW;
  const rotH = swapped ? srcW : srcH;

  let baseW = rotW;
  let baseH = rotH;
  if (CLIENT_PAPER_SIZES[targetPageSize]) {
    const [pw, ph] = CLIENT_PAPER_SIZES[targetPageSize];
    if (rotH >= rotW) {
      baseW = pw;
      baseH = ph;
    } else {
      baseW = ph;
      baseH = pw;
    }
  }
  if (orientation === "portrait") return [Math.min(baseW, baseH), Math.max(baseW, baseH)];
  if (orientation === "landscape") return [Math.max(baseW, baseH), Math.min(baseW, baseH)];
  return [baseW, baseH];
}

export async function repositionPdfInBrowser(
  file: File,
  options: ClientPdfRepositionOptions
): Promise<Blob> {
  const srcDoc = await PDFDocument.load(await file.arrayBuffer());
  const outDoc = await PDFDocument.create();
  const total = srcDoc.getPageCount();
  const selected = new Set(parsePageRangeClient(options.pageRange, total));

  for (let i = 0; i < total; i += 1) {
    if (!selected.has(i)) {
      const [copied] = await outDoc.copyPages(srcDoc, [i]);
      outDoc.addPage(copied);
      continue;
    }

    const srcPage = srcDoc.getPage(i);
    const baseRot = ((srcPage.getRotation().angle % 360) + 360) % 360;
    const { width: rawW, height: rawH } = srcPage.getSize();
    const totalRot = ((baseRot + options.rotateDeg) % 360 + 360) % 360;
    const isSrcRotSwapped = baseRot === 90 || baseRot === 270;
    const uprightW = isSrcRotSwapped ? rawH : rawW;
    const uprightH = isSrcRotSwapped ? rawW : rawH;

    const [outW, outH] = resolveClientSheetSize(
      uprightW,
      uprightH,
      options.rotateDeg,
      options.targetPageSize,
      options.orientation
    );

    const swapped = options.rotateDeg === 90 || options.rotateDeg === 270;
    const rotW = swapped ? uprightH : uprightW;
    const rotH = swapped ? uprightW : uprightH;

    const fitScale =
      Math.min(outW / Math.max(1, rotW), outH / Math.max(1, rotH)) *
      (Math.max(25, Math.min(200, options.scalePercent)) / 100);
    const drawVisW = rotW * fitScale;
    const drawVisH = rotH * fitScale;

    // Guard blank separator pages that lack a /Contents stream cleanly
    const [copiedForEmbed] = await outDoc.copyPages(srcDoc, [i]);
    if (!copiedForEmbed.node.Contents()) {
      outDoc.addPage([outW, outH]);
      continue;
    }
    copiedForEmbed.setRotation(degrees(0));
    const embedded = await outDoc.embedPage(copiedForEmbed);

    const pageNum = i + 1;
    const mirrored = options.mirrorEvenPages && pageNum % 2 === 0;
    let effAlign: string = options.align;
    if (mirrored) {
      if (effAlign === "top-left") effAlign = "top-right";
      else if (effAlign === "top-right") effAlign = "top-left";
      else if (effAlign === "bottom-left") effAlign = "bottom-right";
      else if (effAlign === "bottom-right") effAlign = "bottom-left";
    }

    let baseX = (outW - drawVisW) / 2;
    let baseY = (outH - drawVisH) / 2;
    if (effAlign === "top-left") {
      baseX = 0;
      baseY = 0;
    } else if (effAlign === "top-right") {
      baseX = outW - drawVisW;
      baseY = 0;
    } else if (effAlign === "bottom-left") {
      baseX = 0;
      baseY = outH - drawVisH;
    } else if (effAlign === "bottom-right") {
      baseX = outW - drawVisW;
      baseY = outH - drawVisH;
    }

    const effX = mirrored ? -options.offsetXPt : options.offsetXPt;
    const cx = baseX + effX + drawVisW / 2;
    const cy = outH - (baseY + options.offsetYPt + drawVisH / 2);

    const isTotalSwapped = totalRot === 90 || totalRot === 270;
    const unrotW = isTotalSwapped ? drawVisH : drawVisW;
    const unrotH = isTotalSwapped ? drawVisW : drawVisH;
    const origin = centerRotatedOrigin(cx, cy, unrotW, unrotH, totalRot);

    const newPage = outDoc.addPage([outW, outH]);
    newPage.drawPage(embedded, {
      x: origin.x,
      y: origin.y,
      width: unrotW,
      height: unrotH,
      rotate: degrees(-totalRot),
    });
  }

  const outBytes = await outDoc.save();
  return new Blob([new Uint8Array(outBytes)], { type: "application/pdf" });
}
