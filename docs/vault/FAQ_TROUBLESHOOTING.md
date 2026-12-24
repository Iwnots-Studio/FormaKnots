# FAQ dan Troubleshooting Brankas

## Pertanyaan umum

**Apakah data saya dikirim ke server?**
Tidak. Brankas tidak punya server. Semua enkripsi terjadi di perangkat dan data disimpan di IndexedDB lokal. Uji e2e memastikan tidak ada request jaringan keluar dari alur brankas.

**Kenapa tidak ada brankas di versi web?**
Di web, server yang meng-host bisa mengirim JavaScript berbeda di tiap kunjungan, sehingga enkripsi lokal tidak bisa dipercaya. Pasang aplikasi Windows atau Android. Detail: ADR-004 di [ARCHITECTURE_VAULT_REMINDERS.md](../ARCHITECTURE_VAULT_REMINDERS.md).

**Apakah ada sinkronisasi antar perangkat?**
Ada sejak v0.3.1, langsung antar perangkat tanpa server. Lihat [sync/PANDUAN_PENGGUNA.md](../sync/PANDUAN_PENGGUNA.md). Cara lama juga tetap bisa: ekspor `.fkvault` lalu impor di perangkat lain.

**Bisa menyimpan foto KTP atau dokumen PDF?**
Bisa, mulai v0.4.1. Pakai item **Gambar** atau **Dokumen**, atau lampirkan ke item mana pun. Gambar maks 5 MB, berkas lain maks 25 MB, 20 lampiran per item. Semuanya dienkripsi dan ikut cadangan serta sinkronisasi. Lihat [PANDUAN_PENGGUNA.md](./PANDUAN_PENGGUNA.md#lampiran-gambar-dan-dokumen).

**Kenapa PDF atau dokumen tidak bisa dibuka langsung di aplikasi?**
Sengaja. Berkas selain gambar tidak pernah dibuka oleh aplikasi supaya berkas berbahaya tidak bisa menjalankan apa pun di dalam brankas. Tekan **Simpan salinan**, buka dengan aplikasi biasa, lalu hapus salinannya bila sudah tidak perlu (salinan itu tidak terenkripsi).

**Apakah ini aman untuk menggantikan Bitwarden atau KeePassXC?**
Belum bisa dijanjikan. Belum ada audit independen. Lihat batas perlindungan di [KEAMANAN.md](./KEAMANAN.md).

**Di mana pengingat?**
Klik ikon lonceng di bilah atas. Saat Brankas terbuka, API key yang kedaluwarsa/perlu rotasi dan password lemah dibuatkan pengingat bertulisan umum (tanpa nama layanan). Lihat [reminders/PANDUAN_PENGGUNA.md](../reminders/PANDUAN_PENGGUNA.md).

**Bisa buka dengan sidik jari / Windows Hello?**
Bisa, aktifkan di Alat & keamanan. Master password tetap diminta lagi setelah 7 hari.

**iOS, macOS, Linux?**
Belum didukung di v1.

## Masalah dan solusi

| Gejala | Penyebab umum | Solusi |
| :--- | :--- | :--- |
| Halaman Brankas hanya menampilkan ajakan memasang aplikasi | Dibuka di web/PWA | Pakai aplikasi Windows/Android. Untuk pengembangan: `NEXT_PUBLIC_VAULT_DEV=1` dengan `npm run dev` |
| "… bukan format gambar yang didukung" | Item Gambar hanya menerima PNG/JPEG/GIF/WebP/AVIF/BMP | Lampirkan berkas itu ke item **Dokumen** atau item lain |
| "… lebih dari 5 MB" / "… lebih dari 25 MB" | Batas ukuran lampiran | Perkecil gambar (mis. alat Compress Image), atau pecah dokumen |
| Gambar menampilkan ikon rusak | Lampiran hilang dari cadangan yang diimpor, atau record rusak | Impor ulang dari cadangan yang lebih lengkap; laporan impor menyebut lampiran yang hilang |
| Brankas tidak bisa dibuka di perangkat lain setelah sinkron | Perangkat itu masih versi lama dan belum mengenal lampiran | Perbarui aplikasi di perangkat itu ke v0.4.1 |
| "Too many attempts" saat membuka | Lebih dari 5 salah password; jeda 2^n detik (maks 5 menit) | Tunggu lalu coba lagi; atau pakai Recovery Key |
| Lupa master password | — | Pakai "Pakai Recovery Key" di layar buka. Tanpa Recovery Key dan tanpa cadangan yang kamu ingat passwordnya, data tidak bisa dipulihkan |
| Impor cadangan menolak | Master password yang dimasukkan bukan milik cadangan itu | Masukkan password yang berlaku **saat cadangan dibuat** |
| "This is not a FormaKnot vault" / header rusak | File bukan `.fkvault` asli, terpotong, atau versi asing | Pakai file cadangan asli; jangan edit manual |
| Impor CSV gagal "Unrecognised CSV" | Format tidak dikenal atau CSV terenkripsi | Ekspor ulang tanpa enkripsi dari Chrome/Edge, Firefox, atau Bitwarden (`.csv`) |
| Beberapa baris CSV dilewati | Kolom kurang, tidak ada URL dan password, atau tipe tidak didukung (Bitwarden kartu/identitas) | Lihat daftar baris dan alasan di hasil impor; tambahkan manual |
| Muncul pesan "N item gagal diverifikasi ... dan disembunyikan" | Record rusak atau diubah dari luar aplikasi | Pulihkan dari cadangan `.fkvault` |
| Terkunci sendiri | Idle melewati batas, app di latar belakang >60 detik, atau pindah halaman | Wajar. Atur durasi di Alat & keamanan (1–30 menit) |
| Clipboard terhapus sebelum sempat ditempel | Waktu hapus otomatis (default 30 detik) | Naikkan ke 60 atau 90 detik di Alat & keamanan |
| Pembuatan brankas terasa lambat sekitar satu detik | Kalibrasi KDF | Normal. Di perangkat lemah, memori Argon2id diturunkan otomatis |
| `npm run dev` berhenti dengan galat soal vendor | Aset FFmpeg/Tesseract belum tersalin | `cd frontend && npm install` (atau `node scripts/sync-vendor-assets.mjs`) |
| `npm ci` gagal | Lock tidak sinkron | Gunakan lock terbaru dari repo; `npm install` bila perlu |
| Tool video/OCR gagal di desktop setelah CSP | Pelanggaran CSP | Lihat konsol DevTools; perbaiki `tauri.conf.json` (BUILD_DAN_RILIS §2) |
| Worker LAN kustom tidak tersambung di desktop | `connect-src` hanya `127.0.0.1` | Pakai sidecar bawaan, atau izinkan rentang privat di CSP |
| Tautan situs tidak terbuka di desktop | Tauri membutuhkan plugin pembuka tautan | Salin URL secara manual; perbaikan direncanakan (M5) |
| APK jauh lebih besar dari sebelumnya | FFmpeg dan data OCR dibundel | Disengaja; lihat BUILD_DAN_RILIS §3 |
| e2e brankas "skipped" | `VAULT_E2E` tidak diset | `$env:VAULT_E2E="1"` dan jalankan dev server dengan `NEXT_PUBLIC_VAULT_DEV=1` |

## Setelah impor CSV atau ekspor plaintext

File CSV dan `.env` hasil ekspor **tidak terenkripsi**. Hapus setelah dipakai, termasuk dari Recycle Bin dan folder Unduhan.
