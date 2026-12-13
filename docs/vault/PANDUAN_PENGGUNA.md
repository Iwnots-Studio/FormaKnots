# Panduan Pengguna Brankas

Untuk Windows dan Android. Di web, brankas tidak tersedia.

## 1. Sebelum mulai: tiga hal penting

1. **Master password tidak bisa direset oleh siapa pun.** Tidak ada server dan tidak ada akun. Kalau kamu lupa master password **dan** kehilangan Recovery Key, isi brankas hilang permanen.
2. **Recovery Key ditampilkan sekali.** Simpan di tempat terpisah dari perangkat ini (dicetak, atau di password manager lain).
3. **Buat cadangan `.fkvault` secara berkala.** Data hanya ada di perangkat ini. Kalau perangkat rusak atau di-reset, cadangan satu-satunya jalan pulih.

## 2. Membuat brankas

Buka **Brankas** di bilah navigasi (atau kartu "Ruang Pribadi" di beranda). Wizard punya 3 langkah:

1. **Master password.** Minimal 10 karakter. Meter kekuatan membantu menilai; pilih frasa panjang yang mudah kamu ingat tetapi sulit ditebak orang lain.
2. **Recovery Key.** Kode acak 32 karakter dalam 8 grup × 4. Salin ke tempat aman (tombol salin ikut menghapus clipboard otomatis), lalu ketik 4 karakter grup terakhir untuk memastikan sudah dicatat. Kamu tidak bisa lanjut sebelum itu terisi.
3. **Cadangan pertama.** Unduh file `.fkvault`. Dianjurkan, bukan wajib.

Saat membuat, aplikasi mengkalibrasi KDF untuk perangkatmu; bisa makan sekitar satu detik.

## 3. Membuka dan mengunci

- **Buka:** ketik master password. Setelah 5 kali salah, ada jeda yang makin lama (2, 4, 8 detik, dst., maksimum 5 menit). Jeda ini hanya kenyamanan; perlindungan sebenarnya ada pada KDF yang lambat.
- **Lupa password:** pilih "Pakai Recovery Key", masukkan kode, lalu tetapkan master password baru. Recovery Key lama tetap berlaku.
- **Kunci otomatis:** default 5 menit tanpa aktivitas (pilihan 1, 5, 15, 30 menit). Aplikasi yang pindah ke latar belakang terkunci setelah 60 detik. Meninggalkan halaman Brankas langsung mengunci. Lencana "Terkunci otomatis dalam mm:ss" menunjukkan sisa waktu.
- **Kunci manual:** tombol **Kunci** di bagian atas.

## 4. Mengelola item

| Jenis | Yang disimpan |
| :--- | :--- |
| Login | Judul, username, password, URL, kode TOTP (opsional), catatan, tag, favorit |
| API Key | Judul, secret, penyedia (terdeteksi otomatis dari awalan kunci), key ID, lingkungan (dev/staging/prod), proyek, scope, tanggal kedaluwarsa, interval rotasi (hari), tanggal rotasi terakhir, nama variabel `.env` |
| Catatan aman | Judul dan isi catatan |
| Gambar | Judul, minimal satu gambar (foto KTP, kartu, kode QR cadangan), catatan, tag, favorit |
| Dokumen | Judul, minimal satu berkas (PDF, kontrak, sertifikat, Excel, ZIP, …), catatan, tag, favorit |

Semua jenis item juga bisa diberi **lampiran** (lihat di bawah).

Semua isian, termasuk judul, URL, dan penyedia, ikut terenkripsi. Daftar item hanya ditampilkan setelah brankas terbuka.

- **Lihat nilai:** ikon mata menampilkan 20 detik, lalu tertutup sendiri.
- **Salin:** ikon salin menyalin ke clipboard dan menghapusnya otomatis setelah 30 detik (pilihan 15, 30, 60, 90 detik di Alat & keamanan). Penghapusan hanya terjadi jika clipboard masih berisi nilai yang sama; bila platform tidak mengizinkan membaca clipboard, ia dihapus tanpa pengecekan.
- **Filter:** Semua, Login, API Key, Catatan, Gambar, Dokumen, Favorit, dan Perlu perhatian (hasil audit).

### TOTP (kode 2FA)

Tempel URI `otpauth://...` atau secret Base32 di kolom TOTP. Kodenya dihitung di perangkat (RFC 6238; SHA1/256/512, 6 atau 8 digit).

Catatan: menyimpan TOTP di brankas yang sama dengan password berarti 2FA bukan lagi faktor yang benar-benar terpisah jika brankas bocor. Untuk akun paling penting (email utama, bank), pertimbangkan aplikasi authenticator terpisah.

### Generator password

Password karakter acak (panjang 8–128, default 20; huruf besar/kecil, angka, simbol; opsi menghindari karakter mirip). Menggunakan `crypto.getRandomValues` tanpa bias. Mode passphrase belum tersedia.

### Audit "Perlu perhatian"

Berjalan lokal. Menandai: password lemah, password dipakai ulang di beberapa item, password lebih dari 365 hari, API key yang kedaluwarsa dalam 14 hari atau sudah lewat, dan rotasi yang jatuh tempo dalam 7 hari.

### Lampiran gambar dan dokumen

Mulai v0.4.1. Di layar tambah/ubah item, tekan **Pilih berkas** (atau **Pilih gambar** pada item Gambar), atau tarik dan lepas berkas ke kotak bergaris.

| | Gambar | Berkas lain |
| :--- | :--- | :--- |
| Format | PNG, JPEG, GIF, WebP, AVIF, BMP (dicek dari isi berkas, bukan nama) | Apa saja |
| Ukuran maksimal | 5 MB per gambar, disimpan asli tanpa kompres | 25 MB per berkas |
| Tampilan | Galeri; ketuk untuk melihat besar, geser dengan tombol panah | Daftar nama, ukuran, dan jenis |
| Aksi | Simpan salinan | Simpan salinan |

- Maksimal **20 lampiran per item**. Item Gambar hanya menerima gambar; SVG dan HEIC ditolak di sana. Berkas kosong ditolak.
- Lampiran dienkripsi di perangkat, ikut cadangan `.fkvault` dan sinkronisasi, dan baru dibuka saat kamu melihat gambar atau menyimpan salinan. Membuka brankas tetap cepat walau lampirannya banyak.
- Aplikasi **tidak pernah membuka atau menjalankan** berkas non-gambar. Untuk membacanya, simpan salinannya dulu.
- **Salinan yang disimpan tidak terenkripsi.** Hapus salinan itu setelah selesai dipakai, terutama di komputer bersama.
- Menghapus lampiran dari item (tombol ✕ di layar ubah, lalu Simpan) atau menghapus itemnya ikut menghapus lampiran di semua perangkat yang tersinkron.
- Perbarui aplikasi di **semua** perangkat yang tersinkron ke v0.4.1 sebelum memakai lampiran. Versi lama gagal membuka brankas yang berisi lampiran.

## 5. Impor

**Alat & keamanan → Impor CSV** menerima ekspor tidak terenkripsi dari Chrome/Edge, Firefox, dan Bitwarden.

- Baris tanpa URL dan tanpa password, kolom kurang, atau tipe tidak didukung dilewati; hasil impor menampilkan nomor baris dan alasannya.
- **Hapus file CSV asli setelah impor berhasil.** Isinya plaintext. Kosongkan juga Recycle Bin / folder Unduhan.
- Impor tidak melewati riwayat FormaKnot.

## 6. Cadangan dan pemulihan

### Membuat cadangan

**Alat & keamanan → Ekspor cadangan** menghasilkan `formaknot-vault-<tanggal>.fkvault`. Isinya sudah terenkripsi (header, record, penanda hapus), jadi aman disimpan di cloud atau flashdisk. Master password-nya tetap yang berlaku saat cadangan dibuat.

### Memulihkan

**Impor cadangan** meminta **master password milik cadangan itu**. Hasilnya digabung ke brankas yang sedang terbuka:

- Item dengan `id` sama: yang `updatedAt`-nya lebih baru menang.
- Item yang sudah dihapus (penanda hapus) tidak dihidupkan kembali bila penghapusannya lebih baru.
- Item yang hanya ada di salah satu sisi ditambahkan.

Memindahkan ke perangkat baru: buat brankas baru di sana, lalu impor cadangan.

### Ganti master password dan Recovery Key

- **Ganti master password:** butuh password lama. Record tidak dienkripsi ulang; hanya kunci brankas dibungkus ulang. Recovery Key tetap berlaku.
- **Buat Recovery Key baru:** Recovery Key lama langsung tidak berlaku. Simpan yang baru.

## 7. Ekspor plaintext (hati-hati)

**Login → CSV** dan **API key → .env** meminta master password lagi dan menampilkan peringatan. File yang dihasilkan **tidak terenkripsi**. Gunakan hanya untuk migrasi, simpan sebentar, lalu hapus. Ekspor ini sengaja tidak masuk riwayat FormaKnot.

## 8. Menghapus brankas

**Zona berbahaya → Hapus seluruh brankas di perangkat ini** meminta master password dan menghapus semua data lokal. Tidak bisa dibatalkan; cadangan `.fkvault` yang sudah kamu simpan tetap utuh.

## 9. Kebiasaan yang disarankan

- Master password unik dan panjang, jangan dipakai di tempat lain.
- Recovery Key dan cadangan disimpan di tempat berbeda.
- Putar API key sesuai interval yang kamu isi, dan isi tanggal kedaluwarsa agar audit bisa memperingatkan.
- Jangan membuka brankas di perangkat yang tidak kamu percaya atau yang terkena malware.
