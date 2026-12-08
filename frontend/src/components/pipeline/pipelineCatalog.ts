export type StepOp =
  | "images_to_pdf"
  | "to_pdf"
  | "convert_document"
  | "merge_pdf"
  | "split_pdf"
  | "organize_pdf"
  | "reposition_pdf"
  | "compress_pdf"
  | "upscale_pdf"
  | "watermark_pdf"
  | "page_numbers_pdf"
  | "pdf_layout"
  | "print_impose"
  | "ocr_extract"
  | "protect_pdf"
  | "unlock_pdf"
  | "pdf_to_images"
  | "remove_background"
  | "convert_image"
  | "generate_favicon"
  | "process_media"
  | "strip_metadata"
  | "optimize_archive"
  | "pack_archive";

export type StepCategory = "all" | "pdf" | "convert" | "image" | "media-archive";

export interface StepConfig {
  id: string;
  operation: StepOp;
  params: Record<string, unknown>;
}

export interface PipelineStepMeta {
  op: StepOp;
  label: string;
  category: Exclude<StepCategory, "all">;
  defaultParams: Record<string, unknown>;
}

export const PIPELINE_STEP_CATALOG: PipelineStepMeta[] = [
  // PDF Tools & Security (10)
  { op: "merge_pdf", label: "Merge PDFs", category: "pdf", defaultParams: {} },
  {
    op: "split_pdf",
    label: "Split / Extract PDF",
    category: "pdf",
    defaultParams: { page_range: "all", every_n: 1 },
  },
  {
    op: "organize_pdf",
    label: "Rotate PDF Pages",
    category: "pdf",
    defaultParams: { rotate_deg: 90, page_range: "all" },
  },
  {
    op: "compress_pdf",
    label: "Compress PDF (Presets / KB)",
    category: "pdf",
    defaultParams: { mode: "strong", target_bytes: 512000 },
  },
  {
    op: "upscale_pdf",
    label: "Upscale PDF Scan (HD)",
    category: "pdf",
    defaultParams: { scale_factor: 2.0, upscale_mode: "lanczos_sharp", target_dpi: 300, enhance_contrast: true },
  },
  {
    op: "watermark_pdf",
    label: "Watermark PDF",
    category: "pdf",
    defaultParams: { text: "CONFIDENTIAL", opacity: 0.25, position: "center", font_size: 42, angle: 45, color_hex: "#2563EB" },
  },
  {
    op: "page_numbers_pdf",
    label: "Page Numbers PDF",
    category: "pdf",
    defaultParams: { position: "bottom-center", template: "{page} / {total}", start_num: 1, font_size: 11, color_hex: "#475569" },
  },
  {
    op: "pdf_layout",
    label: "Crop Margin & N-Up PDF",
    category: "pdf",
    defaultParams: { nup: 2, page_size: "A4", crop_top_pt: 0, crop_bottom_pt: 0, crop_left_pt: 0, crop_right_pt: 0 },
  },
  {
    op: "print_impose",
    label: "Print Imposition (Booklet, N-up, Marks)",
    category: "pdf",
    defaultParams: { task: "booklet", sheet: "A4", bleed_mm: 0, crop_marks: false },
  },
  {
    op: "reposition_pdf",
    label: "Reposition & Align PDF",
    category: "pdf",
    defaultParams: {
      offset_x_pt: 0,
      offset_y_pt: 0,
      scale_percent: 100,
      rotate_deg: 0,
      target_page_size: "original",
      orientation: "auto",
      align: "center",
      mirror_even_pages: false,
      page_range: "all",
    },
  },
  {
    op: "protect_pdf",
    label: "Protect PDF (AES-256)",
    category: "pdf",
    defaultParams: { user_password: "secret", allow_print: true, allow_copy: false },
  },
  {
    op: "unlock_pdf",
    label: "Unlock PDF Password",
    category: "pdf",
    defaultParams: { password: "" },
  },

  // Conversion & OCR (5)
  {
    op: "images_to_pdf",
    label: "Images -> PDF",
    category: "convert",
    defaultParams: { page_size: "A4", margin_mm: 10 },
  },
  {
    op: "to_pdf",
    label: "Office / Markdown / eBook -> PDF",
    category: "convert",
    defaultParams: { page_size: "A4", orientation: "portrait" },
  },
  {
    op: "convert_document",
    label: "Convert Doc (DOCX/XLSX/EPUB/MD)",
    category: "convert",
    defaultParams: { target_format: "docx", page_size: "A4", orientation: "portrait", dpi: 150 },
  },
  {
    op: "pdf_to_images",
    label: "PDF -> Images (PNG/JPG/WebP)",
    category: "convert",
    defaultParams: { fmt: "png", dpi: 150, page_range: "all", upscale_factor: 1.0 },
  },
  {
    op: "ocr_extract",
    label: "OCR Extract / Searchable PDF",
    category: "convert",
    defaultParams: { language: "eng", output_format: "searchable_pdf", dpi: 200 },
  },

  // Image, AI & Icons (3)
  {
    op: "remove_background",
    label: "Remove Background (AI)",
    category: "image",
    defaultParams: { model: "auto", bg_mode: "transparent", bg_color_hex: "#FFFFFF", output_format: "png" },
  },
  {
    op: "convert_image",
    label: "Convert / Resize / Upscale Image",
    category: "image",
    defaultParams: { output_format: "webp", mode: "balanced", quality: 82, upscale_factor: 1, rotate_deg: 0 },
  },
  {
    op: "generate_favicon",
    label: "Favicon & PWA Bundle (.zip)",
    category: "image",
    defaultParams: { app_name: "FormaKnot App", short_name: "FormaKnot", theme_color: "#2563EB", background_color: "#F8FAFC" },
  },

  // Video, Audio, Archive & Privacy (4)
  {
    op: "process_media",
    label: "Video / GIF / Audio Process",
    category: "media-archive",
    defaultParams: { output_format: "mp3", mode: "balanced", resolution: "original", audio_bitrate_kbps: 192, audio_sample_rate: 48000, upscale_factor: 1.0, audio_enhance: true },
  },
  { op: "strip_metadata", label: "Strip Metadata / EXIF", category: "media-archive", defaultParams: {} },
  {
    op: "optimize_archive",
    label: "Optimize ZIP / TAR Archive",
    category: "media-archive",
    defaultParams: { image_quality: 78, convert_images_to: "keep", pdf_mode: "strong", upscale_factor: 1.0 },
  },
  {
    op: "pack_archive",
    label: "Bundle Outputs into ZIP",
    category: "media-archive",
    defaultParams: { archive_name: "formaknot_bundle.zip" },
  },
];

export const PIPELINE_STEP_LABELS: Record<StepOp, string> = Object.fromEntries(
  PIPELINE_STEP_CATALOG.map((m) => [m.op, m.label])
) as Record<StepOp, string>;

export interface PipelineRecipe {
  id: string;
  labelEn: string;
  labelId: string;
  steps: Array<{ operation: StepOp; params: Record<string, unknown> }>;
}

export const PIPELINE_RECIPES: PipelineRecipe[] = [
  {
    id: "portal-pdf",
    labelEn: "Portal Doc (<500KB + Watermark)",
    labelId: "Dokumen Portal (<500KB)",
    steps: [
      { operation: "images_to_pdf", params: { page_size: "A4", margin_mm: 10 } },
      { operation: "watermark_pdf", params: { text: "CONFIDENTIAL", opacity: 0.25, position: "center" } },
      { operation: "compress_pdf", params: { mode: "target_size", target_bytes: 512000 } },
      { operation: "strip_metadata", params: {} },
    ],
  },
  {
    id: "scan-ocr-hd",
    labelEn: "Scan -> OCR + HD + Protect",
    labelId: "Scan -> OCR + HD + Kunci",
    steps: [
      { operation: "ocr_extract", params: { language: "eng+ind", output_format: "searchable_pdf", dpi: 200 } },
      { operation: "upscale_pdf", params: { scale_factor: 2.0, upscale_mode: "lanczos_sharp", target_dpi: 300 } },
      { operation: "protect_pdf", params: { user_password: "secret" } },
    ],
  },
  {
    id: "photo-ai-webp",
    labelEn: "Photo -> Remove BG + 2x WebP",
    labelId: "Foto -> Hapus BG + 2x WebP",
    steps: [
      { operation: "remove_background", params: { model: "auto", bg_mode: "transparent", output_format: "png" } },
      { operation: "convert_image", params: { output_format: "webp", mode: "custom", quality: 92, upscale_factor: 2 } },
      { operation: "strip_metadata", params: {} },
    ],
  },
  {
    id: "booklet-nup",
    labelEn: "PDF -> Numbers + 2-Up + Compress",
    labelId: "PDF -> Nomor + 2-Up + Kompres",
    steps: [
      { operation: "page_numbers_pdf", params: { position: "bottom-center", template: "{page} / {total}", font_size: 11 } },
      { operation: "pdf_layout", params: { nup: 2, page_size: "A4" } },
      { operation: "compress_pdf", params: { mode: "strong" } },
    ],
  },
  {
    id: "video-hires-audio",
    labelEn: "Video -> Hi-Res 48kHz MP3",
    labelId: "Video -> Audio MP3 48kHz",
    steps: [
      { operation: "process_media", params: { output_format: "mp3", audio_sample_rate: 48000, audio_enhance: true, audio_bitrate_kbps: 256 } },
    ],
  },
];
