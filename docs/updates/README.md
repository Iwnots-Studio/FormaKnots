# Pembaruan & kompatibilitas update — Dokumentasi

FormaKnot **v0.3.1** memeriksa GitHub saat aplikasi native dibuka. Bila ada versi lebih baru, langsung muncul **konfirmasi**; setelah Anda menyetujui, pembaruan **diunduh, diverifikasi, dan dipasang**. Web tidak pernah memeriksa.

> Status per 2026-12-07: kode selesai dan teruji otomatis (unit, e2e dengan GitHub dan native di-mock, build produksi). **Belum diuji di perangkat sungguhan**, dan kode native baru (Rust, Java) **baru dikompilasi di CI rilis**. Pembaruan desktop butuh **kunci penandatanganan** yang harus Anda buat sekali (lihat [PANDUAN_PENGEMBANG.md](./PANDUAN_PENGEMBANG.md)); sebelum itu aplikasi desktop memakai cadangan "Buka halaman rilis". Pengguna v0.3.0 harus memasang v0.3.1 sekali secara manual.

## Peta dokumen

| Dokumen | Untuk siapa | Isi |
| :--- | :--- | :--- |
| [PANDUAN_PENGGUNA.md](./PANDUAN_PENGGUNA.md) | Pengguna akhir | Apa yang terjadi saat ada pembaruan, cara menyetujui, mematikan, pasang manual, apa yang dikirim |
| [PANDUAN_PENGEMBANG.md](./PANDUAN_PENGEMBANG.md) | Pengembang/pemilik rilis | **Membuat kunci penandatanganan**, secret CI, struktur kode, checklist rilis, aturan migrasi data |
| [PANDUAN_PENGUJIAN.md](./PANDUAN_PENGUJIAN.md) | Penguji/rilis | Tes otomatis, uji mutasi, checklist uji manual di perangkat |
| [ARCHITECTURE_UPDATER.md](./ARCHITECTURE_UPDATER.md) | Pengembang/auditor | **ADR-007**: pembaruan dengan konfirmasi, model ancaman, yang terverifikasi vs belum |
| [ARCHITECTURE_UPDATES.md](./ARCHITECTURE_UPDATES.md) | Pengembang/auditor | ADR-006: sumber GitHub Releases, CSP, daftar putih URL, kompatibilitas data (D2 dan D3 digantikan ADR-007) |

## Ringkasan

- **Satu permintaan baca**, saat dibuka (≤ 1×/24 jam) dan saat Anda menekan **Cek pembaruan**: `GET api.github.com/repos/Iwnots-Studio/FormaKnots/releases/latest`. Tanpa cookie, ID, token, atau versi terpasang. Bisa dimatikan di halaman Pembaruan.
- **Tidak ada yang diunduh tanpa persetujuan.** Dialog muncul hanya bila versi GitHub lebih besar dari versi terpasang.
- **Desktop:** diverifikasi tanda tangan minisign sebelum dipasang. **Android:** diverifikasi SHA-256, nama paket, dan `versionCode`, lalu diserahkan ke pemasang sistem yang memeriksa tanda tangan.
- **Data aman lewat update** selama identitas aplikasi dan tanda tangan sama. Dijaga tes (identitas, versi, CSP, konfigurasi updater, skema data v1).
- **Platform:** Windows, macOS, Linux (AppImage), Android. Web memperbarui diri lewat hosting; iOS tidak didukung.
