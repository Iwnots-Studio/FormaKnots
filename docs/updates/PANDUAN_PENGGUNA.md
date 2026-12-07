# Panduan pengguna: memperbarui FormaKnot (v0.3.1)

## Saat ada pembaruan

Setiap kali Anda membuka aplikasi Windows, macOS, Linux, atau Android, FormaKnot memeriksa GitHub **satu kali** (paling sering sekali per 24 jam). Jika ada versi yang lebih baru, muncul jendela **"Versi X tersedia"** berisi catatan rilis.

| Tombol | Hasil |
| :--- | :--- |
| **Perbarui sekarang** | Aplikasi mengunduh, memverifikasi, dan memasang pembaruan |
| **Nanti** (atau `Esc`) | Tidak ada yang diunduh. Anda akan ditanya lagi saat pengecekan berikutnya |

Jika tidak ada versi baru, atau Anda sedang offline, **tidak ada yang muncul**. Aplikasi tetap penuh fungsi tanpa internet.

### Windows, macOS, Linux (AppImage)

1. Simpan pekerjaan Anda. Aplikasi akan **ditutup dan dibuka kembali**.
2. Tekan **Perbarui sekarang**. Bilah progres menunjukkan unduhan; berkas diperiksa tanda tangannya sebelum dipasang.
3. Aplikasi terbuka lagi di versi baru. Data brankas, pengingat, riwayat, dan preset tetap ada.

Bila tanda tangan tidak valid, pembaruan **ditolak** dan versi lama tetap utuh.

> **Paket `.deb` di Linux** tidak bisa diperbarui dari dalam aplikasi. Jendela akan menawarkan **Buka halaman rilis** untuk mengunduh versi baru.
> **Build tanpa kunci penandatanganan** juga hanya menawarkan **Buka halaman rilis**.
> Pemasang Windows belum ditandatangani kode, jadi SmartScreen bisa memperingatkan. Itu terpisah dari pemeriksaan tanda tangan pembaruan di dalam aplikasi.

### Android

1. Tekan **Perbarui sekarang**. APK diunduh dari rilis resmi lalu diperiksa (checksum SHA-256, nama paket, nomor versi).
2. **Pertama kali**, Android meminta izin **"Pasang aplikasi tidak dikenal"** untuk FormaKnot. Izinkan di layar yang terbuka, kembali ke FormaKnot, lalu tekan **Saya sudah mengizinkan, lanjutkan**.
3. Android menampilkan layar pemasangan. Ketuk **Pasang**. Aplikasi ditimpa di tempat; data tetap ada karena tanda tangannya sama.
4. Jika Anda membatalkan layar pemasangan, tekan **Buka pemasang lagi**.

## Mematikan pengecekan otomatis

Buka **Pembaruan** (footer, atau `Ctrl+K` lalu ketik "pembaruan") → bagian **Pengecekan otomatis** → matikan **Periksa pembaruan saat aplikasi dibuka**. Setelah dimatikan, aplikasi **tidak membuat permintaan apa pun** ke GitHub sampai Anda menekan **Cek pembaruan** sendiri. Pilihan ini tersimpan di perangkat.

## Mengecek manual

Di halaman Pembaruan tekan **Cek pembaruan**. Hasilnya: versi baru tersedia (dengan tombol **Perbarui sekarang**), sudah terbaru, versi terpasang lebih baru dari rilis publik (normal untuk build pengembangan), atau pesan galat tanpa mengubah data.

## Sebelum memperbarui

Buat cadangan brankas (`.fkvault`) dari menu **Brankas**. Pembaruan normal tidak menghapus data, tetapi cadangan adalah jaring pengaman Anda.

## Pasang manual (alternatif)

Bila pembaruan di dalam aplikasi tidak tersedia atau gagal, gunakan **Buka halaman rilis** atau tombol unduh di halaman Pembaruan.

| Perangkat | Langkah |
| :--- | :--- |
| **Android** | Unduh `app-release.apk`, buka, ketuk **Pasang**. Izinkan sumbernya bila diminta. |
| **Windows** | Tutup FormaKnot sepenuhnya, jalankan `…_x64-setup.exe`. **Jangan** memilih menghapus data aplikasi. |
| **macOS** | Buka `.dmg`, seret FormaKnot ke Applications, pilih Ganti (Mac Apple Silicon). |
| **Linux** | AppImage: ganti berkas lama lalu jadikan dapat dieksekusi. `.deb`: pasang dengan manajer paket. |
| **Web** | Tidak perlu. Versi web diperbarui oleh hosting. |

Untuk memeriksa keaslian berkas manual, buka **Buka daftar checksum (SHA256SUMS.txt)** dan bandingkan nilai SHA-256.

## Pertanyaan umum

**Apa yang dikirim ke GitHub?** Hanya permintaan HTTP biasa. GitHub melihat alamat IP dan jenis aplikasi, seperti pada koneksi internet mana pun. Versi terpasang, ID perangkat, dan data Anda tidak dikirim. Berkas pembaruan baru diunduh **setelah** Anda menyetujui.

**Apakah pembaruan bisa terpasang tanpa saya tahu?** Tidak. Selalu ada konfirmasi, dan di Android masih ada ketukan **Pasang** dari sistem.

**Bisa turun versi (downgrade)?** Tidak didukung. Android menolaknya, dan aplikasi menolak menurunkan versi lewat pembaruan. Data dari versi lebih baru bisa ditolak aplikasi lama (brankas menolak format lebih baru dengan aman). Pulihkan dari cadangan bila perlu.

**Pesan "terlalu sering" (rate limit)?** GitHub membatasi permintaan tanpa login per jaringan. Tunggu beberapa menit.

**Saya memakai v0.3.0, kenapa tidak ada konfirmasi?** v0.3.0 belum punya fitur ini. Pasang v0.3.1 sekali secara manual; setelah itu pembaruan berikutnya bisa dari dalam aplikasi.

**Kenapa muncul "Pembaruan otomatis belum diaktifkan pada build ini"?** Build tersebut dibuat tanpa kunci penandatanganan, jadi aplikasi sengaja tidak memasang apa pun sendiri. Gunakan **Buka halaman rilis**.
