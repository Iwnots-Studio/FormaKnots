# Panduan pengguna: memperbarui FormaKnot

## Mengecek pembaruan

1. Buka **Pembaruan** (tautan di footer, atau tekan `Ctrl+K` lalu ketik "pembaruan").
2. Tekan **Cek pembaruan**. Aplikasi menghubungi GitHub satu kali.
3. Hasilnya salah satu dari:
   - **Versi baru tersedia**: muncul catatan rilis dan tombol unduh untuk perangkatmu.
   - **Sudah terbaru**: tidak ada yang perlu dilakukan.
   - **Versi terpasang lebih baru dari rilis publik**: normal untuk build pengembangan.
   - **Galat**: pesan menjelaskan penyebabnya. Tidak ada data yang diubah.

Aplikasi **tidak** mengecek sendiri. Kalau kamu tidak pernah membuka halaman ini, tidak ada koneksi ke GitHub.

## Sebelum memasang

Buat cadangan brankas (`.fkvault`) dari menu **Brankas**. Pembaruan normal tidak menghapus data, tetapi cadangan adalah jaring pengamanmu.

## Memasang

| Perangkat | Langkah |
| :--- | :--- |
| **Android** | Tekan **Unduh `app-release.apk`**, buka berkas yang diunduh, ketuk **Pasang**. Jika diminta, izinkan browser memasang aplikasi dari sumber ini. Aplikasi ditimpa di tempat; data tetap ada karena tanda tangannya sama. |
| **Windows** | Tutup FormaKnot sepenuhnya, jalankan `…_x64-setup.exe`. **Jangan** memilih menghapus data aplikasi. SmartScreen bisa memperingatkan karena pemasang belum ditandatangani kode. |
| **macOS** | Buka `.dmg`, seret FormaKnot ke Applications, pilih Ganti. Build saat ini untuk Mac Apple Silicon (aarch64). |
| **Linux** | AppImage: ganti berkas lama dengan yang baru dan jadikan dapat dieksekusi. `.deb`: pasang dengan manajer paket. |
| **Web** | Tidak perlu. Versi web diperbarui oleh hosting. |

Untuk memeriksa keaslian berkas, tekan **Buka daftar checksum (SHA256SUMS.txt)** dan bandingkan nilai SHA-256 berkas yang kamu unduh.

## Pertanyaan umum

**Apa yang dikirim ke GitHub?** Hanya permintaan HTTP biasa. GitHub melihat alamat IP dan jenis aplikasi/browser, seperti pada koneksi internet mana pun. Versi terpasang, ID perangkat, dan datamu tidak dikirim.

**Kenapa tidak memasang otomatis?** Pemasangan otomatis butuh kunci penandatanganan khusus dan izin sistem tambahan. Itu keputusan sengaja (lihat [ADR-006](./ARCHITECTURE_UPDATES.md)); risikonya lebih besar daripada manfaatnya saat ini.

**Bisa turun versi (downgrade)?** Tidak didukung. Android menolaknya. Di desktop, data dari versi lebih baru bisa ditolak aplikasi lama (brankas menolak format yang lebih baru dengan aman). Pulihkan dari cadangan bila perlu.

**Pesan "terlalu sering" (rate limit)?** GitHub membatasi permintaan tanpa login per jaringan. Tunggu beberapa menit.

**Saya memakai v0.3.0, tombol ini tidak ada?** Fitur ini baru ada di rilis setelah v0.3.0. Pasang rilis berikutnya sekali secara manual dari halaman rilis GitHub; selanjutnya bisa mengecek dari dalam aplikasi.
