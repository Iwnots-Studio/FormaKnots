# Panduan Pengguna — Sinkronisasi antar perangkat

Panduan ini untuk menyamakan data FormaKnot di dua perangkatmu, misalnya laptop Windows dan HP Android.

## Sebelum mulai

1. **Dua perangkat milikmu**, keduanya memasang FormaKnot **v0.3.0 atau lebih baru**. Versi lama tidak punya fitur ini, dan versi sinkron yang berbeda akan ditolak dengan pesan "Versi FormaKnot di dua perangkat tidak cocok".
2. **WiFi yang sama.** Bukan WiFi tamu, bukan WiFi kafe/hotel/kampus yang melarang perangkat saling terhubung. Hotspot dari HP biasanya aman dipakai.
3. Matikan **VPN** di kedua perangkat selama sinkron.
4. Kalau ingin menyinkronkan **Brankas**: buka Brankas di perangkat lama dan pastikan kamu ingat **password master**-nya. Perangkat baru akan membukanya dengan password yang sama. Brankas harus dalam keadaan **terkunci** (halaman Sinkron tidak memuat isi brankas).

## Langkah demi langkah

Buka **Sinkron** dari menu atas, atau tekan **Ctrl+K** lalu ketik "Sinkron". Lakukan di **kedua** perangkat.

### 1. Pilih data

Centang jenis data yang mau disamakan. Pilihan dipakai oleh kedua sisi; yang disinkronkan hanyalah irisan pilihan keduanya.

| Pilihan | Isi | Catatan |
| :--- | :--- | :--- |
| Brankas | Login, API key, catatan aman | Hanya di aplikasi Windows/Android. Tetap terenkripsi saat dikirim |
| Pengingat | Judul, jadwal, status | Tidak terenkripsi di perangkat (sama seperti di penyimpanan lokal) |
| Preset & pengaturan | Preset kustom, preferensi pengingat | Bahasa, tema, token worker, dan sakelar notifikasi sistem **tetap per perangkat** |
| Riwayat konversi | Berkas hasil konversi | **Mati bawaan.** Berkas di atas 25 MB dilewati. Tidak terenkripsi dan bisa besar |

### 2. Perangkat pertama menampilkan kode

Di perangkat pertama (disarankan laptop/PC) pilih **Tampilkan kode (QR) di perangkat ini**. Muncul QR "Langkah 1" beserta kode teks pendek (±170 karakter). Biarkan layar tetap menyala. **Perangkat ini tidak membutuhkan kamera.**

> Kode berlaku sekitar **30 menit**, jadi tidak perlu terburu-buru. Jika habis atau salah, tekan **Buat kode baru**.

### 3. Perangkat kedua memindai

Di perangkat kedua (disarankan HP) pilih **Pindai kode dari perangkat lain**. Di HP kamera langsung menyala; arahkan ke QR "Langkah 1". Di laptop kamera baru menyala saat kamu menekan **Nyalakan kamera untuk memindai**, dan jika ada beberapa kamera kamu bisa memilihnya dari daftar **Kamera**. Tanpa kamera: di perangkat pertama tekan **Salin kode**, kirim ke perangkat kedua lewat kanal yang kamu percaya (jangan lewat grup publik), lalu tempel di kolom **Tempel kode di sini** dan tekan **Pakai kode ini**.

### 4. Perangkat pertama memindai balasan

Perangkat kedua kini menampilkan balasan "Langkah 2": QR dan kode teks pendek (±120 karakter). **Di laptop/PC tidak perlu memindai apa pun.** Salin kode itu di HP (tombol **Salin kode**), kirim ke PC lewat kanal yang kamu percaya (catatan pribadi, pesan ke diri sendiri, clipboard bersama), tempel di kolom **Tempel kode di sini**, lalu tekan **Pakai kode ini**. Jika kedua perangkat punya kamera (HP ke HP), kamu tetap bisa memindai QR-nya.

### 5. Cocokkan angka 6 digit

Setelah terhubung, **kedua layar menampilkan angka 6 digit**. Angkanya harus **sama persis**. Jika beda, tekan **Batal** dan mulai ulang: artinya kamu tidak sedang berpasangan dengan perangkat yang benar. Jika sama, tekan **Sama, mulai sinkronisasi** di kedua perangkat.

### 6. Selesai

Laporan menunjukkan per jenis data: **Diterima**, **Dikirim**, **Diterapkan**, **Dilewati**. Tekan **Muat ulang aplikasi** agar pengingat dan pengaturan baru langsung dipakai. Tekan **Selesai** untuk menutup sesi; kode hanya berlaku untuk satu sesi.

## Aturan penggabungan

- **Perubahan terbaru menang** untuk setiap item. Jam di kedua perangkat sebaiknya akurat (aktifkan "atur waktu otomatis"), karena penentuan "terbaru" memakai cap waktu.
- **Penghapusan ikut terbawa.** Pengingat yang kamu hapus di A akan terhapus di B, kecuali di B item itu diubah lebih baru setelahnya (maka item itu bertahan dan dikirim balik ke A).
- **Item identik tidak diulang.** Menjalankan sinkron dua kali berturut-turut tanpa perubahan memberi laporan "Tidak ada yang berubah: kedua perangkat sudah sama".
- Catatan penghapusan disimpan 180 hari. Perangkat yang tidak disinkronkan lebih dari itu bisa "menghidupkan kembali" item yang sudah dihapus di perangkat lain.

### Khusus Brankas

| Situasi | Hasil |
| :--- | :--- |
| Perangkat baru belum punya brankas | Brankas dari perangkat lama **diadopsi**. Buka dengan password master yang sama |
| Dua perangkat punya brankas yang sama (dari sinkron sebelumnya) | Item digabung per item, terbaru menang. Ganti password di salah satu sisi ikut terbawa |
| Dua perangkat punya brankas **berbeda** | **Tidak ada yang ditimpa.** Brankas dilewati dan dilaporkan sebagai konflik. Ekspor cadangan `.fkvault` di satu perangkat dan impor di perangkat lain |
| Sidik jari / Windows Hello | Tidak ikut tersinkron. Aktifkan lagi di setiap perangkat dari Pengaturan Brankas |

> Setelah kamu mengganti password master di perangkat A lalu sinkron, buka kunci cepat (sidik jari) di perangkat B **tetap berlaku**. Kalau kamu mengganti password karena curiga password lama bocor, cabut kunci cepat di B dari Pengaturan Brankas.

## Skenario umum

**Pindah ke HP baru.** Pasang FormaKnot di HP baru, centang semua pilihan termasuk Brankas, jalankan sinkron dengan HP lama. Buka Brankas di HP baru dengan password master yang sama, lalu daftarkan sidik jari lagi.

**Preset dan pengingat konsisten di laptop dan HP.** Sinkronkan Pengingat + Preset & pengaturan setiap kali selesai mengubahnya. Tidak ada sinkron otomatis.

**Memindahkan hasil konversi.** Centang Riwayat konversi. Perhatikan: berkas besar membuat sesi lama, dan berkas di atas 25 MB tidak dikirim. Untuk berkas besar, gunakan Bagikan/Unduh biasa.

## Yang tidak dilakukan fitur ini

- Tidak ada sinkron otomatis, latar belakang, atau lewat internet.
- Tidak mendukung tiga perangkat sekaligus: lakukan berpasangan (A↔B, lalu A↔C).
- Tidak menyalin bahasa, tema, token worker, atau izin notifikasi.
- Bukan pengganti cadangan. Simpan juga cadangan `.fkvault` Brankas secara berkala.

Masalah koneksi? Lihat [FAQ_TROUBLESHOOTING.md](./FAQ_TROUBLESHOOTING.md). Detail keamanan: [KEAMANAN.md](./KEAMANAN.md).
