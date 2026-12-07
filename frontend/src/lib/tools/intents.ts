/**
 * Plain-language intents for the guided home ("What do you want to do?").
 * Categories stay for SEO/sitemap; intents are how people think about the task.
 * A slug listed here that is not in the registry is skipped, so later tools can be added safely.
 */
import { TOOLS_REGISTRY, type ToolDefinition } from "./registry";

export type IntentId =
  | "shrink"
  | "combine"
  | "convert"
  | "edit"
  | "print"
  | "make"
  | "scan"
  | "image"
  | "media";

export interface IntentDef {
  id: IntentId;
  icon: string;
  label: { en: string; id: string };
  hint: { en: string; id: string };
  /** Hub page for intents that have one; otherwise the home anchors to the intent list. */
  href?: string;
  slugs: string[];
}

export const INTENTS: IntentDef[] = [
  {
    id: "shrink",
    icon: "Minimize2",
    label: { en: "Make files smaller", id: "Perkecil ukuran file" },
    hint: { en: "Hit an upload limit like 200 KB or 2 MB", id: "Pas dengan batas unggah 200 KB atau 2 MB" },
    slugs: ["target-size-pdf", "compress-pdf", "compress-image", "compress-video", "compress-audio", "archive-optimizer"],
  },
  {
    id: "combine",
    icon: "Combine",
    label: { en: "Combine & organise pages", id: "Gabung & atur halaman" },
    hint: { en: "Merge, split, reorder, rotate, number", id: "Gabung, pisah, urutkan, putar, beri nomor" },
    slugs: [
      "merge-pdf",
      "split-pdf",
      "organize-pdf",
      "insert-pages-pdf",
      "extract-pages-pdf",
      "rotate-pdf",
      "crop-pdf",
      "remove-blank-pages-pdf",
      "page-numbers-pdf",
      "bookmarks-pdf",
      "reposition-pdf",
    ],
  },
  {
    id: "convert",
    icon: "RefreshCw",
    label: { en: "Convert a file", id: "Ubah format file" },
    hint: { en: "Word, Excel, slides, images, text ↔ PDF", id: "Word, Excel, slide, gambar, teks ↔ PDF" },
    slugs: [
      "images-to-pdf",
      "word-to-pdf",
      "excel-to-pdf",
      "ppt-to-pdf",
      "markdown-to-pdf",
      "data-to-pdf",
      "pdf-to-word",
      "pdf-to-excel",
      "pdf-to-ppt",
      "pdf-to-images",
      "pdf-to-text",
      "ebook-converter",
    ],
  },
  {
    id: "edit",
    icon: "Stamp",
    label: { en: "Edit, sign & protect", id: "Edit, tanda tangan & lindungi" },
    hint: { en: "Sign, stamp, redact, lock, clean up", id: "Tanda tangan, stempel, sensor, kunci, bersihkan" },
    slugs: [
      "organize-pdf",
      "pdf-form-filler",
      "watermark-pdf",
      "stamp-pdf",
      "header-footer-pdf",
      "bates-pdf",
      "background-pdf",
      "redact-search-pdf",
      "flatten-pdf",
      "sanitize-pdf",
      "attachments-pdf",
      "protect-pdf",
      "unlock-pdf",
      "metadata-stripper",
      "compare-pdf",
    ],
  },
  {
    id: "print",
    icon: "Printer",
    label: { en: "Print & impose", id: "Cetak & imposisi" },
    hint: { en: "Booklets, n-up, marks, bleed, prepress checks", id: "Booklet, n-up, tanda potong, bleed, cek pracetak" },
    href: "/print",
    slugs: [
      "imposition-pdf",
      "booklet-pdf",
      "step-repeat-pdf",
      "crop-marks-bleed-pdf",
      "fold-crease-pdf",
      "poster-tile-pdf",
      "separations-pdf",
      "preflight-pdf",
      "fix-hairlines-pdf",
      "grayscale-pdf",
      "pdf-layout",
    ],
  },
  {
    id: "make",
    icon: "Shapes",
    label: { en: "Make printables", id: "Buat bahan cetak" },
    hint: { en: "ID photos, labels, certificates, QR, calendars", id: "Pas foto, label, sertifikat, QR, kalender" },
    href: "/make",
    slugs: [
      "id-photo",
      "photo-prints",
      "labels-envelopes",
      "mail-merge",
      "qr-barcode",
      "paper-generator",
      "calendar-planner",
      "favicon-generator",
    ],
  },
  {
    id: "scan",
    icon: "ScanText",
    label: { en: "Scan & clean up", id: "Pindai & rapikan" },
    hint: { en: "Phone photos to crisp PDFs, OCR, ID copies", id: "Foto HP jadi PDF rapi, OCR, salinan KTP" },
    href: "/scan",
    slugs: ["photo-scan", "id-card-copy", "signature-extract", "long-scan-split", "ocr-extract", "images-to-pdf"],
  },
  {
    id: "image",
    icon: "Image",
    label: { en: "Images & AI", id: "Gambar & AI" },
    hint: { en: "Remove backgrounds, upscale, convert", id: "Hapus latar, perbesar, ubah format" },
    slugs: ["remove-background", "universal-upscaler", "image-converter", "compress-image", "upscale-pdf"],
  },
  {
    id: "media",
    icon: "Clapperboard",
    label: { en: "Video & audio", id: "Video & audio" },
    hint: { en: "Convert, trim, GIFs, extract sound", id: "Ubah format, potong, GIF, ambil suara" },
    slugs: ["video-converter", "video-to-gif", "audio-converter", "extract-audio", "compress-video", "compress-audio"],
  },
];

const BY_SLUG = new Map(TOOLS_REGISTRY.map((t) => [t.slug, t]));

/** Registry tools for an intent, in the intent's order, skipping slugs not built yet. */
export function toolsForIntent(intent: IntentDef, filter?: (t: ToolDefinition) => boolean): ToolDefinition[] {
  return intent.slugs.map((s) => BY_SLUG.get(s)).filter((t): t is ToolDefinition => Boolean(t) && (!filter || filter(t!)));
}

export function getIntent(id: IntentId): IntentDef {
  return INTENTS.find((i) => i.id === id)!;
}

export function hrefForTool(tool: ToolDefinition): string {
  return tool.routeOverride || `/tools/${tool.slug}`;
}

/** First intent that lists this tool, used for its colour identity. */
export function intentForSlug(slug: string): IntentDef | undefined {
  return INTENTS.find((i) => i.slugs.includes(slug));
}
