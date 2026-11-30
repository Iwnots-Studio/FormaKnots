import type { Locale } from "@/lib/i18n/dictionaries";

export type ToolCategory =
  | "compress"
  | "organize-edit"
  | "to-pdf"
  | "from-pdf"
  | "media-image"
  | "video-audio"
  | "security-ocr";

export type ExecutionMode = "browser" | "server" | "hybrid";

export interface ToolDefinition {
  slug: string;
  category: ToolCategory;
  executionMode: ExecutionMode;
  iconName: string;
  acceptedExtensions: string[];
  acceptAttr: string;
  multiple: boolean;
  supportsTargetSize: boolean;
  supportsCustomControls: boolean;
  routeOverride?: string;
  title: Record<Locale, string>;
  shortDesc: Record<Locale, string>;
  relatedSlugs: string[];
}

export const CATEGORY_META: Record<
  ToolCategory,
  { label: Record<Locale, string>; subtitle: Record<Locale, string>; badgeClass: string; iconColor: string }
> = {
  compress: {
    label: { en: "Compress & Optimize", id: "Kompresi & Optimasi" },
    subtitle: {
      en: "Lossless, Strong, exact KB/MB portal limits, and ZIP/TAR batch optimization.",
      id: "Mode Basic, Strong, batas ukuran KB/MB portal, dan optimasi arsip ZIP/TAR.",
    },
    badgeClass:
      "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-900",
    iconColor: "text-orange-600 dark:text-orange-400",
  },
  "organize-edit": {
    label: { en: "PDF Studio & Edit", id: "Edit & Tata Letak PDF" },
    subtitle: {
      en: "Reorder, rotate, split, merge, eSign, watermark, number, crop, fill forms & upscale scans.",
      id: "Susun ulang, putar, pisah, gabung, eSign, watermark, nomor halaman, form & upscaler PDF.",
    },
    badgeClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900",
    iconColor: "text-rose-600 dark:text-rose-400",
  },
  "to-pdf": {
    label: { en: "Convert to PDF & Data", id: "Konversi ke PDF & Data" },
    subtitle: {
      en: "Turn images, Word, Excel, PowerPoint, Markdown, HTML, CSV, and JSON into structured PDFs.",
      id: "Ubah gambar, Word, Excel, PowerPoint, Markdown, HTML, CSV, dan JSON menjadi PDF rapi.",
    },
    badgeClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-900",
    iconColor: "text-blue-600 dark:text-blue-400",
  },
  "from-pdf": {
    label: { en: "Extract PDF & eBook", id: "Ekstrak PDF & eBook" },
    subtitle: {
      en: "Convert PDFs to editable Office docs, images, Markdown, or bundle eBooks in EPUB format.",
      id: "Ubah PDF ke DOCX, Excel, PPTX, gambar, teks/Markdown, maupun konversi eBook EPUB.",
    },
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900",
    iconColor: "text-emerald-600 dark:text-emerald-400",
  },
  "media-image": {
    label: { en: "Image, AI & Icons", id: "Gambar, AI & Ikon" },
    subtitle: {
      en: "AI Background Remover, multi-format 2x–4x Upscaler, WebP/AVIF/HEIC converter & PWA Favicons.",
      id: "Hapus background AI, Upscaler 2x–4x, konversi WebP/AVIF/HEIC, dan generator Favicon.",
    },
    badgeClass:
      "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-900",
    iconColor: "text-violet-600 dark:text-violet-400",
  },
  "video-audio": {
    label: { en: "Video, GIF & Audio", id: "Video, GIF & Audio" },
    subtitle: {
      en: "Transcode MP4/WebM/MOV, create optimized GIF clips, extract tracks, and upsample audio.",
      id: "Konversi MP4/WebM/MOV, buat klip GIF animasi, ekstrak audio, dan tingkatkan bitrate.",
    },
    badgeClass:
      "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-900",
    iconColor: "text-indigo-600 dark:text-indigo-400",
  },
  "security-ocr": {
    label: { en: "OCR, Security & Compare", id: "OCR, Keamanan & Audit" },
    subtitle: {
      en: "Searchable OCR, AES-256 PDF locking/unlocking, metadata privacy scrubber & visual diffing.",
      id: "OCR teks/PDF, enkripsi/buka kunci AES-256, penghapus metadata & bandingkan revisi PDF.",
    },
    badgeClass:
      "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-900",
    iconColor: "text-teal-600 dark:text-teal-400",
  },
};

export const CATEGORY_ORDER: ToolCategory[] = [
  "compress",
  "organize-edit",
  "to-pdf",
  "from-pdf",
  "media-image",
  "video-audio",
  "security-ocr",
];

export const POPULAR_TOOL_SLUGS: string[] = [
  "compress-pdf",
  "target-size-pdf",
  "merge-pdf",
  "organize-pdf",
  "pdf-to-word",
  "images-to-pdf",
  "remove-background",
  "universal-upscaler",
];

export const POPULAR_GROUP_META = {
  label: { en: "Most Popular", id: "Paling Populer" },
  subtitle: {
    en: "Most frequently used PDF, compression, conversion & AI tools for quick daily access.",
    id: "Fitur PDF, kompresi, konversi & AI yang paling sering digunakan untuk akses cepat.",
  },
  badgeClass:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900",
  iconColor: "text-amber-600 dark:text-amber-400",
} as const;

export const TOOLS_REGISTRY: ToolDefinition[] = [
  // 1. Compress & Optimize (6)
  {
    slug: "compress-pdf",
    category: "compress",
    executionMode: "server",
    iconName: "Minimize2",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: true,
    supportsCustomControls: true,
    title: { en: "Compress PDF", id: "Kompres PDF" },
    shortDesc: {
      en: "Shrink PDF size via Basic, Strong, Exact Target KB/MB, or Custom DPI/Quality.",
      id: "Perkecil ukuran PDF lewat mode Basic, Strong, Target KB/MB pasti, atau DPI/Kualitas Custom.",
    },
    relatedSlugs: ["target-size-pdf", "merge-pdf", "metadata-stripper"],
  },
  {
    slug: "target-size-pdf",
    category: "compress",
    executionMode: "server",
    iconName: "Gauge",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: true,
    supportsCustomControls: true,
    title: { en: "Target-Size PDF (< X MB)", id: "PDF Target Ukuran (< X MB)" },
    shortDesc: {
      en: "Automatically hit strict portal upload limits like 200 KB, 500 KB, or 1 MB.",
      id: "Otomatis capai batas ukuran portal seperti 200 KB, 500 KB, 1 MB, atau ukuran custom.",
    },
    relatedSlugs: ["compress-pdf", "compress-image", "pdf-to-word"],
  },
  {
    slug: "compress-image",
    category: "compress",
    executionMode: "hybrid",
    iconName: "ImageDown",
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".tiff"],
    acceptAttr: "image/*",
    multiple: true,
    supportsTargetSize: true,
    supportsCustomControls: true,
    title: { en: "Compress Image", id: "Kompres Gambar" },
    shortDesc: {
      en: "Optimize JPG, PNG, WebP, or AVIF locally or hit an exact KB target.",
      id: "Optimasi JPG, PNG, WebP, atau AVIF secara lokal atau sesuai target KB pasti.",
    },
    relatedSlugs: ["image-converter", "images-to-pdf", "metadata-stripper"],
  },
  {
    slug: "compress-video",
    category: "compress",
    executionMode: "hybrid",
    iconName: "Film",
    acceptedExtensions: [".mp4", ".mov", ".mkv", ".webm", ".avi"],
    acceptAttr: "video/*",
    multiple: true,
    supportsTargetSize: true,
    supportsCustomControls: true,
    title: { en: "Compress Video", id: "Kompres Video" },
    shortDesc: {
      en: "Shrink MP4/MOV/WebM with CRF, scaling, trim, 2-pass target MB, or browser FFmpeg WASM.",
      id: "Perkecil MP4/MOV/WebM lewat CRF, resolusi, trim, target MB 2-pass, atau FFmpeg WASM lokal.",
    },
    relatedSlugs: ["video-converter", "video-to-gif", "extract-audio"],
  },
  {
    slug: "compress-audio",
    category: "compress",
    executionMode: "hybrid",
    iconName: "AudioLines",
    acceptedExtensions: [".mp3", ".wav", ".m4a", ".ogg", ".flac", ".opus"],
    acceptAttr: "audio/*",
    multiple: true,
    supportsTargetSize: true,
    supportsCustomControls: true,
    title: { en: "Compress Audio", id: "Kompres Audio" },
    shortDesc: {
      en: "Reduce MP3/WAV/FLAC bitrate or trim clips locally via browser WASM or native FFmpeg.",
      id: "Kurangi bitrate MP3/WAV/FLAC atau potong klip secara lokal via browser WASM maupun FFmpeg.",
    },
    relatedSlugs: ["audio-converter", "extract-audio", "compress-video"],
  },
  {
    slug: "archive-optimizer",
    category: "compress",
    executionMode: "server",
    iconName: "Archive",
    acceptedExtensions: [".zip", ".tar", ".tgz", ".gz", ".pdf", ".png", ".jpg", ".jpeg", ".webp", ".docx"],
    acceptAttr: ".zip,.tar,.tgz,.gz,.pdf,image/*,.docx",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Archive ZIP / TAR Optimizer", id: "Optimizer Arsip ZIP / TAR" },
    shortDesc: {
      en: "Re-compress nested images & PDFs inside ZIP/TAR archives or pack mixed files cleanly.",
      id: "Kompres ulang gambar & PDF di dalam arsip ZIP/TAR atau kemas multi-file secara ringkas.",
    },
    relatedSlugs: ["compress-pdf", "compress-image", "metadata-stripper"],
  },

  // 2. PDF Studio & Edit (8)
  {
    slug: "organize-pdf",
    category: "organize-edit",
    executionMode: "hybrid",
    iconName: "LayoutGrid",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: false,
    supportsTargetSize: false,
    supportsCustomControls: false,
    routeOverride: "/studio",
    title: { en: "Organize & Edit PDF Studio", id: "Atur & Edit PDF Studio" },
    shortDesc: {
      en: "Visual thumbnail grid to reorder, rotate, delete, sign, annotate, and redact.",
      id: "Grid thumbnail visual untuk atur urutan, putar, hapus, eSign, anotasi, dan redaksi.",
    },
    relatedSlugs: ["merge-pdf", "watermark-pdf", "compress-pdf"],
  },
  {
    slug: "merge-pdf",
    category: "organize-edit",
    executionMode: "browser",
    iconName: "Combine",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: false,
    title: { en: "Merge PDF", id: "Gabung PDF" },
    shortDesc: {
      en: "Combine multiple PDFs in custom drag-and-drop order 100% locally in browser.",
      id: "Gabungkan banyak PDF sesuai urutan custom 100% lokal di browser tanpa upload.",
    },
    relatedSlugs: ["split-pdf", "organize-pdf", "compress-pdf"],
  },
  {
    slug: "split-pdf",
    category: "organize-edit",
    executionMode: "browser",
    iconName: "Scissors",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: false,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Split PDF", id: "Pisah PDF" },
    shortDesc: {
      en: "Extract custom page ranges (e.g. 1-3, 5) or split every N pages locally.",
      id: "Ekstrak rentang halaman custom (mis. 1-3, 5) atau pecah tiap N halaman secara lokal.",
    },
    relatedSlugs: ["merge-pdf", "organize-pdf", "pdf-to-images"],
  },
  {
    slug: "watermark-pdf",
    category: "organize-edit",
    executionMode: "hybrid",
    iconName: "Stamp",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Watermark PDF", id: "Watermark PDF" },
    shortDesc: {
      en: "Stamp custom text watermarks with controllable angle, opacity, color, and position.",
      id: "Beri watermark teks custom dengan sudut, transparansi, warna, dan posisi bebas.",
    },
    relatedSlugs: ["organize-pdf", "protect-pdf", "compress-pdf"],
  },
  {
    slug: "page-numbers-pdf",
    category: "organize-edit",
    executionMode: "server",
    iconName: "Hash",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Add Page Numbers to PDF", id: "Tambah Nomor Halaman PDF" },
    shortDesc: {
      en: "Stamp custom Bates-style numbering (Page {n} of {total}) at any corner or footer.",
      id: "Tambahkan nomor halaman custom (Halaman {n} dari {total}) di sudut atau footer mana saja.",
    },
    relatedSlugs: ["watermark-pdf", "organize-pdf", "pdf-layout"],
  },
  {
    slug: "pdf-layout",
    category: "organize-edit",
    executionMode: "server",
    iconName: "Columns2",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Crop Margins & N-Up PDF", id: "Potong Margin & N-Up PDF" },
    shortDesc: {
      en: "Trim PDF margins in points and impose 2-up or 4-up handout sheets on A4/Letter.",
      id: "Potong margin PDF secara presisi dan susun lembar 2-up atau 4-up pada kertas A4/Letter.",
    },
    relatedSlugs: ["organize-pdf", "reposition-pdf", "page-numbers-pdf"],
  },
  {
    slug: "reposition-pdf",
    category: "organize-edit",
    executionMode: "hybrid",
    iconName: "Move",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: {
      en: "Reposition & Align PDF Pages",
      id: "Reposisi Konten & Margin PDF",
    },
    shortDesc: {
      en: "Visually drag to shift X/Y content, rescale 25–200%, rotate, align, or add binding offsets.",
      id: "Geser konten X/Y secara visual, atur skala 25–200%, putar, ratakan, atau tambah margin jilid PDF.",
    },
    relatedSlugs: ["organize-pdf", "pdf-layout", "watermark-pdf"],
  },
  {
    slug: "pdf-form-filler",
    category: "organize-edit",
    executionMode: "server",
    iconName: "ClipboardCheck",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: false,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "PDF Form Filler & Flattener", id: "Isi & Flatten Formulir PDF" },
    shortDesc: {
      en: "Inspect AcroForm text, checkbox & dropdown fields interactively, fill values, and flatten.",
      id: "Periksa field AcroForm (teks, centang, dropdown), isi nilai secara interaktif, lalu flatten.",
    },
    relatedSlugs: ["organize-pdf", "protect-pdf", "compare-pdf"],
  },
  {
    slug: "upscale-pdf",
    category: "organize-edit",
    executionMode: "server",
    iconName: "ZoomIn",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: {
      en: "PDF HD Upscaler & Scan Enhancer",
      id: "Upscaler PDF HD & Penajam Scan",
    },
    shortDesc: {
      en: "Super-scale blurry scanned PDFs up to 4x DPI with OpenCV Lanczos, denoise & CLAHE contrast.",
      id: "Perjelas hasil scan PDF buram hingga 4x DPI dengan OpenCV Lanczos, denoise & kontras CLAHE.",
    },
    relatedSlugs: ["universal-upscaler", "ocr-extract", "pdf-to-images"],
  },

  // 3. Convert to PDF & Data (6)
  {
    slug: "images-to-pdf",
    category: "to-pdf",
    executionMode: "hybrid",
    iconName: "Images",
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tiff"],
    acceptAttr: "image/*",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Images to PDF", id: "Gambar ke PDF" },
    shortDesc: {
      en: "Combine JPG, PNG, and WebP into one paginated PDF with custom paper & margins.",
      id: "Gabungkan JPG, PNG, dan WebP menjadi satu PDF dengan ukuran kertas & margin custom.",
    },
    relatedSlugs: ["merge-pdf", "compress-pdf", "pdf-to-images"],
  },
  {
    slug: "word-to-pdf",
    category: "to-pdf",
    executionMode: "server",
    iconName: "FileText",
    acceptedExtensions: [".docx", ".doc", ".rtf", ".txt"],
    acceptAttr: ".doc,.docx,.rtf,.txt",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Word to PDF", id: "Word ke PDF" },
    shortDesc: {
      en: "Convert DOCX and RTF documents into clean PDFs with custom page layout.",
      id: "Ubah dokumen DOCX dan RTF menjadi PDF rapi dengan layout kertas custom.",
    },
    relatedSlugs: ["pdf-to-word", "excel-to-pdf", "compress-pdf"],
  },
  {
    slug: "excel-to-pdf",
    category: "to-pdf",
    executionMode: "server",
    iconName: "Table",
    acceptedExtensions: [".xlsx", ".xls", ".csv"],
    acceptAttr: ".xlsx,.xls,.csv",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Excel & CSV to PDF", id: "Excel & CSV ke PDF" },
    shortDesc: {
      en: "Render spreadsheets into crisp landscape or portrait PDF tables.",
      id: "Render spreadsheet XLSX/CSV menjadi tabel PDF portrait atau landscape rapi.",
    },
    relatedSlugs: ["pdf-to-excel", "data-to-pdf", "word-to-pdf"],
  },
  {
    slug: "ppt-to-pdf",
    category: "to-pdf",
    executionMode: "server",
    iconName: "Presentation",
    acceptedExtensions: [".pptx", ".ppt"],
    acceptAttr: ".ppt,.pptx",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "PowerPoint to PDF", id: "PowerPoint ke PDF" },
    shortDesc: {
      en: "Turn PPTX slide decks into portable PDFs ready for sharing.",
      id: "Konversi slide presentasi PPTX menjadi file PDF siap bagikan.",
    },
    relatedSlugs: ["pdf-to-ppt", "compress-pdf", "word-to-pdf"],
  },
  {
    slug: "markdown-to-pdf",
    category: "to-pdf",
    executionMode: "server",
    iconName: "FileCode2",
    acceptedExtensions: [".md", ".html", ".htm", ".txt"],
    acceptAttr: ".md,.html,.htm,.txt",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Markdown & HTML to PDF", id: "Markdown & HTML ke PDF" },
    shortDesc: {
      en: "Convert Markdown, HTML, and TXT notes to styled PDFs with custom margins.",
      id: "Konversi catatan Markdown, HTML, dan TXT menjadi PDF bergaya dokumen rapi.",
    },
    relatedSlugs: ["pdf-to-text", "data-to-pdf", "word-to-pdf"],
  },
  {
    slug: "data-to-pdf",
    category: "to-pdf",
    executionMode: "hybrid",
    iconName: "Braces",
    acceptedExtensions: [".csv", ".json", ".xlsx"],
    acceptAttr: ".csv,.json,.xlsx",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "CSV / JSON / Data Suite", id: "Konverter CSV / JSON / Data" },
    shortDesc: {
      en: "Convert between CSV, JSON, Markdown tables, XLSX, and formatted PDF.",
      id: "Konversi bolak-balik antar CSV, JSON, tabel Markdown, XLSX, dan PDF terformat.",
    },
    relatedSlugs: ["excel-to-pdf", "pdf-to-excel", "markdown-to-pdf"],
  },

  // 4. Extract PDF & eBook (6)
  {
    slug: "pdf-to-word",
    category: "from-pdf",
    executionMode: "server",
    iconName: "FileType2",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "PDF to Word", id: "PDF ke Word" },
    shortDesc: {
      en: "Convert PDF pages back into editable DOCX documents with custom page ranges.",
      id: "Ubah halaman PDF kembali menjadi dokumen DOCX yang bisa diedit.",
    },
    relatedSlugs: ["word-to-pdf", "pdf-to-excel", "ocr-extract"],
  },
  {
    slug: "pdf-to-excel",
    category: "from-pdf",
    executionMode: "server",
    iconName: "Sheet",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "PDF to Excel / CSV", id: "PDF ke Excel / CSV" },
    shortDesc: {
      en: "Extract structured tables from PDFs directly into XLSX spreadsheets or CSV.",
      id: "Ekstrak tabel terstruktur dari PDF langsung ke file Excel XLSX atau CSV.",
    },
    relatedSlugs: ["excel-to-pdf", "data-to-pdf", "pdf-to-word"],
  },
  {
    slug: "pdf-to-ppt",
    category: "from-pdf",
    executionMode: "server",
    iconName: "MonitorPlay",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "PDF to PowerPoint", id: "PDF ke PowerPoint" },
    shortDesc: {
      en: "Turn PDF reports into editable PPTX slide decks with speaker notes.",
      id: "Ubah laporan PDF menjadi slide PPTX lengkap dengan catatan teks pembicara.",
    },
    relatedSlugs: ["ppt-to-pdf", "pdf-to-images", "pdf-to-word"],
  },
  {
    slug: "pdf-to-images",
    category: "from-pdf",
    executionMode: "hybrid",
    iconName: "Image",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: false,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "PDF to JPG / PNG / WebP", id: "PDF ke JPG / PNG / WebP" },
    shortDesc: {
      en: "Export selected PDF pages to crisp images with custom DPI and ZIP download.",
      id: "Ekspor halaman PDF pilihan menjadi gambar tajam dengan DPI custom dan unduhan ZIP.",
    },
    relatedSlugs: ["images-to-pdf", "compress-image", "split-pdf"],
  },
  {
    slug: "pdf-to-text",
    category: "from-pdf",
    executionMode: "server",
    iconName: "AlignLeft",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "PDF to Text / Markdown", id: "PDF ke Teks / Markdown" },
    shortDesc: {
      en: "Extract clean text, Markdown headings, or HTML from digital PDFs.",
      id: "Ekstrak teks bersih, heading Markdown, atau HTML dari dokumen PDF.",
    },
    relatedSlugs: ["ocr-extract", "markdown-to-pdf", "pdf-to-word"],
  },
  {
    slug: "ebook-converter",
    category: "from-pdf",
    executionMode: "server",
    iconName: "BookOpen",
    acceptedExtensions: [".epub", ".pdf", ".md", ".html", ".htm", ".docx", ".txt"],
    acceptAttr: ".epub,.pdf,.md,.html,.htm,.docx,.txt",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "eBook EPUB Converter", id: "Konverter eBook EPUB" },
    shortDesc: {
      en: "Convert EPUB ebooks to PDF, Markdown, HTML, DOCX, or compile documents into clean EPUB.",
      id: "Konversi eBook EPUB ke PDF, Markdown, HTML, DOCX, atau susun dokumen menjadi EPUB rapi.",
    },
    relatedSlugs: ["markdown-to-pdf", "pdf-to-text", "pdf-to-word"],
  },

  // 5. Image, AI & Icons (4)
  {
    slug: "remove-background",
    category: "media-image",
    executionMode: "hybrid",
    iconName: "Eraser",
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".tiff", ".heic"],
    acceptAttr: "image/*,.heic,.heif",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: {
      en: "AI Background Remover",
      id: "Hapus Background Gambar (AI)",
    },
    shortDesc: {
      en: "Cut out portraits, products & anime art cleanly to transparent PNG or solid/blurred backdrop.",
      id: "Hapus latar belakang foto, produk & ilustrasi ke PNG transparan atau warna/blur kustom.",
    },
    relatedSlugs: ["universal-upscaler", "image-converter", "compress-image"],
  },
  {
    slug: "universal-upscaler",
    category: "media-image",
    executionMode: "hybrid",
    iconName: "Maximize2",
    acceptedExtensions: [
      ".jpg",
      ".jpeg",
      ".png",
      ".webp",
      ".avif",
      ".bmp",
      ".tiff",
      ".heic",
      ".pdf",
      ".mp4",
      ".mov",
      ".mkv",
      ".webm",
      ".avi",
      ".mp3",
      ".wav",
      ".m4a",
      ".ogg",
      ".flac",
      ".opus",
      ".zip",
      ".tar",
      ".tgz",
    ],
    acceptAttr: "image/*,video/*,audio/*,.pdf,.zip,.tar,.tgz,.heic",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: {
      en: "Universal Format Upscaler (All Formats)",
      id: "Upscaler Universal (Semua Format)",
    },
    shortDesc: {
      en: "Upscale Image (2x–4x OpenCV), Video (1440p/4K), Audio (48/96kHz), PDF scans & ZIP bundles.",
      id: "Tingkatkan resolusi Gambar (2x–4x), Video (2K/4K), Audio (48/96kHz), Scan PDF & ZIP.",
    },
    relatedSlugs: ["upscale-pdf", "image-converter", "video-converter"],
  },
  {
    slug: "image-converter",
    category: "media-image",
    executionMode: "hybrid",
    iconName: "RefreshCw",
    acceptedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".bmp", ".tiff", ".ico", ".heic"],
    acceptAttr: "image/*,.heic,.heif",
    multiple: true,
    supportsTargetSize: true,
    supportsCustomControls: true,
    title: { en: "Image Format Converter", id: "Konverter Format Gambar" },
    shortDesc: {
      en: "Convert JPG, PNG, WebP, AVIF, HEIC, TIFF, and ICO with custom resize & quality.",
      id: "Konversi JPG, PNG, WebP, AVIF, HEIC, TIFF, dan ICO dengan resize & kualitas custom.",
    },
    relatedSlugs: ["compress-image", "images-to-pdf", "metadata-stripper"],
  },
  {
    slug: "favicon-generator",
    category: "media-image",
    executionMode: "server",
    iconName: "Globe",
    acceptedExtensions: [".png", ".jpg", ".jpeg", ".webp", ".ico", ".bmp"],
    acceptAttr: "image/*",
    multiple: false,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Favicon & PWA Icon Generator", id: "Generator Favicon & Ikon PWA" },
    shortDesc: {
      en: "Generate multi-size favicon.ico, Apple Touch, PWA 192/512 PNGs, site.webmanifest & HTML tags.",
      id: "Buat paket favicon.ico multi-ukuran, Apple Touch, PNG PWA 192/512, site.webmanifest & tag HTML.",
    },
    relatedSlugs: ["image-converter", "compress-image", "metadata-stripper"],
  },

  // 6. Video, GIF & Audio (4)
  {
    slug: "video-converter",
    category: "video-audio",
    executionMode: "hybrid",
    iconName: "Clapperboard",
    acceptedExtensions: [".mp4", ".mov", ".mkv", ".webm", ".avi"],
    acceptAttr: "video/*",
    multiple: true,
    supportsTargetSize: true,
    supportsCustomControls: true,
    title: { en: "Video Converter", id: "Konverter Video" },
    shortDesc: {
      en: "Transcode between MP4, WebM, MOV, MKV, and AVI with custom resolution & trim.",
      id: "Konversi antar format MP4, WebM, MOV, MKV, dan AVI dengan resolusi & trim custom.",
    },
    relatedSlugs: ["compress-video", "video-to-gif", "extract-audio"],
  },
  {
    slug: "video-to-gif",
    category: "video-audio",
    executionMode: "hybrid",
    iconName: "Sparkles",
    acceptedExtensions: [".mp4", ".mov", ".mkv", ".webm", ".avi"],
    acceptAttr: "video/*",
    multiple: false,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Video to Animated GIF", id: "Video ke GIF Animasi" },
    shortDesc: {
      en: "Create palette-optimized GIF clips with custom FPS, width, and trim range.",
      id: "Buat klip GIF jernih dengan palet optimal, FPS, lebar, dan potong durasi custom.",
    },
    relatedSlugs: ["compress-video", "video-converter", "compress-image"],
  },
  {
    slug: "audio-converter",
    category: "video-audio",
    executionMode: "hybrid",
    iconName: "Music",
    acceptedExtensions: [".mp3", ".wav", ".m4a", ".ogg", ".flac", ".opus"],
    acceptAttr: "audio/*",
    multiple: true,
    supportsTargetSize: true,
    supportsCustomControls: true,
    title: { en: "Audio Converter", id: "Konverter Audio" },
    shortDesc: {
      en: "Convert MP3, WAV, M4A, OGG, FLAC, and Opus with custom bitrate & trim.",
      id: "Konversi MP3, WAV, M4A, OGG, FLAC, dan Opus dengan bitrate & trim custom.",
    },
    relatedSlugs: ["compress-audio", "extract-audio", "compress-video"],
  },
  {
    slug: "extract-audio",
    category: "video-audio",
    executionMode: "hybrid",
    iconName: "FileAudio",
    acceptedExtensions: [".mp4", ".mov", ".mkv", ".webm", ".avi"],
    acceptAttr: "video/*",
    multiple: true,
    supportsTargetSize: true,
    supportsCustomControls: true,
    title: { en: "Extract Audio from Video", id: "Ekstrak Audio dari Video" },
    shortDesc: {
      en: "Pull clean MP3, WAV, or M4A audio tracks directly from any video file.",
      id: "Ambil track audio MP3, WAV, atau M4A jernih langsung dari file video.",
    },
    relatedSlugs: ["audio-converter", "compress-audio", "video-converter"],
  },

  // 7. OCR, Security & Compare (5)
  {
    slug: "ocr-extract",
    category: "security-ocr",
    executionMode: "hybrid",
    iconName: "ScanText",
    acceptedExtensions: [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".tiff"],
    acceptAttr: ".pdf,image/*",
    multiple: false,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "OCR & Searchable PDF", id: "OCR & PDF Dapat Dicari" },
    shortDesc: {
      en: "Recognize text in scans (EN/ID) via local browser Tesseract.js or server OCR.",
      id: "Ekstrak teks dari hasil scan (EN/ID) lewat browser lokal atau worker OCR.",
    },
    relatedSlugs: ["pdf-to-text", "pdf-to-word", "pdf-to-excel"],
  },
  {
    slug: "protect-pdf",
    category: "security-ocr",
    executionMode: "server",
    iconName: "Lock",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Protect PDF (AES-256)", id: "Kunci PDF (AES-256)" },
    shortDesc: {
      en: "Encrypt PDFs with strong password protection and custom print/copy permissions.",
      id: "Enkripsi PDF dengan password kuat serta izin cetak & salin yang bisa diatur.",
    },
    relatedSlugs: ["unlock-pdf", "metadata-stripper", "watermark-pdf"],
  },
  {
    slug: "unlock-pdf",
    category: "security-ocr",
    executionMode: "server",
    iconName: "Unlock",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: false,
    supportsTargetSize: false,
    supportsCustomControls: true,
    title: { en: "Unlock PDF", id: "Buka Kunci PDF" },
    shortDesc: {
      en: "Remove password protection from authorized PDF documents.",
      id: "Hapus proteksi password dari dokumen PDF yang Anda miliki aksesnya.",
    },
    relatedSlugs: ["protect-pdf", "compress-pdf", "pdf-to-word"],
  },
  {
    slug: "metadata-stripper",
    category: "security-ocr",
    executionMode: "hybrid",
    iconName: "ShieldCheck",
    acceptedExtensions: [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".mp4", ".mp3"],
    acceptAttr: ".pdf,image/*,video/*,audio/*",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: false,
    title: { en: "Metadata & EXIF Stripper", id: "Penghapus Metadata & EXIF" },
    shortDesc: {
      en: "Inspect and wipe hidden GPS, author, camera, and XMP metadata fields cleanly.",
      id: "Periksa dan hapus tuntas tag GPS, penulis, kamera, dan metadata XMP tersembunyi.",
    },
    relatedSlugs: ["protect-pdf", "compress-image", "compress-pdf"],
  },
  {
    slug: "compare-pdf",
    category: "security-ocr",
    executionMode: "server",
    iconName: "FileDiff",
    acceptedExtensions: [".pdf"],
    acceptAttr: ".pdf,application/pdf",
    multiple: true,
    supportsTargetSize: false,
    supportsCustomControls: false,
    title: { en: "Compare Two PDFs", id: "Bandingkan Dua PDF" },
    shortDesc: {
      en: "Highlight page-by-page pixel differences and line-level text diffs between two PDF revisions.",
      id: "Soroti perbedaan piksel per halaman dan diff teks baris-demi-baris antara dua revisi PDF.",
    },
    relatedSlugs: ["organize-pdf", "ocr-extract", "metadata-stripper"],
  },
];

export function getToolBySlug(slug: string): ToolDefinition | undefined {
  return TOOLS_REGISTRY.find((t) => t.slug === slug);
}

/** Resolve ordered curated popular tools from any filtered or full tool list. */
export function getPopularTools(sourceTools: ToolDefinition[] = TOOLS_REGISTRY): ToolDefinition[] {
  const bySlug = new Map(sourceTools.map((tool) => [tool.slug, tool]));
  return POPULAR_TOOL_SLUGS.map((slug) => bySlug.get(slug)).filter(
    (tool): tool is ToolDefinition => Boolean(tool),
  );
}
