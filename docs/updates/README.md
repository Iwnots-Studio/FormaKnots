# Pembaruan & kompatibilitas update — Dokumentasi

Halaman **Pembaruan** (`/updates`) memeriksa GitHub untuk versi FormaKnot yang lebih baru. Koneksi internet hanya terjadi **saat tombol "Cek pembaruan" ditekan**. Selain itu aplikasi tetap sepenuhnya offline.

> Status per 2026-12-07: fitur selesai, teruji otomatis (unit, e2e dengan GitHub di-mock, build produksi). **Belum diuji di perangkat sungguhan** dan **perintah native baru (Rust, Java) baru akan dikompilasi di CI rilis berikutnya**. Fitur ini baru ada **setelah v0.3.0**: pengguna v0.3.0 harus memasang rilis berikutnya sekali secara manual.

## Peta dokumen

| Dokumen | Untuk siapa | Isi |
| :--- | :--- | :--- |
| [PANDUAN_PENGGUNA.md](./PANDUAN_PENGGUNA.md) | Pengguna akhir | Cara mengecek dan memasang pembaruan per platform, apa yang aman, apa yang dikirim |
| [PANDUAN_PENGEMBANG.md](./PANDUAN_PENGEMBANG.md) | Pengembang | Struktur kode, aturan rilis agar update tetap kompatibel, aturan migrasi data |
| [PANDUAN_PENGUJIAN.md](./PANDUAN_PENGUJIAN.md) | Penguji/rilis | Tes otomatis, uji mutasi, dan checklist uji manual di perangkat |
| [ARCHITECTURE_UPDATES.md](./ARCHITECTURE_UPDATES.md) | Pengembang/auditor | ADR-006: keputusan, opsi yang ditolak, matriks platform, model ancaman |

## Ringkasan

- **Satu permintaan, saat diminta.** `GET api.github.com/repos/Iwnots-Studio/FormaKnots/releases/latest`. Tanpa cookie, ID, token, atau versi terpasang. Tanpa pengecekan otomatis.
- **Bukan pemasang otomatis.** Aplikasi menampilkan versi baru dan membuka tautan unduhan di browser. Anda yang menjalankan pemasang.
- **Data aman lewat update** selama identitas aplikasi dan tanda tangan sama. Hal ini dijaga tes (identitas, versi, CSP, skema data v1).
- **Platform:** Windows, macOS, Linux, Android. Web memperbarui diri lewat hosting; iOS tidak didukung di sini.
