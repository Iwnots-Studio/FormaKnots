import type { NativeOs } from "@/lib/platform/nativeOs";
import type { UpdateErrorCode } from "./githubReleases";

export type UpdateLocale = "id" | "en";

interface Copy {
  title: string;
  lead: string;
  privacyTitle: string;
  privacy: string;
  installed: string;
  installedUnknown: string;
  latest: string;
  checkBtn: string;
  checking: string;
  recheck: string;
  upToDate: (v: string) => string;
  available: (v: string) => string;
  ahead: (installed: string, latest: string) => string;
  unknownInstalled: string;
  publishedOn: (d: string) => string;
  notesTitle: string;
  downloadBtn: (name: string, size: string) => string;
  releasePageBtn: string;
  checksumsBtn: string;
  openFailed: string;
  backupTitle: string;
  backup: string;
  stepsTitle: string;
  steps: Record<Exclude<NativeOs, "ios">, string[]>;
  noInstaller: string;
  webTitle: string;
  web: string;
  iosTitle: string;
  ios: string;
  errors: Record<UpdateErrorCode, string>;
  errorHint: string;
}

export const updateCopy: Record<UpdateLocale, Copy> = {
  id: {
    title: "Pembaruan",
    lead: "Periksa apakah ada versi FormaKnot yang lebih baru di GitHub. Pengecekan hanya berjalan saat Anda menekan tombolnya.",
    privacyTitle: "Kapan aplikasi terhubung ke internet?",
    privacy:
      "Hanya saat Anda menekan \"Cek pembaruan\": satu permintaan baca ke GitHub (api.github.com). Tidak ada data Anda, ID perangkat, atau versi terpasang yang dikirim. GitHub tetap melihat alamat IP Anda seperti pada setiap koneksi internet. Setelah itu aplikasi kembali sepenuhnya offline.",
    installed: "Versi terpasang",
    installedUnknown: "Tidak diketahui",
    latest: "Versi terbaru",
    checkBtn: "Cek pembaruan",
    checking: "Memeriksa…",
    recheck: "Cek lagi",
    upToDate: (v) => `Anda sudah memakai versi terbaru (${v}).`,
    available: (v) => `Versi ${v} tersedia.`,
    ahead: (i, l) => `Versi terpasang (${i}) lebih baru dari rilis publik terakhir (${l}). Ini normal untuk build pengembangan.`,
    unknownInstalled: "Versi terpasang tidak dapat dibaca, jadi tidak bisa dibandingkan. Versi terbaru di GitHub ditampilkan di bawah.",
    publishedOn: (d) => `Dirilis ${d}`,
    notesTitle: "Catatan rilis",
    downloadBtn: (name, size) => (size ? `Unduh ${name} (${size})` : `Unduh ${name}`),
    releasePageBtn: "Buka halaman rilis",
    checksumsBtn: "Buka daftar checksum (SHA256SUMS.txt)",
    openFailed: "Tautan tidak dapat dibuka dari dalam aplikasi. Buka halaman rilis FormaKnot di GitHub lewat browser Anda.",
    backupTitle: "Sebelum memperbarui",
    backup: "Buat cadangan brankas (berkas .fkvault) di menu Brankas. Pembaruan normal tidak menghapus data, tetapi cadangan adalah jaring pengaman Anda.",
    stepsTitle: "Cara memasang",
    steps: {
      android: [
        "Unduh APK, lalu buka berkas yang diunduh.",
        "Ketuk Pasang. Jika diminta, izinkan browser Anda memasang aplikasi dari sumber ini.",
        "Aplikasi ditimpa di tempat dengan tanda tangan yang sama, jadi data Anda tetap ada.",
      ],
      windows: [
        "Tutup FormaKnot sepenuhnya, lalu jalankan pemasang yang diunduh.",
        "Ikuti langkahnya. Jangan memilih menghapus data aplikasi.",
        "Windows SmartScreen dapat memberi peringatan karena pemasang belum ditandatangani kode; bandingkan checksum bila ragu.",
      ],
      macos: ["Buka berkas .dmg.", "Seret FormaKnot ke Applications dan pilih Ganti.", "Build saat ini untuk Mac Apple Silicon (aarch64)."],
      linux: ["AppImage: ganti berkas lama dengan yang baru lalu jadikan dapat dieksekusi.", "Paket .deb: pasang dengan manajer paket Anda."],
    },
    noInstaller: "Rilis ini tidak memiliki berkas pemasang untuk perangkat Anda. Buka halaman rilis untuk melihat berkas yang tersedia.",
    webTitle: "Versi web diperbarui otomatis",
    web: "Anda memakai FormaKnot lewat web. Versi web diperbarui oleh penyedia hosting dan service worker, tidak lewat halaman ini. Pengecekan GitHub hanya untuk aplikasi Windows, macOS, Linux, dan Android.",
    iosTitle: "iOS belum didukung di sini",
    ios: "Belum ada pemasang iOS di rilis GitHub, jadi pengecekan ini tidak berlaku untuk iOS.",
    errors: {
      offline: "Tidak dapat terhubung ke GitHub. Periksa koneksi internet Anda lalu coba lagi. Aplikasi tetap berfungsi penuh secara offline.",
      timeout: "GitHub tidak menjawab tepat waktu. Coba lagi sebentar lagi.",
      rate_limited: "GitHub menolak permintaan karena terlalu sering dari jaringan ini. Tunggu beberapa menit lalu coba lagi.",
      not_found: "Belum ada rilis yang dipublikasikan.",
      http: "GitHub menjawab dengan kesalahan. Coba lagi nanti.",
      bad_response: "Jawaban GitHub tidak dikenali, jadi tidak ditampilkan demi keamanan. Buka halaman rilis secara manual.",
      cancelled: "Pengecekan dibatalkan.",
    },
    errorHint: "Tidak ada data yang diubah.",
  },
  en: {
    title: "Updates",
    lead: "Check GitHub for a newer FormaKnot version. The check only runs when you press the button.",
    privacyTitle: "When does the app go online?",
    privacy:
      "Only when you press \"Check for updates\": one read-only request to GitHub (api.github.com). None of your data, device ID or installed version is sent. GitHub still sees your IP address, as with any internet connection. Afterwards the app is fully offline again.",
    installed: "Installed version",
    installedUnknown: "Unknown",
    latest: "Latest version",
    checkBtn: "Check for updates",
    checking: "Checking…",
    recheck: "Check again",
    upToDate: (v) => `You are on the latest version (${v}).`,
    available: (v) => `Version ${v} is available.`,
    ahead: (i, l) => `Your installed version (${i}) is newer than the last public release (${l}). This is normal for development builds.`,
    unknownInstalled: "The installed version could not be read, so it cannot be compared. The latest GitHub version is shown below.",
    publishedOn: (d) => `Released ${d}`,
    notesTitle: "Release notes",
    downloadBtn: (name, size) => (size ? `Download ${name} (${size})` : `Download ${name}`),
    releasePageBtn: "Open release page",
    checksumsBtn: "Open checksum list (SHA256SUMS.txt)",
    openFailed: "The link could not be opened from inside the app. Open the FormaKnot releases page on GitHub in your browser.",
    backupTitle: "Before you update",
    backup: "Make a vault backup (.fkvault file) from the Vault menu. A normal update does not delete data, but a backup is your safety net.",
    stepsTitle: "How to install",
    steps: {
      android: [
        "Download the APK, then open the downloaded file.",
        "Tap Install. If asked, allow your browser to install apps from this source.",
        "The app is replaced in place with the same signature, so your data stays.",
      ],
      windows: [
        "Close FormaKnot completely, then run the downloaded installer.",
        "Follow the steps. Do not choose to delete app data.",
        "Windows SmartScreen may warn because the installer is not code-signed yet; compare checksums if in doubt.",
      ],
      macos: ["Open the .dmg file.", "Drag FormaKnot to Applications and choose Replace.", "The current build targets Apple Silicon Macs (aarch64)."],
      linux: ["AppImage: replace the old file with the new one and make it executable.", ".deb package: install it with your package manager."],
    },
    noInstaller: "This release has no installer for your device. Open the release page to see the available files.",
    webTitle: "The web version updates itself",
    web: "You are using FormaKnot on the web. The web version is updated by the hosting provider and the service worker, not from this page. The GitHub check is for the Windows, macOS, Linux and Android apps only.",
    iosTitle: "iOS is not supported here",
    ios: "There is no iOS installer in the GitHub releases, so this check does not apply to iOS.",
    errors: {
      offline: "Could not reach GitHub. Check your internet connection and try again. The app keeps working fully offline.",
      timeout: "GitHub did not answer in time. Try again in a moment.",
      rate_limited: "GitHub refused the request because this network asked too often. Wait a few minutes and try again.",
      not_found: "No release has been published yet.",
      http: "GitHub answered with an error. Try again later.",
      bad_response: "GitHub's answer was not recognised, so it is not shown for safety. Open the release page manually.",
      cancelled: "The check was cancelled.",
    },
    errorHint: "No data was changed.",
  },
};
