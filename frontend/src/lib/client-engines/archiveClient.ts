import JSZip from "jszip";
import { processImageInBrowser } from "./imageClient";

export async function packZipInBrowser(files: File[]): Promise<Blob> {
  if (files.length === 0) {
    throw new Error("Select at least one file to pack into ZIP.");
  }
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.name, await file.arrayBuffer());
  }
  return zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
  });
}

export async function optimizeZipInBrowser(
  file: File,
  options: {
    imageQuality: number;
    convertImagesTo: "keep" | "webp" | "jpg" | "png";
    upscaleFactor?: number;
    upscaleMode?: "lanczos_sharp" | "detail_denoise" | "pixel_art";
  },
  onProgress?: (pct: number) => void
): Promise<Blob> {
  if (!file.name.toLowerCase().endsWith(".zip")) {
    throw new Error("On-device archive optimizer supports .zip archives cleanly.");
  }
  const srcZip = await JSZip.loadAsync(await file.arrayBuffer());
  const outZip = new JSZip();
  const entries = Object.values(srcZip.files).filter((entry) => !entry.dir);
  const total = Math.max(1, entries.length);

  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx];
    const lower = entry.name.toLowerCase();
    const rawBuf = await entry.async("uint8array");

    const imgExt = [".png", ".jpg", ".jpeg", ".webp"].find((e) => lower.endsWith(e));
    if (imgExt) {
      const targetFmt =
        options.convertImagesTo !== "keep"
          ? options.convertImagesTo
          : imgExt === ".png"
            ? "png"
            : imgExt === ".webp"
              ? "webp"
              : "jpg";
      const srcMime =
        imgExt === ".png"
          ? "image/png"
          : imgExt === ".webp"
            ? "image/webp"
            : "image/jpeg";
      const imgFile = new File([new Uint8Array(rawBuf)], entry.name, { type: srcMime });
      try {
        const res = await processImageInBrowser(imgFile, {
          outputFormat: targetFmt,
          mode: "custom",
          quality: options.imageQuality,
          upscaleFactor: options.upscaleFactor,
          upscaleMode: options.upscaleMode,
        });
        const newName =
          options.convertImagesTo !== "keep"
            ? entry.name.replace(/\.[^.]+$/, `.${targetFmt}`)
            : entry.name;
        outZip.file(newName, await res.blob.arrayBuffer());
      } catch {
        outZip.file(entry.name, rawBuf);
      }
    } else {
      outZip.file(entry.name, rawBuf);
    }
    onProgress?.(Math.min(95, Math.round(((idx + 1) / total) * 90)));
  }

  const outBlob = await outZip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
  });
  onProgress?.(100);
  return outBlob;
}
