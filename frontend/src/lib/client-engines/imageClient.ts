export interface ClientImageOptions {
  outputFormat: "jpg" | "png" | "webp" | "avif";
  mode: "balanced" | "strong" | "target_size" | "custom";
  quality: number; // 1..100
  targetBytes?: number;
  width?: number;
  height?: number;
  keepAspectRatio?: boolean;
  rotateDeg?: number;
  upscaleFactor?: number;
  upscaleMode?: "lanczos_sharp" | "detail_denoise" | "pixel_art";
  sharpenAmount?: number;
}

export const IMAGE_MIME_MAP: Record<ClientImageOptions["outputFormat"], string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
};

export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality01: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error(`Browser cannot encode ${mime}.`));
        else resolve(blob);
      },
      mime,
      quality01
    );
  });
}

export async function processImageInBrowser(
  file: File,
  options: ClientImageOptions,
  onProgress?: (pct: number) => void
): Promise<{
  blob: Blob;
  filename: string;
  originalBytes: number;
  outputBytes: number;
  savedPercent: number;
  targetReached: boolean | null;
  engineUsed: string;
}> {
  onProgress?.(15);
  const bitmap = await createImageBitmap(file);
  onProgress?.(35);
  const upFactor = options.upscaleFactor && options.upscaleFactor > 1 ? options.upscaleFactor : 1;
  let targetW = Math.min(8192, Math.round(bitmap.width * upFactor));
  let targetH = Math.min(8192, Math.round(bitmap.height * upFactor));

  if (options.width || options.height) {
    if (options.keepAspectRatio !== false) {
      const ratio = bitmap.width / bitmap.height;
      if (options.width && !options.height) {
        targetW = options.width;
        targetH = Math.max(1, Math.round(options.width / ratio));
      } else if (options.height && !options.width) {
        targetH = options.height;
        targetW = Math.max(1, Math.round(options.height * ratio));
      } else if (options.width && options.height) {
        const scale = Math.min(options.width / bitmap.width, options.height / bitmap.height);
        targetW = Math.max(1, Math.round(bitmap.width * scale));
        targetH = Math.max(1, Math.round(bitmap.height * scale));
      }
    } else {
      targetW = options.width || bitmap.width;
      targetH = options.height || bitmap.height;
    }
  }

  const applyCanvasUnsharp = (ctx: CanvasRenderingContext2D, w: number, h: number, strength: number) => {
    if (strength <= 0 || w * h > 12_000_000) return;
    const imgData = ctx.getImageData(0, 0, w, h);
    const src = imgData.data;
    const copy = new Uint8ClampedArray(src);
    const amt = Math.min(1.2, Math.max(0.1, strength * 0.55));
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const idx = (y * w + x) * 4;
        for (let c = 0; c < 3; c += 1) {
          const avg =
            (copy[((y - 1) * w + x) * 4 + c] +
              copy[((y + 1) * w + x) * 4 + c] +
              copy[(y * w + x - 1) * 4 + c] +
              copy[(y * w + x + 1) * 4 + c]) *
            0.25;
          const sharpened = copy[idx + c] + amt * (copy[idx + c] - avg);
          src[idx + c] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : sharpened;
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  };

  const renderAtScale = async (scale: number, q: number): Promise<Blob> => {
    const cw = Math.max(16, Math.round(targetW * scale));
    const ch = Math.max(16, Math.round(targetH * scale));
    const canvas = document.createElement("canvas");
    const rot = (options.rotateDeg || 0) % 360;
    const swap = rot === 90 || rot === 270;
    canvas.width = swap ? ch : cw;
    canvas.height = swap ? cw : ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable.");

    if (options.outputFormat === "jpg") {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.imageSmoothingEnabled = options.upscaleMode !== "pixel_art";
    if (ctx.imageSmoothingEnabled) {
      ctx.imageSmoothingQuality = "high";
    }

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(bitmap, -cw / 2, -ch / 2, cw, ch);
    ctx.restore();

    if (upFactor > 1 && options.upscaleMode !== "pixel_art") {
      applyCanvasUnsharp(ctx, canvas.width, canvas.height, options.sharpenAmount ?? 0.65);
    }

    return canvasToBlob(canvas, IMAGE_MIME_MAP[options.outputFormat], Math.max(0.05, Math.min(1, q / 100)));
  };

  let outBlob: Blob;
  let targetReached: boolean | null = null;

  if (options.mode === "target_size" && options.targetBytes) {
    const target = options.targetBytes;
    let lo = 10;
    let hi = 95;
    let bestUnder: Blob | null = null;
    let smallest: Blob | null = null;

    for (let i = 0; i < 7 && lo <= hi; i++) {
      const mid = Math.floor((lo + hi) / 2);
      const cand = await renderAtScale(1, mid);
      if (!smallest || cand.size < smallest.size) smallest = cand;
      if (cand.size <= target) {
        bestUnder = cand;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (bestUnder) {
      outBlob = bestUnder;
      targetReached = true;
    } else {
      outBlob = smallest || (await renderAtScale(1, 20));
      let scale = 0.8;
      for (let s = 0; s < 5 && outBlob.size > target; s++) {
        const cand = await renderAtScale(scale, 55);
        if (cand.size < outBlob.size) outBlob = cand;
        if (cand.size <= target) {
          targetReached = true;
          break;
        }
        scale *= 0.78;
      }
      if (targetReached === null) targetReached = outBlob.size <= target;
    }
  } else {
    const q =
      options.mode === "balanced" ? 82 : options.mode === "strong" ? 56 : options.quality;
    outBlob = await renderAtScale(1, q);
    targetReached = options.targetBytes ? outBlob.size <= options.targetBytes : null;
  }

  const stem = file.name.replace(/\.[^.]+$/, "");
  const saved = Math.max(0, file.size - outBlob.size);
  const savedPercent = file.size > 0 ? Number(((saved / file.size) * 100).toFixed(2)) : 0;
  onProgress?.(100);

  return {
    blob: outBlob,
    filename: `${stem}.${options.outputFormat}`,
    originalBytes: file.size,
    outputBytes: outBlob.size,
    savedPercent,
    targetReached,
    engineUsed: upFactor > 1 ? "browser-canvas-upscaler" : "browser-canvas-exif-stripped",
  };
}

export interface ClientBgRemoveOptions {
  bgMode: "transparent" | "solid" | "blur";
  bgColorHex: string;
  bgBlurRadius?: number;
  featherPx?: number;
  tolerance?: number;
  outputFormat: "png" | "webp" | "jpg";
}

export async function removeBackgroundInBrowser(
  file: File,
  options: ClientBgRemoveOptions,
  onProgress?: (pct: number) => void
): Promise<{
  blob: Blob;
  filename: string;
  originalBytes: number;
  outputBytes: number;
  savedPercent: number;
  engineUsed: string;
}> {
  onProgress?.(15);
  const bitmap = await createImageBitmap(file);
  const w = bitmap.width;
  const h = bitmap.height;

  const fgCanvas = document.createElement("canvas");
  fgCanvas.width = w;
  fgCanvas.height = h;
  const fgCtx = fgCanvas.getContext("2d");
  if (!fgCtx) throw new Error("2D canvas unavailable.");
  fgCtx.drawImage(bitmap, 0, 0);

  onProgress?.(35);
  const imgData = fgCtx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Sample border ring to estimate backdrop RGB color
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 48))) {
    const topIdx = x * 4;
    const botIdx = ((h - 1) * w + x) * 4;
    rSum += data[topIdx] + data[botIdx];
    gSum += data[topIdx + 1] + data[botIdx + 1];
    bSum += data[topIdx + 2] + data[botIdx + 2];
    count += 2;
  }
  for (let y = 0; y < h; y += Math.max(1, Math.floor(h / 48))) {
    const leftIdx = y * w * 4;
    const rightIdx = (y * w + (w - 1)) * 4;
    rSum += data[leftIdx] + data[rightIdx];
    gSum += data[leftIdx + 1] + data[rightIdx + 1];
    bSum += data[leftIdx + 2] + data[rightIdx + 2];
    count += 2;
  }
  const bgR = rSum / Math.max(1, count);
  const bgG = gSum / Math.max(1, count);
  const bgB = bSum / Math.max(1, count);

  const tol = Math.max(12, options.tolerance ?? 38);
  const feather = Math.max(8, (options.featherPx ?? 1) * 14);
  onProgress?.(65);

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - bgR;
    const dg = data[i + 1] - bgG;
    const db = data[i + 2] - bgB;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist <= tol) {
      data[i + 3] = 0;
    } else if (dist < tol + feather) {
      const alpha = Math.round(((dist - tol) / feather) * 255);
      data[i + 3] = Math.min(data[i + 3], alpha);
    }
  }
  fgCtx.putImageData(imgData, 0, 0);

  onProgress?.(85);
  const outCanvas = document.createElement("canvas");
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext("2d");
  if (!outCtx) throw new Error("2D canvas unavailable.");

  if (options.bgMode === "solid") {
    outCtx.fillStyle = options.bgColorHex || "#FFFFFF";
    outCtx.fillRect(0, 0, w, h);
  } else if (options.bgMode === "blur") {
    outCtx.save();
    outCtx.filter = `blur(${options.bgBlurRadius ?? 18}px)`;
    outCtx.drawImage(bitmap, 0, 0);
    outCtx.restore();
  } else if (options.outputFormat === "jpg") {
    outCtx.fillStyle = "#FFFFFF";
    outCtx.fillRect(0, 0, w, h);
  }
  outCtx.drawImage(fgCanvas, 0, 0);

  const mime = IMAGE_MIME_MAP[options.outputFormat];
  const outBlob = await canvasToBlob(outCanvas, mime, 0.95);
  const stem = file.name.replace(/\.[^.]+$/, "");
  const saved = Math.max(0, file.size - outBlob.size);
  const savedPercent = file.size > 0 ? Number(((saved / file.size) * 100).toFixed(2)) : 0;
  onProgress?.(100);

  return {
    blob: outBlob,
    filename: `${stem}_nobg.${options.outputFormat}`,
    originalBytes: file.size,
    outputBytes: outBlob.size,
    savedPercent,
    engineUsed: "browser-canvas-edge-matte",
  };
}

function buildPngWrappedIco(pngBytes: Uint8Array, sizePx: number): Uint8Array {
  const headerLen = 6 + 16;
  const out = new Uint8Array(headerLen + pngBytes.length);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type 1 = icon
  view.setUint16(4, 1, true); // 1 image
  out[6] = sizePx >= 256 ? 0 : sizePx;
  out[7] = sizePx >= 256 ? 0 : sizePx;
  out[8] = 0;
  out[9] = 0;
  view.setUint16(10, 1, true); // color planes
  view.setUint16(12, 32, true); // bits per pixel
  view.setUint32(14, pngBytes.length, true);
  view.setUint32(18, headerLen, true);
  out.set(pngBytes, headerLen);
  return out;
}

export async function faviconPackInBrowser(
  file: File,
  options: {
    appName: string;
    shortName: string;
    themeColor: string;
    backgroundColor: string;
  }
): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const bitmap = await createImageBitmap(file);
  const sizes = [16, 32, 48, 180, 192, 512];
  const zip = new JSZip();
  let icoBytes: Uint8Array | null = null;

  try {
    for (const sz of sizes) {
      const c = document.createElement("canvas");
      c.width = sz;
      c.height = sz;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("2D canvas unavailable.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      const scale = Math.min(sz / bitmap.width, sz / bitmap.height);
      const dw = bitmap.width * scale;
      const dh = bitmap.height * scale;
      ctx.drawImage(bitmap, (sz - dw) / 2, (sz - dh) / 2, dw, dh);
      const blob = await canvasToBlob(c, "image/png", 0.95);
      const buf = new Uint8Array(await blob.arrayBuffer());

      const fname =
        sz === 180
          ? "apple-touch-icon.png"
          : sz >= 192
            ? `android-chrome-${sz}x${sz}.png`
            : `favicon-${sz}x${sz}.png`;
      zip.file(fname, buf);
      if (sz === 32) {
        icoBytes = buildPngWrappedIco(buf, 32);
      }
    }
  } finally {
    if ("close" in bitmap) bitmap.close();
  }

  if (icoBytes) {
    zip.file("favicon.ico", icoBytes);
  }

  const manifest = {
    name: options.appName || "FormaKnot App",
    short_name: options.shortName || "FormaKnot",
    theme_color: options.themeColor || "#2563EB",
    background_color: options.backgroundColor || "#FFFFFF",
    display: "standalone",
    icons: [
      { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
    ],
  };
  zip.file("site.webmanifest", JSON.stringify(manifest, null, 2));
  zip.file(
    "favicon-snippet.html",
    [
      '<link rel="icon" type="image/x-icon" href="/favicon.ico">',
      '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
      '<link rel="manifest" href="/site.webmanifest">',
    ].join("\n")
  );

  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export async function stripImageMetadataInBrowser(file: File): Promise<{
  blob: Blob;
  filename: string;
}> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "png";
  const outExt: ClientImageOptions["outputFormat"] =
    ext === "jpg" || ext === "jpeg" ? "jpg" : ext === "webp" ? "webp" : ext === "avif" ? "avif" : "png";
  const res = await processImageInBrowser(file, {
    outputFormat: outExt,
    mode: "custom",
    quality: 94,
  });
  const stem = file.name.replace(/\.[^.]+$/, "");
  return {
    blob: res.blob,
    filename: `${stem}_clean.${outExt}`,
  };
}
