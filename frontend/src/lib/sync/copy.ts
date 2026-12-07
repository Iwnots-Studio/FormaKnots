import type { SyncDomain } from "./types";

export type SyncLocale = "id" | "en";

interface Copy {
  title: string;
  lead: string;
  privacy: string;
  scopeTitle: string;
  domain: Record<SyncDomain, { label: string; hint: string }>;
  historyWarn: string;
  vaultUnsupported: string;
  hostBtn: string;
  joinBtn: string;
  hostHint: string;
  joinHint: string;
  preparing: string;
  step1Title: string;
  step1Body: string;
  step2Title: string;
  step2Body: string;
  codeLabel: string;
  copy: string;
  copied: string;
  scan: string;
  stopScan: string;
  pasteLabel: string;
  pastePlaceholder: string;
  pasteSubmit: string;
  cameraNote: string;
  startCamera: string;
  cameraPick: string;
  recommendedPc: string;
  recommendedPhone: string;
  expiresNote: string;
  hostReplyHint: string;
  joinStartHint: string;
  regenerate: string;
  cameraDenied: string;
  waiting: string;
  confirmTitle: string;
  confirmBody: string;
  confirmStart: string;
  cancel: string;
  syncing: string;
  doneTitle: string;
  received: string;
  sent: string;
  applied: string;
  skipped: string;
  peer: (n: string) => string;
  nothing: string;
  reload: string;
  reloadHint: string;
  again: string;
  blocked: Record<string, string>;
  errors: { webrtc: string; noScope: string; generic: string; connect: string; closed: string; integrity: string; protocol: string; version: string; expired: string };
  limits: string;
}

export const syncCopy: Record<SyncLocale, Copy> = {
  id: {
    title: "Sinkronisasi antar perangkat",
    lead: "Samakan data FormaKnot di dua perangkat milikmu secara langsung lewat WiFi. Tanpa akun, tanpa server, tanpa cloud.",
    privacy:
      "Data hanya berpindah antara dua perangkat ini, dienkripsi ujung ke ujung. Brankas dikirim tetap terenkripsi (ciphertext); kunci dan isinya tidak pernah keluar dari perangkat.",
    scopeTitle: "Yang disinkronkan",
    domain: {
      vault: { label: "Brankas", hint: "Terenkripsi. Perangkat baru bisa membukanya dengan password master yang sama." },
      reminders: { label: "Pengingat", hint: "Judul, jadwal, dan status. Tidak terenkripsi di perangkat." },
      settings: { label: "Preset & pengaturan", hint: "Preset kustom dan preferensi pengingat. Bahasa, tema, dan token worker tetap per perangkat." },
      history: { label: "Riwayat konversi", hint: "Berkas hasil konversi. Bisa besar dan tidak terenkripsi." },
    },
    historyWarn: "Mati secara bawaan. Berkas di atas 25 MB dilewati.",
    vaultUnsupported: "Brankas hanya tersedia di aplikasi Windows dan Android.",
    hostBtn: "Tampilkan kode (QR) di perangkat ini",
    joinBtn: "Pindai kode dari perangkat lain",
    hostHint: "Mulai di sini. Cukup tampilkan QR; tidak perlu kamera di perangkat ini.",
    joinHint: "Pilih ini di perangkat yang punya kamera, setelah perangkat pertama menampilkan QR.",
    preparing: "Menyiapkan kode...",
    step1Title: "Langkah 1: kode dari perangkat pertama",
    step1Body: "Di perangkat kedua, pilih \"Pindai kode dari perangkat lain\" lalu arahkan kamera ke QR ini. Jangan bagikan fotonya.",
    step2Title: "Langkah 2: kode balasan",
    step2Body: "Masukkan kode pendek ini di perangkat pertama: ketik atau tempel, atau pindai QR ini dengan kamera perangkat pertama jika ada.",
    codeLabel: "Kode teks (jika kamera tidak bisa dipakai)",
    copy: "Salin kode",
    copied: "Tersalin",
    scan: "Pindai dengan kamera",
    stopScan: "Tutup kamera",
    pasteLabel: "Tempel kode di sini",
    pastePlaceholder: "FK5.… atau FK6.…",
    pasteSubmit: "Pakai kode ini",
    cameraNote: "Kamera dipakai hanya untuk memindai kode dan membantu koneksi di jaringan lokal. Tidak ada gambar yang disimpan atau dikirim.",
    cameraDenied: "Kamera tidak tersedia atau izin ditolak. Tempel kodenya secara manual; koneksi mungkin lebih sulit di sebagian jaringan.",
    startCamera: "Nyalakan kamera untuk memindai",
    cameraPick: "Kamera",
    recommendedPc: "Disarankan untuk laptop/PC",
    recommendedPhone: "Disarankan untuk HP",
    expiresNote: "Kode berlaku sekitar 30 menit. Tidak perlu terburu-buru; boleh pindah aplikasi untuk menyalin atau mengirim kode. Jika habis, mulai lagi.",
    hostReplyHint: "Setelah HP memindai QR di atas, HP menampilkan kode balasan pendek. Ketik atau tempel di sini. Memindai dengan webcam bersifat opsional.",
    joinStartHint: "Arahkan kamera ke QR di perangkat pertama, atau tempel kode teksnya.",
    regenerate: "Buat kode baru",
    waiting: "Menunggu perangkat lain terhubung...",
    confirmTitle: "Pastikan kodenya sama",
    confirmBody: "Angka di bawah harus sama persis di kedua layar. Jika berbeda, batalkan.",
    confirmStart: "Sama, mulai sinkronisasi",
    cancel: "Batal",
    syncing: "Menyinkronkan...",
    doneTitle: "Sinkronisasi selesai",
    received: "Diterima",
    sent: "Dikirim",
    applied: "Diterapkan",
    skipped: "Dilewati",
    peer: (n) => `Terhubung dengan ${n}`,
    nothing: "Tidak ada yang berubah: kedua perangkat sudah sama.",
    reload: "Muat ulang aplikasi",
    reloadHint: "Muat ulang agar pengingat dan pengaturan baru langsung dipakai.",
    again: "Selesai",
    blocked: {
      vault_conflict:
        "Kedua perangkat punya brankas yang berbeda. Tidak ada yang ditimpa. Untuk menggabungkan, ekspor cadangan di salah satu perangkat lalu impor di perangkat lainnya.",
    },
    errors: {
      webrtc: "Peramban ini tidak mendukung koneksi langsung antar-perangkat.",
      noScope: "Pilih minimal satu jenis data.",
      generic: "Sinkronisasi gagal. Coba ulangi dari awal.",
      connect: "Tidak bisa terhubung. Pastikan kedua perangkat di WiFi yang sama dan WiFi itu mengizinkan perangkat saling terhubung (bukan WiFi tamu).",
      closed: "Perangkat lain terputus.",
      integrity: "Data gagal diverifikasi, sinkronisasi dihentikan. Tidak ada perubahan yang rusak tersimpan.",
      protocol: "Kode tidak valid atau bukan dari FormaKnot.",
      version: "Versi FormaKnot di dua perangkat tidak cocok. Perbarui keduanya.",
      expired: "Kode sudah kedaluwarsa (lebih dari 30 menit). Mulai lagi dari awal.",
    },
    limits:
      "Belum ada perangkat ketiga otomatis: sinkronisasi dilakukan berpasangan, setiap kali kamu menjalankannya. Perubahan terbaru menang jika item yang sama diubah di dua tempat.",
  },
  en: {
    title: "Device sync",
    lead: "Match your FormaKnot data across two of your devices, directly over Wi-Fi. No account, no server, no cloud.",
    privacy:
      "Data only moves between these two devices, end-to-end encrypted. The vault travels as ciphertext; its keys and contents never leave the device.",
    scopeTitle: "What to sync",
    domain: {
      vault: { label: "Vault", hint: "Encrypted. A new device opens it with the same master password." },
      reminders: { label: "Reminders", hint: "Titles, schedule and status. Not encrypted on the device." },
      settings: { label: "Presets & settings", hint: "Custom presets and reminder preferences. Language, theme and worker token stay per device." },
      history: { label: "Conversion history", hint: "Converted output files. Can be large and is not encrypted." },
    },
    historyWarn: "Off by default. Files over 25 MB are skipped.",
    vaultUnsupported: "The vault is only available in the Windows and Android apps.",
    hostBtn: "Show a code (QR) on this device",
    joinBtn: "Scan a code from another device",
    hostHint: "Start here. Just show the QR; this device needs no camera.",
    joinHint: "Choose this on the device that has a camera, once the first one shows its QR.",
    preparing: "Preparing code...",
    step1Title: "Step 1: code from the first device",
    step1Body: "On the second device choose \"Scan a code from another device\" and point its camera at this QR. Do not share a photo of it.",
    step2Title: "Step 2: reply code",
    step2Body: "Enter this short code on the first device: type or paste it, or scan this QR with the first device's camera if it has one.",
    codeLabel: "Text code (if the camera cannot be used)",
    copy: "Copy code",
    copied: "Copied",
    scan: "Scan with camera",
    stopScan: "Close camera",
    pasteLabel: "Paste the code here",
    pastePlaceholder: "FK5.… or FK6.…",
    pasteSubmit: "Use this code",
    cameraNote: "The camera is used only to scan codes and to help the local-network connection. No image is stored or sent.",
    cameraDenied: "Camera not available or permission denied. Paste the code by hand; connecting may be harder on some networks.",
    startCamera: "Turn on the camera to scan",
    cameraPick: "Camera",
    recommendedPc: "Recommended for laptops/PCs",
    recommendedPhone: "Recommended for phones",
    expiresNote: "The code stays valid for about 30 minutes. No need to rush; you can switch apps to copy or send it. If it runs out, start again.",
    hostReplyHint: "After the phone scans the QR above, it shows a short reply code. Type or paste it here. Scanning with a webcam is optional.",
    joinStartHint: "Point the camera at the QR on the first device, or paste its text code.",
    regenerate: "Create a new code",
    waiting: "Waiting for the other device to connect...",
    confirmTitle: "Check the codes match",
    confirmBody: "The number below must be identical on both screens. If it differs, cancel.",
    confirmStart: "They match, start syncing",
    cancel: "Cancel",
    syncing: "Syncing...",
    doneTitle: "Sync finished",
    received: "Received",
    sent: "Sent",
    applied: "Applied",
    skipped: "Skipped",
    peer: (n) => `Connected to ${n}`,
    nothing: "Nothing changed: both devices already match.",
    reload: "Reload the app",
    reloadHint: "Reload so the new reminders and settings take effect right away.",
    again: "Done",
    blocked: {
      vault_conflict:
        "The two devices have different vaults. Nothing was overwritten. To combine them, export a backup on one and import it on the other.",
    },
    errors: {
      webrtc: "This browser does not support direct device-to-device connections.",
      noScope: "Pick at least one kind of data.",
      generic: "Sync failed. Please start again.",
      connect: "Could not connect. Make sure both devices are on the same Wi-Fi and that it lets devices talk to each other (not a guest network).",
      closed: "The other device disconnected.",
      integrity: "Data failed verification, so sync was stopped. No corrupted changes were saved.",
      protocol: "That code is invalid or not from FormaKnot.",
      version: "The two devices run different FormaKnot sync versions. Update both.",
      expired: "The code expired (over 30 minutes). Please start again.",
    },
    limits:
      "There is no automatic third device: syncing is pairwise, each time you run it. The most recent change wins when the same item was edited in two places.",
  },
};
