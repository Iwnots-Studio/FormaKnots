export interface ResolvedBlobPreview {
  kind: "image" | "pdf" | "video" | "audio" | "none";
  url: string | null;
  revoke: boolean;
}

export interface RenderedPdfSlide {
  pageNum: number;
  url: string;
  width: number;
  height: number;
}

const IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".bmp", ".ico", ".tiff"];
const VIDEO_EXTS = [".mp4", ".webm", ".mov", ".mkv", ".avi"];
const AUDIO_EXTS = [".mp3", ".wav", ".m4a", ".ogg", ".flac", ".opus"];

const VISUAL_COMPARE_TOOL_SLUGS = new Set([
  "compress-image",
  "image-converter",
  "universal-upscaler",
  "remove-background",
  "upscale-pdf",
  "watermark-pdf",
]);

/**
 * Determine whether the `"Original -> Result"` split comparison slider adds real visual value.
 * Multi-file merges, non-visual PDF transforms, encryption, and structural conversions hide it.
 */
export function supportsVisualCompareSlider(toolSlug: string): boolean {
  return VISUAL_COMPARE_TOOL_SLUGS.has(toolSlug);
}

export async function renderPdfPageFromDoc(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  doc: any,
  pageNum: number,
  scale = 1.6
): Promise<RenderedPdfSlide | null> {
  try {
    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    await page.render({ canvasContext: ctx, viewport }).promise;
    return {
      pageNum,
      url: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
    };
  } catch {
    return null;
  }
}

export async function resolveBlobPreview(blob: Blob, name: string): Promise<ResolvedBlobPreview> {
  const lower = name.toLowerCase();

  if (blob.type.startsWith("image/") || IMAGE_EXTS.some((ext) => lower.endsWith(ext))) {
    return { kind: "image", url: URL.createObjectURL(blob), revoke: true };
  }

  if (blob.type.startsWith("video/") || VIDEO_EXTS.some((ext) => lower.endsWith(ext))) {
    return { kind: "video", url: URL.createObjectURL(blob), revoke: true };
  }

  if (blob.type.startsWith("audio/") || AUDIO_EXTS.some((ext) => lower.endsWith(ext))) {
    return { kind: "audio", url: URL.createObjectURL(blob), revoke: true };
  }

  if (blob.type === "application/pdf" || lower.endsWith(".pdf")) {
    return { kind: "pdf", url: null, revoke: false };
  }

  return { kind: "none", url: null, revoke: false };
}
