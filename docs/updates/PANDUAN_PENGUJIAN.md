# Panduan pengujian: pembaruan otomatis dengan konfirmasi (v0.3.1)

## Otomatis (dijalankan 2026-12-07)

| Perintah | Hasil |
| :--- | :--- |
| `npx vitest run` | 298 lulus (seluruh suite; 110 di `__tests__/updates`) |
| `npx tsc --noEmit` / `npm run lint` | bersih |
| `npm run build` (produksi) | sukses; `/updates` terbit statis |
| `npx playwright test e2e/updates.spec.ts` | 23 lulus (GitHub dan perintah native di-mock) |
| Rust: `app_update.rs` diuji sebagai crate terpisah | 5 lulus |
| Java: `ApkUpdateLogicTest` (JUnit 4 via `javac`) | 8 lulus |
| `node apps/desktop/scripts/enable-updater.mjs --check` | gagal dengan `::error::` selama kunci publik masih placeholder (disengaja) |

**Uji mutasi** (penjaga benar-benar gagal bila aturan dilanggar), masing-masing dipulihkan setelahnya:

| Mutasi | Tes yang gagal |
| :--- | :--- |
| Hapus syarat `kind !== "web"` di `UpdatePrompt` | hygiene: cek saat dibuka hanya native |
| Memeriksa sakelar/24 jam **setelah** permintaan | autoCheck: tanpa permintaan saat mati dan < 24 jam (2 tes) |
| `localStorage` di berkas update lain | hygiene: storage hanya di `prefs.ts` |
| Kunci storage ketiga | hygiene: hanya dua kunci |
| Interval 24 jam → 1 jam | autoCheck dan prefs (3 tes) |
| `<UpdatePrompt />` dipasang dua kali | hygiene: dipasang sekali |
| Pengecekan gagal dicatat sebagai sukses | autoCheck: gagal tidak dicatat |

**Belum terverifikasi:** kompilasi `main.rs` (butuh pustaka GTK/WebKit, CI yang mengompilasi) dan `ApkUpdater.java`; pemasangan nyata di semua platform; rantai tanda tangan sungguhan; apakah Tauri CLI menulis `version:` ke komentar tepercaya; perilaku `app.restart()`; pembaruan macOS lewat `.app.tar.gz`; SmartScreen pada pemasang tanpa Authenticode; e2e berjalan di browser biasa sehingga CSP Tauri sungguhan tidak diterapkan.

## Manual di perangkat (checklist)

Butuh **dua rilis berurutan** (mis. 0.3.1 lalu 0.3.2) dan, untuk desktop, kunci penandatanganan sudah terpasang di build 0.3.1.

### Semua platform
- [ ] A1 Buka aplikasi pertama kali (native): tepat **satu** permintaan ke `api.github.com`, lalu diam (pantau lalu lintas).
- [ ] A2 Tutup dan buka lagi dalam 24 jam: **nol** permintaan.
- [ ] A3 Matikan **Periksa pembaruan saat aplikasi dibuka**, buka ulang: nol permintaan; tombol **Cek pembaruan** manual tetap bekerja.
- [ ] A4 Mode pesawat saat membuka: tidak ada dialog dan tidak ada pesan galat; aplikasi normal. Online lagi lalu buka ulang: pengecekan terjadi (kegagalan tidak memakai jatah harian).
- [ ] A5 Rilis baru tersedia: dialog **Versi X tersedia** muncul langsung dengan catatan rilis; **Nanti** menutupnya tanpa unduhan (periksa lalu lintas: tidak ada unduhan dari `github.com/.../releases/download`).
- [ ] A6 Versi web: tidak ada permintaan ke GitHub sama sekali.

### Windows (Tauri)
- [ ] W1 Dengan kunci terpasang: **Perbarui sekarang** menampilkan progres, aplikasi menutup, pemasang berjalan, aplikasi terbuka di versi baru. Brankas, pengingat, riwayat, preset **tetap ada**; brankas terbuka dengan password lama.
- [ ] W2 Proses `formaknot-worker` tidak tertinggal dan berjalan lagi setelah pembaruan (pemeriksaan kunci berkas).
- [ ] W3 Rusak-kan satu byte pada artefak (atau pakai `latest.json` yang diubah): pembaruan **ditolak** dengan pesan tanda tangan, versi lama utuh dan worker hidup kembali.
- [ ] W4 Build **tanpa** kunci: dialog menawarkan **Buka halaman rilis** dan tidak menampilkan **Perbarui sekarang**.
- [ ] W5 Catat perilaku SmartScreen dan apakah mode `passive` menampilkan dialog pemasang yang jelas.

### macOS dan Linux
- [ ] M1 macOS: pembaruan `.app.tar.gz` berhasil, dan Gatekeeper tidak memblokir aplikasi yang diperbarui (belum dinotarisasi, catat hasilnya).
- [ ] L1 Linux AppImage: pembaruan menimpa AppImage dan aplikasi mulai ulang.
- [ ] L2 Linux `.deb`: dialog menawarkan **Buka halaman rilis** (bukan memasang).

### Android
- [ ] D1 Pertama kali: izin **Pasang aplikasi tidak dikenal** diminta; setelah diizinkan dan **Saya sudah mengizinkan, lanjutkan**, layar pasang Android terbuka.
- [ ] D2 Pasang di atas versi lama: tidak ada "paket bertentangan"; data tetap ada (membuktikan tanda tangan dan `versionCode`).
- [ ] D3 Batalkan layar pasang, kembali ke FormaKnot: tombol **Buka pemasang lagi** membuka lagi tanpa mengunduh ulang.
- [ ] D4 Matikan internet di tengah unduhan: pesan jaringan, tidak ada berkas setengah jadi yang dipasang.
- [ ] D5 Ubah satu byte pada APK di rilis uji (atau checksum): ditolak dengan pesan checksum.
- [ ] D6 Cek izin setelah pembaruan: hanya `REQUEST_INSTALL_PACKAGES` yang baru dibanding 0.3.0 (di pengaturan aplikasi).

### Kompatibilitas data
- [ ] K1 Buat brankas, pengingat, preset di versi lama; perbarui; verifikasi semuanya.
- [ ] K2 Sinkronkan dua perangkat dengan versi berbeda: pesan "versi tidak cocok, perbarui keduanya", bukan kerusakan data.
- [ ] K3 Buka cadangan `.fkvault` dari versi lebih baru di versi lama: ditolak dengan pesan versi, brankas tidak berubah.

Catat hasil, perangkat, dan versi OS di `docs/WORKLOG.md`.
