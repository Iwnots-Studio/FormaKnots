# FAQ & Troubleshooting — Sinkronisasi

## Pertanyaan umum

**Apakah data saya lewat internet atau server?**
Tidak. Data berpindah langsung antara dua perangkat di WiFi yang sama. Tidak ada akun, server sinyal, STUN/TURN, atau cloud.

**Apakah Brankas aman dikirim?**
Brankas dikirim sebagai *ciphertext* saja. Kunci dan isi tidak pernah keluar dari perangkat. Detail dan batasannya: [KEAMANAN.md](./KEAMANAN.md). Fitur ini belum diaudit pihak independen.

**Harus pakai kamera?**
Tidak wajib. Perangkat yang menampilkan QR tidak memakai kamera sama sekali; kode balasan bisa disalin dan ditempel. Kamera hanya menyala saat kamu memintanya (di HP otomatis saat memilih memindai). Catatan: browser menyamarkan alamat jaringan lokal sebagai nama `*.local` bila kamera tidak aktif; selama salah satu perangkat (biasanya HP yang memindai) memegang kamera, koneksi tetap biasanya terbentuk. Jika dua laptop tanpa kamera gagal tersambung, nyalakan kamera di salah satunya.

**Bisa lewat internet / beda jaringan?**
Tidak. Kedua perangkat harus bisa saling menjangkau di jaringan lokal yang sama.

**Bisa tiga perangkat sekaligus?**
Tidak. Lakukan berpasangan (A↔B lalu A↔C).

**Apakah sinkron berjalan otomatis?**
Tidak. Setiap sinkron dijalankan manual.

**Item mana yang menang kalau diubah di dua tempat?**
Yang terbaru menurut cap waktu. Pastikan jam kedua perangkat akurat.

**Dua kali sinkron berturut-turut menggandakan data?**
Tidak. Sinkron itu idempoten; run kedua tanpa perubahan melaporkan "Tidak ada yang berubah: kedua perangkat sudah sama."

**Sidik jari / Windows Hello ikut tersinkron?**
Tidak. Daftarkan ulang di setiap perangkat dari Pengaturan Brankas.

**Bahasa dan tema ikut?**
Tidak, tetap per perangkat. Begitu juga token worker dan sakelar notifikasi sistem.

**Apakah riwayat konversi disinkronkan secara bawaan?**
Tidak, mati bawaan. Berkas di atas 25 MB dilewati.

## Masalah koneksi

| Gejala | Penyebab umum | Tindakan |
| :--- | :--- | :--- |
| "Tidak bisa terhubung. Pastikan kedua perangkat di WiFi yang sama…" | WiFi mengisolasi klien (WiFi tamu, kafe, hotel, kampus), VPN aktif, atau alamat lokal disamarkan | Pindah ke WiFi rumah yang sama atau hotspot dari HP; matikan VPN; izinkan kamera; coba ulang dari awal |
| Kamera tidak muncul / "Kamera tidak tersedia" | Izin kamera ditolak atau tidak ada kamera | Izinkan kamera di pengaturan aplikasi/OS, atau tempel kode teks |
| "Kode tidak valid atau bukan dari FormaKnot" | Kode salah salin, terpotong, atau kode lama | Mulai ulang dari perangkat pertama; kode hanya berlaku satu sesi. Jangan mengubah spasi/baris |
| QR sulit terbaca | Layar redup, pantulan, jarak terlalu dekat/jauh | Naikkan kecerahan, jauhkan sedikit, atau pakai kode teks |
| Angka 6 digit berbeda | Bukan pasangan yang benar, atau ada pihak lain di tengah | **Batal** dan mulai ulang. Jangan lanjut |
| "Versi FormaKnot di dua perangkat tidak cocok" | Salah satu perangkat memakai versi lama | Perbarui keduanya ke v0.3.0 atau lebih baru |
| "Data gagal diverifikasi, sinkronisasi dihentikan" | Frame rusak/diubah, hash item tidak cocok, atau koneksi terganggu | Coba ulang; jika berulang di jaringan yang sama, ganti jaringan. Tidak ada data rusak yang tersimpan |
| "Perangkat lain terputus" | Layar mati, aplikasi ditutup, atau WiFi putus | Biarkan kedua layar menyala sampai laporan muncul; ulangi |
| "Peramban ini tidak mendukung koneksi langsung" | WebRTC tidak tersedia | Gunakan aplikasi Windows/Android atau browser modern |

## Brankas

**"Kedua perangkat punya brankas yang berbeda. Tidak ada yang ditimpa."**
Itu konflik: masing-masing perangkat membuat brankasnya sendiri. Pilih brankas yang ingin dipertahankan, ekspor cadangan `.fkvault` dari salah satu perangkat, lalu **impor** di perangkat lain (butuh password brankas asalnya). Setelah itu sinkron akan berjalan normal. Jika kamu tidak butuh brankas di perangkat baru, hapus brankas kosong di perangkat itu sebelum sinkron agar perangkat mengadopsi brankas lama.

**Perangkat baru meminta password setelah sinkron.**
Normal: pakai password master brankas lama. Recovery Key yang sama juga berlaku.

**Pilihan Brankas tidak muncul.**
Brankas hanya ada di aplikasi Windows dan Android. Di web/PWA pilihan itu tidak ditawarkan.

**Setelah ganti password di A lalu sinkron, B masih bisa dibuka dengan sidik jari.**
Benar, kunci cepat terikat perangkat. Cabut dari Pengaturan Brankas di B bila perlu.

## Pengingat & pengaturan

**Pengingat baru belum muncul di lonceng.**
Tekan **Muat ulang aplikasi** di akhir laporan, atau tutup lalu buka aplikasi.

**Pengingat yang saya hapus muncul lagi.**
Terjadi bila di perangkat lain item itu diubah *setelah* penghapusan (perubahan terbaru menang), atau bila catatan penghapusan sudah lewat 180 hari. Hapus lagi lalu sinkron.

## Masih gagal?

Kumpulkan: platform kedua perangkat (Windows/Android/web), versi aplikasi, jenis WiFi (rumah, hotspot, kantor, tamu), apakah kamera diizinkan, dan teks galat yang tampil. Lalu buka issue di repositori. Jangan menempelkan kode pairing `FK1.`/`FK2.` di issue publik: itu memuat rahasia sesi.
