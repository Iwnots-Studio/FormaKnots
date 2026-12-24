import type { ToolDefinition } from "./registry";

export interface ToolFaqItem {
  questionEn: string;
  questionId: string;
  answerEn: string;
  answerId: string;
}

export interface ToolSeoGuide {
  howToStepsEn: string[];
  howToStepsId: string[];
  parameterNotesEn: string[];
  parameterNotesId: string[];
  faqs: ToolFaqItem[];
}

const SPECIFIC_FAQS: Record<string, ToolFaqItem[]> = {
  "compress-pdf": [
    {
      questionEn: "How does Target File Size mode differ from Basic or Strong compression?",
      questionId: "Apa bedanya mode Target Ukuran File dengan kompresi Basic atau Strong?",
      answerEn:
        "Basic removes duplicate streams losslessly, Strong resamples images at 110 DPI, while Target File Size runs an iterative binary search over DPI and JPEG quality until your PDF fits strictly below your KB or MB threshold.",
      answerId:
        "Mode Basic memangkas stream berlebih tanpa menurunkan gambar, mode Strong meresample gambar ke 110 DPI, sedangkan Target Ukuran File melakukan pencarian biner otomatis atas DPI dan kualitas JPEG hingga PDF berada di bawah batas KB atau MB Anda.",
    },
  ],
  "target-size-pdf": [
    {
      questionEn: "Can I force a PDF under 200 KB, 500 KB, or 1 MB for portal uploads?",
      questionId: "Bisakah memaksa PDF di bawah 200 KB, 500 KB, atau 1 MB untuk syarat unggah portal?",
      answerEn:
        "Yes. Choose a portal preset or switch to Custom Controls to enter any exact KB/MB cap. FormaKnot automatically searches image compression and compact raster fallbacks to meet the cap.",
      answerId:
        "Ya. Pilih preset portal atau buka Pengaturan Custom untuk mengisi batas KB/MB persisnya. FormaKnot otomatis mencari tingkat kompresi gambar hingga fallback raster ringkas agar batas terpenuhi.",
    },
  ],
  "merge-pdf": [
    {
      questionEn: "Are my PDFs uploaded to a server when merging?",
      questionId: "Apakah file PDF saya diunggah ke server saat digabungkan?",
      answerEn:
        "No. Merge PDF executes 100% locally inside your browser using pdf-lib. Your documents never leave your device.",
      answerId:
        "Tidak. Gabung PDF berjalan 100% secara lokal di dalam browser memakai pdf-lib. Dokumen Anda tidak pernah meninggalkan perangkat.",
    },
  ],
  "archive-optimizer": [
    {
      questionEn: "Does Archive Optimizer decompress and re-pack nested media automatically?",
      questionId: "Apakah Archive Optimizer otomatis mengompres gambar dan PDF di dalam arsip?",
      answerEn:
        "Yes. FormaKnot unpacks ZIP/TAR containers safely (with path-traversal guards), optimizes inner JPEG/PNG/WebP images and PDFs, and repacks everything cleanly into a smaller ZIP.",
      answerId:
        "Ya. FormaKnot membongkar ZIP/TAR dengan aman (anti path-traversal), mengompres ulang gambar serta PDF di dalamnya, lalu mengemasnya kembali menjadi ZIP yang lebih ringan.",
    },
  ],
  "favicon-generator": [
    {
      questionEn: "What files are included inside the generated favicon & PWA pack?",
      questionId: "Apa saja isi paket favicon & ikon PWA yang dihasilkan?",
      answerEn:
        "You receive a multi-size favicon.ico (16/32/48px), PNG icons (16, 32, 180 Apple Touch, 192 & 512 PWA), a ready-to-use site.webmanifest, and copy-paste HTML link tags.",
      answerId:
        "Anda memperoleh favicon.ico multi-ukuran (16/32/48px), ikon PNG (16, 32, 180 Apple Touch, 192 & 512 PWA), site.webmanifest siap pakai, dan snippet tag HTML.",
    },
  ],
  "ebook-converter": [
    {
      questionEn: "Does eBook EPUB Converter work both ways (EPUB to PDF/DOCX and PDF/MD to EPUB)?",
      questionId: "Apakah konverter EPUB mendukung konversi dua arah (EPUB ke PDF dan dokumen ke EPUB)?",
      answerEn:
        "Yes. Upload an EPUB to extract clean PDF, Markdown, HTML, TXT, or DOCX, or upload Markdown/HTML/PDF/DOCX to bundle a structured EPUB book.",
      answerId:
        "Ya. Unggah EPUB untuk diubah menjadi PDF, Markdown, HTML, TXT, atau DOCX, maupun unggah Markdown/HTML/PDF/DOCX untuk disusun menjadi buku EPUB.",
    },
  ],
  "universal-upscaler": [
    {
      questionEn: "Which formats does Universal Upscaler support?",
      questionId: "Format apa saja yang didukung oleh Universal Upscaler?",
      answerEn:
        "All major formats: Images (OpenCV Lanczos/Denoise or Canvas 1.5x–4x), Videos (FFmpeg Lanczos + unsharp up to 2K/4K), Audio (48/96kHz hi-res resampling + clarity/loudness boost), PDF scans (PyMuPDF + CLAHE up to 600 DPI), and nested images/PDFs inside ZIP/TAR archives.",
      answerId:
        "Semua format utama: Gambar (OpenCV Lanczos/Denoise atau Canvas 1.5x–4x), Video (FFmpeg Lanczos + unsharp hingga 2K/4K), Audio (upsampling 48/96kHz + clarity/loudness), Scan PDF (PyMuPDF + CLAHE hingga 600 DPI), serta gambar/PDF di dalam arsip ZIP/TAR.",
    },
  ],
  "remove-background": [
    {
      questionEn: "Which segmentation models are included for background removal?",
      questionId: "Model apa saja yang tersedia untuk menghapus background gambar?",
      answerEn:
        "In Hybrid/Worker mode, FormaKnot runs local rembg ONNX neural models (u2netp fast, u2net portraits/products, isnet-anime for illustrations, isnet-general-use) plus offline OpenCV GrabCut fallback. You can export transparent PNG/WebP or replace backgrounds with solid colors or portrait blur.",
      answerId:
        "Di Mode Hybrid/Worker, FormaKnot menjalankan model saraf rembg ONNX lokal (u2netp cepat, u2net foto/produk, isnet-anime untuk ilustrasi, isnet-general-use) serta fallback OpenCV GrabCut offline, dengan ekspor PNG/WebP transparan, warna solid, atau blur bokeh.",
    },
  ],
  "reposition-pdf": [
    {
      questionEn: "How can I shift off-center PDF content or add binding margins?",
      questionId: "Bagaimana cara menggeser posisi isi PDF yang miring/terpotong atau menambah margin jilid?",
      answerEn:
        "Drag the page preview interactively on the Reposition canvas (or enter exact X/Y point offsets, scale 25–200%, 90° rotation, and Paper size). Enable Mirror Even Pages for double-sided booklet binding gutters.",
      answerId:
        "Seret langsung pratinjau halaman di kanvas Reposisi (atau masukkan nilai geser X/Y pt, skala 25–200%, rotasi, serta ukuran kertas). Aktifkan Mirror Halaman Genap untuk jarak margin jilid cetak bolak-balik.",
    },
  ],
};

export function getSeoGuideForTool(tool: ToolDefinition): ToolSeoGuide {
  const privacyEn =
    tool.executionMode === "browser"
      ? "Runs 100% locally inside your browser using WebAssembly/Canvas with zero server uploads."
      : tool.executionMode === "hybrid"
        ? "Supports local browser processing for privacy-sensitive files and optional FastAPI worker execution for heavy batches."
        : "Runs in an isolated ephemeral worker workspace that automatically purges temporary files upon completion.";

  const privacyId =
    tool.executionMode === "browser"
      ? "Berjalan 100% lokal di browser memakai WebAssembly/Canvas tanpa mengunggah file ke server."
      : tool.executionMode === "hybrid"
        ? "Mendukung pemrosesan lokal di browser untuk file sensitif serta worker FastAPI opsional untuk batch berat."
        : "Diproses di ruang kerja sementara terisolasi yang otomatis menghapus file segera setelah selesai.";

  const customFaq: ToolFaqItem = {
    questionEn: `Can I customize advanced parameters in ${tool.title.en}?`,
    questionId: `Bisakah mengatur parameter lanjutan secara mandiri di ${tool.title.id}?`,
    answerEn:
      "Yes. Open the Custom Controls tab to adjust exact numeric parameters (such as DPI, quality percentage, target KB/MB, bitrate, resolution, or page ranges) and save your configuration as a reusable Custom Preset.",
    answerId:
      "Ya. Buka tab Pengaturan Custom untuk menyetel parameter teknis secara manual (seperti DPI, persentase kualitas, target KB/MB, bitrate, resolusi, atau rentang halaman) lalu simpan sebagai Preset Custom untuk dipakai ulang.",
  };

  const privacyFaq: ToolFaqItem = {
    questionEn: `Is ${tool.title.en} free without daily task caps?`,
    questionId: `Apakah ${tool.title.id} gratis tanpa batasan jumlah tugas harian?`,
    answerEn: `Yes. FormaKnot has zero daily paywalls or batch locks. ${privacyEn}`,
    answerId: `Ya. FormaKnot bebas batasan paywall harian maupun kunci batch. ${privacyId}`,
  };

  // Generators (calendars, paper, QR…) take no upload: describe settings → make → save instead.
  if (!tool.acceptedExtensions.length) {
    return {
      howToStepsEn: [
        "Choose what to make and fill in the settings on the right. No file upload is needed.",
        "Switch to Advanced for paper size, colours and fine spacing.",
        "Press Make the file, check the preview, then download the print-ready PDF.",
      ],
      howToStepsId: [
        "Pilih yang ingin dibuat lalu isi pengaturan di kanan. Tidak perlu mengunggah file.",
        "Buka tab Lanjutan untuk ukuran kertas, warna dan jarak yang lebih detail.",
        "Tekan Buat file, cek pratinjau, lalu unduh PDF siap cetak.",
      ],
      parameterNotesEn: ["Input: settings only, nothing is uploaded.", `Execution engine: ${privacyEn}`, "Output: vector PDF that stays sharp at any print size."],
      parameterNotesId: ["Masukan: hanya pengaturan, tidak ada yang diunggah.", `Mesin eksekusi: ${privacyId}`, "Hasil: PDF vektor yang tetap tajam di ukuran cetak berapa pun."],
      faqs: [
        ...(SPECIFIC_FAQS[tool.slug] ?? []),
        {
          questionEn: `Will ${tool.title.en} print at the right size?`,
          questionId: `Apakah hasil ${tool.title.id} tercetak di ukuran yang benar?`,
          answerEn: "Yes, if you print at 100% (\"Actual size\") rather than \"Fit to page\". Sizes are set in millimetres or inches and drawn as vectors.",
          answerId: "Ya, asalkan dicetak 100% (\"Ukuran sebenarnya\"), bukan \"Sesuaikan halaman\". Ukuran diatur dalam milimeter atau inci dan digambar sebagai vektor.",
        },
        privacyFaq,
      ],
    };
  }

  return {
    howToStepsEn: [
      `Drop one or more ${tool.acceptedExtensions.join(", ")} files into the dropzone above.`,
      "Select a Quick Preset or switch to Custom Controls to tune exact parameters and save a personal preset.",
      "Click Run Processing, inspect the Before & After byte savings or visual diff, and download individually or as a ZIP bundle.",
    ],
    howToStepsId: [
      `Seret satu atau beberapa file (${tool.acceptedExtensions.join(", ")}) ke area dropzone di atas.`,
      "Pilih Preset Cepat atau buka Pengaturan Custom untuk mengatur angka parameter sendiri dan simpan sebagai preset.",
      "Klik Mulai Proses, tinjau penghematan ukuran atau pratinjau Sebelum & Sesudah, lalu unduh per file atau sebagai ZIP.",
    ],
    parameterNotesEn: [
      `Accepted extensions: ${tool.acceptedExtensions.join(", ")}`,
      `Execution engine: ${privacyEn}`,
      tool.supportsTargetSize
        ? "Target File Size supported: enter any custom KB/MB ceiling."
        : "Batch queue & ZIP packaging supported without daily paywalls.",
    ],
    parameterNotesId: [
      `Format didukung: ${tool.acceptedExtensions.join(", ")}`,
      `Mesin eksekusi: ${privacyId}`,
      tool.supportsTargetSize
        ? "Target Ukuran File didukung: masukkan batas KB/MB custom sesuai kebutuhan."
        : "Mendukung antrean batch massal dan pengunduhan ZIP tanpa batas harian.",
    ],
    faqs: [...(SPECIFIC_FAQS[tool.slug] ?? []), customFaq, privacyFaq],
  };
}
