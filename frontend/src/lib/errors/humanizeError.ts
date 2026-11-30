import { getPlatformKind } from "@/lib/platform/runtime";

export type ErrorContext =
  | "worker"
  | "media"
  | "pdf"
  | "image"
  | "studio"
  | "pipeline"
  | "privacy";

interface StructuredErrorLike {
  message?: string;
  code?: string;
  status?: number;
}

/**
 * Translate raw technical / HTTP / Python / WASM exceptions into clear,
 * everyday Indonesian or English guidance for non-technical users.
 */
export function formatUserFriendlyError(
  err: unknown,
  locale: "en" | "id",
  context: ErrorContext = "worker"
): string {
  const errObj =
    err && typeof err === "object" ? (err as StructuredErrorLike) : undefined;
  const rawMessage =
    typeof err === "string"
      ? err
      : errObj?.message || (err instanceof Error ? err.message : "");
  const code = (errObj?.code || "").toLowerCase();
  const status = errObj?.status;
  const lower = rawMessage.toLowerCase();

  // 1. Desktop local worker still starting up
  if (code === "desktop_worker_warming_up" || lower.includes("desktop_worker_warming_up")) {
    return locale === "id"
      ? "Mesin pemroses di perangkat sedang bersiap saat aplikasi baru dibuka. Tunggu beberapa detik lalu klik Mulai Proses lagi."
      : "The built-in processing engine is still starting up. Wait a few seconds and click Start Process again.";
  }

  // 2. Protected / password-locked PDFs (either wrong password or locked file)
  if (lower.includes("incorrect pdf password") || lower.includes("wrong password")) {
    return locale === "id"
      ? "Kata sandi PDF yang Anda masukkan tidak cocok. Periksa kembali huruf besar/kecilnya lalu coba lagi."
      : "The PDF password you entered does not match. Check capitalization and try again.";
  }

  if (
    code === "pdf_password_required" ||
    lower.includes("document closed or encrypted") ||
    lower.includes("password-protected") ||
    lower.includes("password required") ||
    lower.includes("is encrypted") ||
    lower.includes("needs_pass") ||
    lower.includes("no password given")
  ) {
    return locale === "id"
      ? 'File PDF ini masih terkunci kata sandi sehingga belum bisa diproses. Buka kuncinya terlebih dahulu memakai alat "Buka Kunci PDF", lalu coba lagi.'
      : 'This PDF is protected by a password and cannot be processed yet. Please unlock it first using the "Unlock PDF" tool, then try again.';
  }

  // 3. Target file size cannot be reached cleanly
  if (
    code === "target_size_unreachable" ||
    lower.includes("could not reach target") ||
    lower.includes("target_bytes is required") ||
    lower.includes("target_size")
  ) {
    return locale === "id"
      ? "Batas ukuran yang Anda pilih terlalu kecil untuk isi file ini agar hasilnya tetap terbaca jelas. Coba naikkan sedikit target KB/MB-nya."
      : "The chosen file size limit is too small to keep this file readable. Try increasing the target KB/MB slightly.";
  }

  // 3b. Browser WASM FFmpeg issue (check before generic network fallback so download errors stay specific)
  if (lower.includes("ffmpeg wasm") || lower.includes("/vendor/ffmpeg/")) {
    return locale === "id"
      ? "Mesin pengolah video/audio di perangkat gagal dimuat (butuh koneksi internet saat pertama kali mengunduh komponen FFmpeg). Periksa jaringan lalu coba lagi."
      : "The on-device video/audio engine could not load (the first run needs an internet connection to fetch FFmpeg assets). Check your connection and try again.";
  }

  // 4. Connection / worker offline / network failure
  if (
    code === "network_unreachable" ||
    lower.includes("network request to local worker failed") ||
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    /\bload failed\b/i.test(rawMessage) ||
    lower.includes("lost sse connection") ||
    lower.includes("econnrefused")
  ) {
    if (getPlatformKind() === "tauri") {
      return locale === "id"
        ? "Mesin pemroses lokal di aplikasi belum merespons. Tunggu beberapa detik lalu klik Mulai Proses lagi, atau tutup lalu buka kembali aplikasi FormaKnot."
        : "The built-in processing engine did not respond in time. Wait a few seconds and try again, or reopen FormaKnot.";
    }
    return locale === "id"
      ? 'Tidak dapat terhubung ke layanan pemroses saat ini. Coba ulangi sebentar lagi, aktifkan "Mode Khusus Browser" di menu atas agar diproses langsung di perangkat, atau periksa koneksi Worker pada halaman Privasi.'
      : 'Could not reach the processing service right now. Try again shortly, turn on "Browser-Only Mode" in the top bar to process locally on your device, or check your Worker settings on the Privacy page.';
  }

  // 5. Security session / IPC token expired or mismatched
  if (code === "unauthorized_ipc" || status === 401 || lower.includes("ipc token")) {
    return locale === "id"
      ? "Sesi keamanan aplikasi perlu disegarkan. Tutup lalu buka kembali aplikasi, atau periksa kode akses di halaman Privasi."
      : "Your app security session needs a refresh. Reopen the app or check your access token on the Privacy page.";
  }

  // 6. Browser-Only Mode block
  if (lower.includes("browser-only mode") || lower.includes("mode khusus browser")) {
    return locale === "id"
      ? "Alat ini belum bisa berjalan saat Mode Khusus Browser aktif. Matikan sebentar sakelar Mode Khusus Browser di bagian atas untuk memakainya."
      : "This tool is paused while Browser-Only Mode is active. Turn off Browser-Only Mode in the top bar to run it.";
  }

  // 7. File too large
  if (status === 413 || lower.includes("too large") || lower.includes("maximum upload")) {
    return locale === "id"
      ? "Ukuran file terlalu besar untuk diproses sekaligus. Coba gunakan file yang lebih kecil atau proses satu per satu."
      : "This file is too large to process in one go. Try a smaller file or process files one at a time.";
  }

  // 8. Missing optional helper binary / service capability (LibreOffice / FFmpeg / OCR)
  if (
    code === "capability_unavailable" ||
    status === 501 ||
    lower.includes("libreoffice") ||
    lower.includes("ffmpeg binary is required") ||
    lower.includes("ffprobe") ||
    lower.includes("tesseract") ||
    lower.includes("requires the")
  ) {
    return locale === "id"
      ? "Fitur ini memerlukan program pendukung tambahan yang belum tersedia di layanan pemroses saat ini. Gunakan aplikasi Desktop atau hubungkan Worker Docker di halaman Privasi."
      : "This feature needs an extra helper program that isn't active on the connected processor. Use the Desktop app or connect a Docker Worker on the Privacy page.";
  }

  // 9. Archive format / Worker-only feature fallback messages
  if (lower.includes("archive optimizer supports")) {
    return locale === "id"
      ? "Pengoptimalan arsip langsung di perangkat mendukung file .zip. Untuk format .tar/.tgz/.gz, hubungkan Worker PC/Docker lewat menu Privasi."
      : "On-device archive optimization supports .zip files. For .tar/.tgz/.gz archives, connect a PC/Docker Worker on the Privacy page.";
  }

  // 10. Multi-file selection checks
  if (
    lower.includes("at least 2 pdf") ||
    lower.includes("at least two pdf") ||
    lower.includes("both pdf a and pdf b") ||
    lower.includes("satu file") ||
    lower.includes("at least one file")
  ) {
    return locale === "id"
      ? "Silakan masukkan minimal 2 file terlebih dahulu sebelum menjalankan alat ini."
      : "Please add at least 2 files before running this tool.";
  }

  // 11. Page range / page number mistakes
  if (
    lower.includes("page range") ||
    lower.includes("page number") ||
    lower.includes("out of bounds") ||
    lower.includes("no valid pages") ||
    lower.includes("page_order") ||
    lower.includes("redaction page")
  ) {
    return locale === "id"
      ? "Nomor halaman yang dimasukkan melebihi jumlah halaman file ini atau format penulisannya keliru. Contoh format yang benar: 1-3, 5."
      : "One or more page numbers exceed this document's length or have an invalid format. Example format: 1-3, 5.";
  }

  // 12. Corrupted / unsupported / empty files
  if (lower.includes("empty")) {
    return locale === "id"
      ? "File yang dipilih kosong (0 byte) sehingga tidak dapat diproses."
      : "The selected file is empty (0 bytes) and cannot be processed.";
  }

  if (
    lower.includes("unable to open pdf") ||
    lower.includes("unable to read image") ||
    lower.includes("invalid image file") ||
    lower.includes("cannot identify image") ||
    lower.includes("damaged") ||
    lower.includes("corrupt") ||
    lower.includes("no pdf header") ||
    lower.includes("unsupported")
  ) {
    return locale === "id"
      ? "File ini belum bisa dibaca karena rusak atau formatnya tidak sesuai. Pastikan file dapat dibuka normal di perangkat Anda lalu unggah ulang."
      : "This file could not be read because it looks damaged or uses an unsupported format. Check that it opens normally on your device and try again.";
  }

  if (lower.includes("json must be") || lower.includes("csv and json")) {
    return locale === "id"
      ? "Isi data di file ini belum sesuai format. Pastikan file CSV atau JSON tersusun rapi lalu coba lagi."
      : "This data file's structure looks invalid. Please make sure it is a valid CSV or JSON file and try again.";
  }

  if (lower.includes("redaction") && (lower.includes("box") || lower.includes("required"))) {
    return locale === "id"
      ? "Tandai terlebih dahulu bagian halaman yang ingin disensor sebelum mengekspor PDF."
      : "Please highlight at least one area on the page to redact before exporting.";
  }

  // If caller already passed a friendly Indonesian/English message with no ugly stack/HTTP code, preserve it cleanly
  const looksTechnical =
    !rawMessage ||
    /^(worker error|internal|http \d+|failed to|unable to|invalid .* options|processing failed|ffmpeg .* failed|studio export failed|pipeline execution failed|form inspection failed|purge failed)/i.test(
      rawMessage.trim()
    ) ||
    /\(\d{3}\)/.test(rawMessage) ||
    /traceback|exception|error:|stderr|canvas|arraybuffer|valueerror|pymupdf|pikepdf/i.test(lower);

  if (!looksTechnical && rawMessage.trim().length > 0 && rawMessage.trim().length < 220) {
    return rawMessage.trim();
  }

  // 13. Context-aware plain fallback
  switch (context) {
    case "privacy":
      return locale === "id"
        ? "Gagal membersihkan penyimpanan sementara. Coba lagi sebentar lagi atau muat ulang halaman."
        : "Could not clear temporary files right now. Please try again in a moment or reload the page.";
    case "studio":
      return locale === "id"
        ? "Gagal menyimpan perubahan PDF Studio. Pastikan file PDF tidak rusak atau terkunci kata sandi, lalu coba lagi."
        : "Could not save your PDF Studio changes. Make sure the PDF isn't damaged or password-locked and try again.";
    case "image":
      return locale === "id"
        ? "Gagal memproses pengeditan gambar. Pastikan gambar tidak rusak lalu coba lagi."
        : "Could not finish editing this image. Please check that the image opens normally and try again.";
    case "pipeline":
      return locale === "id"
        ? "Salah satu langkah di alur kerja berhenti karena file tidak sesuai atau terkunci. Periksa jenis file input serta urutan langkah, lalu coba jalankan lagi."
        : "A workflow step could not continue because an input file didn't match or was locked. Check the file format and step settings, then try again.";
    case "media":
      return locale === "id"
        ? "Maaf, proses audio/video terhenti sebelum selesai. Coba periksa ukuran file atau pilih preset kualitas lain."
        : "Sorry, the audio/video process could not finish. Try checking the file or picking a different quality preset.";
    default:
      return locale === "id"
        ? "Maaf, file belum berhasil diproses. Pastikan file tidak rusak atau terkunci kata sandi, lalu coba lagi."
        : "Sorry, this file could not be processed. Make sure it isn't damaged or locked with a password, then try again.";
  }
}
