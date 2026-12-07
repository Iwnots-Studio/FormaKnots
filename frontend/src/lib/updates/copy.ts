import type { NativeOs } from "@/lib/platform/nativeOs";
import type { InstallErrorCode } from "@/lib/platform/appInstaller";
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
  auto: {
    title: string;
    label: string;
    help: string;
  };
  install: {
    dialogTitle: (v: string) => string;
    dialogBody: (installed: string, latest: string) => string;
    warnDesktop: string;
    warnAndroid: string;
    now: string;
    later: string;
    retry: string;
    close: string;
    openRelease: string;
    phases: { preparing: string; downloading: string; verifying: string; installing: string };
    progress: (percent: number) => string;
    restarting: string;
    installerOpened: string;
    installAgain: string;
    needsPermission: string;
    permissionDone: string;
    errors: Record<InstallErrorCode, string>;
  };
}

export const updateCopy: Record<UpdateLocale, Copy> = {
  id: {
    title: "Pembaruan",
    lead: "Periksa versi FormaKnot yang lebih baru di GitHub. Saat ada pembaruan, aplikasi meminta persetujuan Anda lalu mengunduh dan memasangnya.",
    privacyTitle: "Kapan aplikasi terhubung ke internet?",
    privacy:
      "Aplikasi desktop dan Android memeriksa satu kali saat dibuka (paling sering sekali per 24 jam) dan saat Anda menekan \"Cek pembaruan\". Tiap pemeriksaan hanyalah satu permintaan baca ke GitHub (api.github.com); tidak ada data Anda, ID perangkat, atau versi terpasang yang dikirim. Berkas pembaruan baru diunduh dari github.com setelah Anda menyetujui. GitHub tetap melihat alamat IP Anda seperti pada setiap koneksi internet. Versi web tidak pernah memeriksa. Pengecekan otomatis dapat dimatikan di bawah.",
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
    stepsTitle: "Pasang manual (alternatif)",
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
    auto: {
      title: "Pengecekan otomatis",
      label: "Periksa pembaruan saat aplikasi dibuka",
      help: "Satu permintaan baca ke GitHub per peluncuran, paling sering sekali per 24 jam. Matikan jika Anda ingin aplikasi hanya online saat Anda menekan \"Cek pembaruan\".",
    },
    install: {
      dialogTitle: (v) => `Versi ${v} tersedia`,
      dialogBody: (i, l) => `Anda memakai versi ${i}. Perbarui ke ${l} sekarang? Aplikasi akan mengunduh, memverifikasi, dan memasangnya.`,
      warnDesktop: "Aplikasi akan ditutup dan dibuka kembali. Simpan pekerjaan Anda lebih dulu; data brankas dan pengaturan tidak dihapus.",
      warnAndroid: "Android akan menampilkan layar pemasangan. Data Anda tetap ada karena aplikasi ditimpa di tempat dengan tanda tangan yang sama.",
      now: "Perbarui sekarang",
      later: "Nanti",
      retry: "Coba lagi",
      close: "Tutup",
      openRelease: "Buka halaman rilis",
      phases: {
        preparing: "Menyiapkan…",
        downloading: "Mengunduh pembaruan…",
        verifying: "Memverifikasi berkas…",
        installing: "Memasang…",
      },
      progress: (p) => `${p}%`,
      restarting: "Pembaruan terpasang. Aplikasi sedang dibuka ulang…",
      installerOpened: "Ikuti layar pemasangan Android. Jika Anda membatalkannya, tekan tombol di bawah untuk membukanya lagi.",
      installAgain: "Buka pemasang lagi",
      needsPermission: "Android meminta izin \"Pasang aplikasi tidak dikenal\" untuk FormaKnot. Izinkan di layar yang terbuka, kembali ke sini, lalu tekan tombol di bawah.",
      permissionDone: "Saya sudah mengizinkan, lanjutkan",
      errors: {
        busy: "Pembaruan sedang berjalan.",
        not_configured: "Pembaruan otomatis belum diaktifkan pada build ini. Unduh pemasang dari halaman rilis.",
        unsupported_install: "Cara pemasangan ini (misalnya paket .deb) tidak bisa diperbarui dari dalam aplikasi. Unduh versi baru dari halaman rilis.",
        unsupported: "Pembaruan dari dalam aplikasi tidak tersedia di perangkat ini. Unduh pemasang dari halaman rilis.",
        no_update: "Berkas pembaruan untuk perangkat ini belum tersedia di rilis. Coba lagi nanti atau gunakan halaman rilis.",
        version_mismatch: "Versi yang tersedia berubah saat dicek ulang, jadi tidak dipasang. Coba cek lagi.",
        network: "Unduhan gagal karena koneksi. Periksa internet Anda lalu coba lagi.",
        signature: "Tanda tangan pembaruan tidak valid, jadi pembaruan ditolak. Tidak ada yang diubah. Unduh pemasang dari halaman rilis dan bandingkan checksum.",
        checksum: "Checksum berkas tidak cocok, jadi pembaruan ditolak. Tidak ada yang dipasang. Coba lagi atau unduh dari halaman rilis.",
        checksum_missing: "Daftar checksum rilis tidak ditemukan, jadi pembaruan tidak dipasang. Gunakan halaman rilis.",
        too_large: "Berkas pembaruan lebih besar dari batas aman, jadi dihentikan.",
        invalid_apk: "Berkas yang diunduh bukan APK yang valid, jadi tidak dipasang.",
        wrong_package: "Berkas yang diunduh bukan untuk aplikasi FormaKnot ini, jadi tidak dipasang.",
        not_newer: "Berkas yang diunduh tidak lebih baru dari versi terpasang, jadi tidak dipasang.",
        rejected: "Alamat unduhan ditolak karena bukan rilis resmi FormaKnot. Gunakan halaman rilis.",
        failed: "Pembaruan gagal dipasang. Aplikasi lama tetap utuh. Coba lagi atau gunakan halaman rilis.",
      },
    },
  },
  en: {
    title: "Updates",
    lead: "Check GitHub for a newer FormaKnot version. When one exists, the app asks for your approval, then downloads and installs it.",
    privacyTitle: "When does the app go online?",
    privacy:
      "The desktop and Android apps check once when they open (at most once per 24 hours) and when you press \"Check for updates\". Each check is one read-only request to GitHub (api.github.com); none of your data, device ID or installed version is sent. The update file is only downloaded from github.com after you approve. GitHub still sees your IP address, as with any internet connection. The web version never checks. You can turn the automatic check off below.",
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
    stepsTitle: "Manual install (alternative)",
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
    auto: {
      title: "Automatic check",
      label: "Check for updates when the app opens",
      help: "One read-only request to GitHub per launch, at most once per 24 hours. Turn it off if you want the app online only when you press \"Check for updates\".",
    },
    install: {
      dialogTitle: (v) => `Version ${v} is available`,
      dialogBody: (i, l) => `You are on version ${i}. Update to ${l} now? The app will download, verify and install it.`,
      warnDesktop: "The app will close and reopen. Save your work first; vault data and settings are not deleted.",
      warnAndroid: "Android will show its install screen. Your data stays because the app is replaced in place with the same signature.",
      now: "Update now",
      later: "Later",
      retry: "Try again",
      close: "Close",
      openRelease: "Open release page",
      phases: {
        preparing: "Preparing…",
        downloading: "Downloading update…",
        verifying: "Verifying file…",
        installing: "Installing…",
      },
      progress: (p) => `${p}%`,
      restarting: "Update installed. The app is reopening…",
      installerOpened: "Follow Android's install screen. If you cancelled it, press the button below to open it again.",
      installAgain: "Open installer again",
      needsPermission: "Android needs the \"Install unknown apps\" permission for FormaKnot. Allow it on the screen that opened, come back here, then press the button below.",
      permissionDone: "I allowed it, continue",
      errors: {
        busy: "An update is already in progress.",
        not_configured: "Automatic updates are not enabled in this build. Download the installer from the release page.",
        unsupported_install: "This kind of installation (for example a .deb package) cannot be updated from inside the app. Download the new version from the release page.",
        unsupported: "In-app updates are not available on this device. Download the installer from the release page.",
        no_update: "The update file for this device is not in the release yet. Try again later or use the release page.",
        version_mismatch: "The available version changed when it was re-checked, so nothing was installed. Check again.",
        network: "The download failed because of the connection. Check your internet and try again.",
        signature: "The update's signature is invalid, so it was rejected. Nothing was changed. Download the installer from the release page and compare checksums.",
        checksum: "The file's checksum does not match, so it was rejected. Nothing was installed. Try again or download from the release page.",
        checksum_missing: "The release checksum list was not found, so the update was not installed. Use the release page.",
        too_large: "The update file is larger than the safe limit, so it was stopped.",
        invalid_apk: "The downloaded file is not a valid APK, so it was not installed.",
        wrong_package: "The downloaded file is not for this FormaKnot app, so it was not installed.",
        not_newer: "The downloaded file is not newer than the installed version, so it was not installed.",
        rejected: "The download address was refused because it is not an official FormaKnot release. Use the release page.",
        failed: "The update could not be installed. The existing app is untouched. Try again or use the release page.",
      },
    },
  },
};
