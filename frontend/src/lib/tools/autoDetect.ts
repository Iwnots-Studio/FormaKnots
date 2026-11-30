import { getToolBySlug, type ToolDefinition } from "./registry";

export interface DetectedFileSummary {
  totalBytes: number;
  count: number;
  extensions: string[];
  hasPdf: boolean;
  hasImage: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  hasOffice: boolean;
  hasData: boolean;
  hasArchive: boolean;
  hasEbook: boolean;
}

export interface SmartSuggestion {
  tool: ToolDefinition;
  reasonEn: string;
  reasonId: string;
  suggestedPipeline?: string;
}

export function summarizeDroppedFiles(
  files: Array<{ name: string; size: number; type?: string }>
): DetectedFileSummary {
  const exts = new Set<string>();
  let totalBytes = 0;
  let hasPdf = false;
  let hasImage = false;
  let hasVideo = false;
  let hasAudio = false;
  let hasOffice = false;
  let hasData = false;
  let hasArchive = false;
  let hasEbook = false;

  for (const f of files) {
    totalBytes += f.size;
    const ext = f.name.includes(".") ? `.${f.name.split(".").pop()!.toLowerCase()}` : "";
    if (ext) exts.add(ext);

    if (ext === ".pdf" || f.type === "application/pdf") hasPdf = true;
    else if (
      [".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".bmp", ".tiff", ".heic", ".ico"].includes(ext) ||
      f.type?.startsWith("image/")
    ) {
      hasImage = true;
    } else if (
      [".mp4", ".mov", ".mkv", ".webm", ".avi"].includes(ext) ||
      f.type?.startsWith("video/")
    ) {
      hasVideo = true;
    } else if (
      [".mp3", ".wav", ".m4a", ".ogg", ".flac", ".opus"].includes(ext) ||
      f.type?.startsWith("audio/")
    ) {
      hasAudio = true;
    } else if ([".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".rtf"].includes(ext)) {
      hasOffice = true;
    } else if ([".csv", ".json", ".md", ".html", ".htm", ".txt"].includes(ext)) {
      hasData = true;
    } else if ([".zip", ".tar", ".tgz", ".gz"].includes(ext)) {
      hasArchive = true;
    } else if (ext === ".epub") {
      hasEbook = true;
    }
  }

  return {
    totalBytes,
    count: files.length,
    extensions: Array.from(exts),
    hasPdf,
    hasImage,
    hasVideo,
    hasAudio,
    hasOffice,
    hasData,
    hasArchive,
    hasEbook,
  };
}

export function detectSmartSuggestions(
  files: Array<{ name: string; size: number; type?: string }>
): { summary: DetectedFileSummary; suggestions: SmartSuggestion[] } {
  const summary = summarizeDroppedFiles(files);
  const suggestions: SmartSuggestion[] = [];
  const pushSlug = (slug: string, reasonEn: string, reasonId: string, suggestedPipeline?: string) => {
    const tool = getToolBySlug(slug);
    if (tool && !suggestions.some((s) => s.tool.slug === slug)) {
      suggestions.push({ tool, reasonEn, reasonId, suggestedPipeline });
    }
  };

  if (summary.hasPdf) {
    if (summary.count > 1) {
      pushSlug("merge-pdf", "Combine all dropped PDFs locally", "Gabungkan semua PDF secara lokal");
    }
    pushSlug(
      "target-size-pdf",
      "Compress strictly under portal KB/MB limit",
      "Kompres paksa di bawah batas KB/MB portal",
    );
    pushSlug("compress-pdf", "Shrink PDF size cleanly", "Perkecil ukuran PDF dengan cepat");
    pushSlug("upscale-pdf", "Enhance & upscale blurry PDF scans up to 4x DPI", "Tajamkan scan PDF buram hingga 4x DPI");
    pushSlug("reposition-pdf", "Shift X/Y, scale, align, or add binding margin offsets", "Geser posisi X/Y, skala, atau atur margin jilid PDF");
    pushSlug("organize-pdf", "Reorder, sign, watermark, or redact in Studio", "Atur halaman, eSign, watermark & redaksi di Studio");
    pushSlug("pdf-to-word", "Convert PDF to editable DOCX", "Ubah PDF menjadi dokumen Word DOCX");
    pushSlug("ocr-extract", "Extract scanned text via OCR", "Ekstrak teks hasil scan dengan OCR");
    pushSlug("metadata-stripper", "Inspect & strip hidden metadata", "Periksa & hapus metadata tersembunyi");
  }

  if (summary.hasImage) {
    pushSlug(
      "compress-image",
      "Shrink image size or hit exact KB target",
      "Perkecil ukuran gambar atau capai target KB pasti",
    );
    pushSlug("universal-upscaler", "Upscale photo/art resolution 1.5x–4x cleanly", "Perbesar resolusi foto/ilustrasi 1.5x–4x tajam");
    pushSlug("remove-background", "Remove image background to transparent PNG or custom backdrop", "Hapus background gambar ke PNG transparan atau warna custom");
    pushSlug("image-converter", "Convert to WebP, AVIF, JPG, PNG, or resize", "Konversi ke WebP, AVIF, JPG, PNG, atau resize");
    pushSlug(
      "images-to-pdf",
      summary.count > 1 ? "Compile batch images into 1 PDF" : "Convert image to paginated PDF",
      summary.count > 1 ? "Gabungkan batch gambar menjadi 1 PDF" : "Ubah gambar menjadi file PDF",
    );
    pushSlug("metadata-stripper", "Strip GPS & camera EXIF privacy tags", "Hapus tag GPS & EXIF kamera demi privasi");
    pushSlug("ocr-extract", "Read text from this image using OCR", "Baca teks dari gambar menggunakan OCR");
  }

  if (summary.hasVideo) {
    pushSlug("compress-video", "Compress MP4/WebM or target exact MB", "Kompres MP4/WebM atau target MB pasti");
    pushSlug("universal-upscaler", "Upscale video up to 2K 1440p / 4K UHD", "Tingkatkan resolusi video hingga 2K 1440p / 4K");
    pushSlug("video-converter", "Convert format, scale resolution, or trim", "Konversi format, ubah resolusi, atau potong durasi");
    pushSlug("video-to-gif", "Convert video clip into crisp GIF", "Ubah klip video menjadi GIF animasi");
    pushSlug("extract-audio", "Extract MP3/WAV audio track", "Ekstrak audio MP3/WAV dari video");
  }

  if (summary.hasAudio) {
    pushSlug("compress-audio", "Reduce audio bitrate or hit target KB/MB", "Perkecil bitrate audio atau target KB/MB");
    pushSlug("universal-upscaler", "Upsample audio to 48/96kHz + clarity boost", "Upgrade audio ke 48/96kHz + penjernih suara");
    pushSlug("audio-converter", "Convert between MP3, WAV, M4A, FLAC, Opus", "Konversi antar MP3, WAV, M4A, FLAC, Opus");
  }

  if (summary.hasOffice) {
    if (summary.extensions.some((e) => [".docx", ".doc", ".rtf"].includes(e))) {
      pushSlug("word-to-pdf", "Convert Word document to PDF", "Konversi dokumen Word menjadi PDF");
    }
    if (summary.extensions.some((e) => [".xlsx", ".xls"].includes(e))) {
      pushSlug("excel-to-pdf", "Render spreadsheet to PDF", "Konversi spreadsheet menjadi PDF");
      pushSlug("data-to-pdf", "Convert XLSX to CSV or JSON", "Konversi XLSX ke CSV atau JSON");
    }
    if (summary.extensions.some((e) => [".pptx", ".ppt"].includes(e))) {
      pushSlug("ppt-to-pdf", "Convert presentation slides to PDF", "Konversi slide presentasi menjadi PDF");
    }
  }

  if (summary.hasData) {
    pushSlug("data-to-pdf", "Convert between CSV, JSON, XLSX, and PDF", "Konversi antar CSV, JSON, XLSX, dan PDF");
    pushSlug("markdown-to-pdf", "Render Markdown/HTML/TXT into styled PDF", "Render Markdown/HTML/TXT menjadi PDF rapi");
    pushSlug("ebook-converter", "Compile Markdown/HTML/TXT into clean EPUB", "Susun Markdown/HTML/TXT menjadi eBook EPUB");
  }

  if (summary.hasArchive) {
    pushSlug(
      "archive-optimizer",
      "Compress images & PDFs inside ZIP/TAR archive",
      "Kompres ulang gambar & PDF di dalam arsip ZIP/TAR",
    );
  }

  if (summary.hasEbook) {
    pushSlug(
      "ebook-converter",
      "Convert EPUB eBook to PDF, Markdown, HTML, or DOCX",
      "Konversi eBook EPUB menjadi PDF, Markdown, HTML, atau DOCX",
    );
  }

  if (summary.hasPdf && summary.count === 2) {
    pushSlug("compare-pdf", "Compare text & visual pixel diffs across 2 PDFs", "Bandingkan diff teks & piksel antar 2 PDF");
  }

  if (summary.hasImage && summary.count === 1) {
    pushSlug("favicon-generator", "Generate favicon.ico & PWA icon bundle", "Buat paket favicon.ico & ikon PWA");
  }

  return { summary, suggestions: suggestions.slice(0, 6) };
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}
