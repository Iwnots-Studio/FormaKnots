# Brankas FormaKnot — Dokumentasi

Brankas adalah pengelola password, login, API key, dan catatan rahasia di dalam FormaKnot. Semuanya dienkripsi di perangkatmu, disimpan lokal, dan tidak pernah dikirim ke jaringan maupun ke worker FastAPI.

> Status per 2026-12-07: **Brankas (M0–M3) dan Pengingat (M4) selesai dan teruji di browser.** Pengerasan native (M5), verifikasi akhir (M6), dan notifikasi latar belakang Android (belum diverifikasi) **belum selesai**. Dokumen ini hanya menjelaskan apa yang sudah ada; yang belum ada ditandai "Direncanakan".

## Peta dokumen

| Dokumen | Untuk siapa | Isi |
| :--- | :--- | :--- |
| [PANDUAN_PENGGUNA.md](./PANDUAN_PENGGUNA.md) | Pengguna akhir | Membuat brankas, menyimpan item, TOTP, generator, impor/ekspor, cadangan, pemulihan |
| [KEAMANAN.md](./KEAMANAN.md) | Pengguna & auditor | Cara kerja kripto, model ancaman, yang dilindungi dan **yang tidak** |
| [PANDUAN_PENGEMBANG.md](./PANDUAN_PENGEMBANG.md) | Pengembang | Struktur kode, aturan dependensi, RPC worker, format data, cara menambah fitur, pengujian |
| [BUILD_DAN_RILIS.md](./BUILD_DAN_RILIS.md) | Pengembang/rilis | Setup, build Windows & Android, aset vendor, verifikasi CSP, daftar periksa rilis |
| [FAQ_TROUBLESHOOTING.md](./FAQ_TROUBLESHOOTING.md) | Semua | Pertanyaan umum dan perbaikan masalah |

Dokumen desain asli (ADR, temuan keamanan S1–S7, rancangan pengingat): [`../ARCHITECTURE_VAULT_REMINDERS.md`](../ARCHITECTURE_VAULT_REMINDERS.md). Rencana kerja: [`../../vault-reminders-plan.md`](../../vault-reminders-plan.md).

## Ringkasan fitur (sudah ada)

- Lima jenis item: **Login** (dengan TOTP RFC 6238), **API Key** (deteksi provider, lingkungan, kedaluwarsa, interval rotasi, nama variabel `.env`), **Catatan aman**, **Gambar** (v0.4.1), dan **Dokumen** (v0.4.1).
- **Lampiran terenkripsi** (v0.4.1): setiap item bisa membawa hingga 20 lampiran. Gambar PNG/JPEG/GIF/WebP/AVIF/BMP maks 5 MB (disimpan asli, tampil sebagai galeri); berkas lain apa pun maks 25 MB (tidak pernah dibuka aplikasi, hanya bisa "Simpan salinan"). Ikut cadangan `.fkvault` dan sinkronisasi.
- Generator password karakter acak, meter kekuatan (zxcvbn, dimuat saat dibutuhkan).
- Audit lokal: password lemah, dipakai ulang, terlalu lama, API key mendekati/lewat kedaluwarsa, rotasi jatuh tempo.
- Cadangan terenkripsi `.fkvault` dengan merge; impor CSV (Chrome, Edge, Firefox, Bitwarden); ekspor CSV/`.env` plaintext dengan konfirmasi ulang master password.
- Recovery Key, ganti master password, buat Recovery Key baru, hapus brankas.
- Kunci otomatis (idle, aplikasi di latar belakang, pindah halaman), clipboard dihapus otomatis.
- Bilingual Indonesia/Inggris, mengikuti design system FormaKnot.

## Platform

| Platform | Brankas |
| :--- | :--- |
| Windows (Tauri) | Ya |
| Android (Capacitor) | Ya |
| Web & PWA | **Tidak**, halaman `/vault` hanya menampilkan ajakan memasang aplikasi (ADR-004) |
| iOS, macOS, Linux | Belum didukung di v1 |

Alasan web dimatikan: server yang meng-host bisa mengirim JavaScript berbeda di setiap kunjungan, sehingga tidak ada jaminan zero-knowledge. Satu-satunya pengecualian adalah `next dev` dengan `NEXT_PUBLIC_VAULT_DEV=1`, khusus pengembangan dan e2e.

## Belum ada (jangan diandalkan)

- Pengingat sudah ada ([reminders/](../reminders/README.md)); **notifikasi saat aplikasi tertutup di Android belum diverifikasi** (dependensi Capacitor belum ditambahkan).
- Buka cepat dengan sidik jari / Windows Hello sudah ada (master password wajib lagi setelah 7 hari). `FLAG_SECURE` dan penanda clipboard sensitif Android 13+: **direncanakan**.
- Generator passphrase (kata acak): ada di rancangan, **belum dibangun**.
- Sinkronisasi antar perangkat sudah ada sejak v0.3.1, langsung perangkat-ke-perangkat tanpa server ([sync/](../sync/README.md)); hanya ciphertext yang berpindah. Lampiran ikut tersinkron. Cadangan `.fkvault` tetap bisa dipakai.
- Pengecekan kebocoran (HIBP): tidak ada, karena membutuhkan jaringan.
- Audit keamanan independen: belum. Jangan menganggap ini setara password manager yang sudah diaudit (Bitwarden, KeePassXC).
