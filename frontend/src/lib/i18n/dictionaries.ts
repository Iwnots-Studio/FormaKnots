export type Locale = "en" | "id";

export interface UiDictionary {
  brandTagline: string;
  navTools: string;
  navStudio: string;
  navPipeline: string;
  navHistory: string;
  navVault: string;
  navSync: string;
  navCompare: string;
  navPrivacy: string;
  navUpdates: string;
  privacyStrictOn: string;
  privacyStrictOff: string;
  heroTitle: string;
  heroSubtitle: string;
  dropzoneTitle: string;
  dropzoneHint: string;
  browseFiles: string;
  smartDetectedHeading: string;
  smartDetectedSub: string;
  sendToPipeline: string;
  clearFiles: string;
  searchPlaceholder: string;
  allCategories: string;
  badgeBrowser: string;
  badgeServer: string;
  badgeHybrid: string;
  tabPresets: string;
  tabCustom: string;
  saveCustomPreset: string;
  presetNamePlaceholder: string;
  savedPresetsLabel: string;
  processButton: string;
  processingLabel: string;
  downloadAllZip: string;
  beforeAfterTitle: string;
  originalLabel: string;
  outputLabel: string;
  savedLabel: string;
  targetReachedYes: string;
  targetReachedNo: string;
  engineLabel: string;
  purgeServerTemp: string;
  footerTrust: string;
}

export const DICTIONARIES: Record<Locale, UiDictionary> = {
  en: {
    brandTagline: "Universal Converter, Compressor & PDF Studio",
    navTools: "All Tools",
    navStudio: "PDF Studio",
    navPipeline: "Pipeline Builder",
    navHistory: "History",
    navVault: "Vault",
    navSync: "Sync",
    navCompare: "vs Smallpdf",
    navPrivacy: "Privacy",
    navUpdates: "Updates",
    privacyStrictOn: "Browser-Only ON",
    privacyStrictOff: "Hybrid Mode",
    heroTitle: "Convert, Compress & Automate Any File — Without Paywalls.",
    heroSubtitle:
      "Drop PDFs, Office docs, images, video, or audio. Sensitive tasks run 100% in your browser; heavy jobs auto-clean on our worker.",
    dropzoneTitle: "Drop any file(s) here to auto-detect actions",
    dropzoneHint: "PDF, DOCX, XLSX, PPTX, EPUB, ZIP, TAR, JPG, PNG, WebP, AVIF, MP4, MP3, CSV, JSON, MD",
    browseFiles: "Choose Files",
    smartDetectedHeading: "Smart Action Recommendations",
    smartDetectedSub: "Detected file properties and best matching tools or multi-step pipelines:",
    sendToPipeline: "Build Custom Pipeline",
    clearFiles: "Clear",
    searchPlaceholder: "Search tools (e.g. compress, target size, webp, mp4, ocr)...",
    allCategories: "All Categories",
    badgeBrowser: "100% Local Browser",
    badgeServer: "Worker (Auto-Deleted)",
    badgeHybrid: "Hybrid (Browser / Worker)",
    tabPresets: "Quick Presets",
    tabCustom: "Custom Controls",
    saveCustomPreset: "Save Preset",
    presetNamePlaceholder: "Preset name (e.g. < 500KB)",
    savedPresetsLabel: "Saved Custom Presets",
    processButton: "Run Processing",
    processingLabel: "Processing...",
    downloadAllZip: "Download All (.zip)",
    beforeAfterTitle: "Before & After Inspector",
    originalLabel: "Original",
    outputLabel: "Output",
    savedLabel: "Saved",
    targetReachedYes: "Target Size Achieved",
    targetReachedNo: "Closest Achievable Size",
    engineLabel: "Engine",
    purgeServerTemp: "Purge Temp Worker Files",
    footerTrust: "Zero daily task limits • Transparent local/server execution • No account required",
  },
  id: {
    brandTagline: "Konverter, Kompresor & PDF Studio Universal",
    navTools: "Semua Tool",
    navStudio: "PDF Studio",
    navPipeline: "Pipeline Builder",
    navHistory: "Riwayat",
    navVault: "Brankas",
    navSync: "Sinkron",
    navCompare: "vs Smallpdf",
    navPrivacy: "Privasi",
    navUpdates: "Pembaruan",
    privacyStrictOn: "Khusus Browser AKTIF",
    privacyStrictOff: "Mode Hybrid",
    heroTitle: "Konversi, Kompres & Otomasi Semua File — Tanpa Paywall.",
    heroSubtitle:
      "Taruh file PDF, Office, gambar, video, atau audio. Tugas sensitif diproses 100% di browser; tugas berat dihapus otomatis di worker.",
    dropzoneTitle: "Seret & lepas file apa saja untuk deteksi aksi otomatis",
    dropzoneHint: "PDF, DOCX, XLSX, PPTX, EPUB, ZIP, TAR, JPG, PNG, WebP, AVIF, MP4, MP3, CSV, JSON, MD",
    browseFiles: "Pilih File",
    smartDetectedHeading: "Rekomendasi Aksi Cerdas",
    smartDetectedSub: "Properti file terdeteksi beserta tool & pipeline paling sesuai:",
    sendToPipeline: "Rangkai Pipeline Custom",
    clearFiles: "Bersihkan",
    searchPlaceholder: "Cari tool (mis. kompres, target ukuran, webp, mp4, ocr)...",
    allCategories: "Semua Kategori",
    badgeBrowser: "100% Lokal Browser",
    badgeServer: "Worker (Auto-Hapus)",
    badgeHybrid: "Hybrid (Browser / Worker)",
    tabPresets: "Preset Cepat",
    tabCustom: "Pengaturan Custom",
    saveCustomPreset: "Simpan Preset",
    presetNamePlaceholder: "Nama preset (mis. < 500KB)",
    savedPresetsLabel: "Preset Custom Tersimpan",
    processButton: "Mulai Proses",
    processingLabel: "Sedang Memproses...",
    downloadAllZip: "Unduh Semua (.zip)",
    beforeAfterTitle: "Inspektor Sebelum & Sesudah",
    originalLabel: "Asli",
    outputLabel: "Hasil",
    savedLabel: "Hemat",
    targetReachedYes: "Target Ukuran Tercapai",
    targetReachedNo: "Ukuran Terkecil yang Dapat Dicapai",
    engineLabel: "Engine",
    purgeServerTemp: "Hapus Temp Worker Sekarang",
    footerTrust: "Tanpa batas harian • Eksekusi lokal/server transparan • Tanpa wajib login",
  },
};
