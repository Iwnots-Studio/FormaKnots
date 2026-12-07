# Checklist uji perangkat nyata — Sinkronisasi

Semua uji otomatis lulus, tetapi **tidak ada yang dijalankan di Windows atau Android sungguhan**. Gunakan daftar ini sebelum menyebut fitur sinkron "terverifikasi". Tandai hasil `[x]` (lulus) / `[!]` (gagal, catat) dan simpan di `docs/WORKLOG.md`.

Peralatan: 1 PC Windows 10/11 dengan FormaKnot terpasang, 1 HP Android dengan FormaKnot terpasang (build dari rilis yang sama), WiFi rumah biasa, opsional hotspot HP, opsional WiFi tamu untuk uji negatif.

## A. Prasyarat

- [ ] Kedua perangkat memakai versi yang sama (Pengaturan/rilis menunjukkan v0.3.0+).
- [ ] Jam kedua perangkat akurat (waktu otomatis aktif).
- [ ] Buat data uji: 2 pengingat, 1 preset kustom, 1 item brankas di PC; 1 pengingat berbeda di HP.

## B. Pairing

| # | Skenario | Hasil yang diharapkan | Hasil |
| :-: | :--- | :--- | :-: |
| B1 | PC host (tanpa menyalakan kamera), HP join; izinkan kamera di HP; HP memindai QR langkah 1 | HP menampilkan balasan langkah 2 (kode ±120 karakter); PC tidak meminta kamera | [ ] |
| B2 | Salin kode balasan di HP, tempel di PC lalu **Pakai kode ini** (tanpa webcam) | Kedua layar menampilkan 6 digit yang sama; ini membuktikan mDNS dari PC terselesaikan di LAN | [ ] |
| B2b | Ulangi B2 tetapi tunggu 2-3 menit sebelum menempel balasan | Tetap tersambung (jendela 10 menit); setelah 10 menit muncul pesan kedaluwarsa | [ ] |
| B2c | Di PC tekan **Nyalakan kamera** pada laptop dengan 2 kamera | Daftar **Kamera** muncul, berganti kamera tanpa menutup halaman | [ ] |
| B3 | Kebalikan: HP host, PC join | Sama seperti B1–B2 | [ ] |
| B4 | Tolak izin kamera di HP, gunakan tempel kode | Alur tetap bisa diselesaikan, atau pesan jelas bila koneksi gagal | [ ] |
| B5 | Tolak izin kamera di PC (WebView2) | Idem B4 | [ ] |
| B6 | Kode palsu / kode lama / kode terpotong | Pesan "Kode tidak valid", tidak ada crash | [ ] |
| B7 | Hotspot HP sebagai jaringan bersama | Koneksi terbentuk (catat) | [ ] |
| B8 | WiFi tamu / klien terisolasi | Pesan galat koneksi yang jelas, tidak menggantung selamanya | [ ] |
| B9 | VPN aktif di PC | Catat perilaku (gagal/berhasil) | [ ] |

## C. Data

| # | Skenario | Hasil yang diharapkan | Hasil |
| :-: | :--- | :--- | :-: |
| C1 | Sinkron Pengingat | Kedua perangkat punya 3 pengingat; "Muat ulang aplikasi" menampilkannya | [ ] |
| C2 | Hapus 1 pengingat di PC, sinkron | Terhapus di HP | [ ] |
| C3 | Ubah pengingat yang sama di dua sisi (HP lebih baru) | Versi HP menang di kedua sisi | [ ] |
| C4 | Sinkron Preset & pengaturan | Preset kustom muncul di HP; bahasa/tema HP tidak berubah | [ ] |
| C5 | Brankas: HP belum punya brankas | HP mengadopsi; terbuka dengan password master PC | [ ] |
| C6 | Brankas: kedua sisi punya brankas berbeda | Laporan konflik; tidak ada yang ditimpa | [ ] |
| C7 | Ganti password di PC, sinkron, buka di HP dengan password baru | Terbuka | [ ] |
| C8 | Kunci cepat (sidik jari/Windows Hello) sesudah adopsi | Perlu didaftarkan ulang; tidak ikut tersinkron | [ ] |
| C9 | Riwayat: aktifkan, 3 hasil kecil | Muncul di perangkat lain | [ ] |
| C10 | Riwayat: 1 berkas >25 MB | Dilewati, laporan menunjukkan dilewati | [ ] |
| C11 | Riwayat: total besar (±200 MB) | Selesai atau gagal dengan pesan jelas; catat waktu dan memori | [ ] |
| C12 | Sinkron kedua kali tanpa perubahan | "Tidak ada yang berubah" | [ ] |

## D. Ketahanan

- [ ] D1 Matikan WiFi di tengah sesi: pesan "Perangkat lain terputus", tidak ada data setengah jadi.
- [ ] D2 Tutup aplikasi di satu sisi saat transfer: sisi lain keluar dengan pesan, data lokal utuh.
- [ ] D3 Tekan Batal di layar kode 6 digit: sesi tertutup, kamera mati.
- [ ] D4 Kamera dilepas dan lampu kamera mati setelah sesi selesai (privasi).
- [ ] D5 Android: layar mati/aplikasi ke latar belakang saat menunggu: perilaku saat kembali ke aplikasi.
- [ ] D6 Brankas terbuka saat membuka /sync: dikunci atau sync tetap aman (tidak ada plaintext di jaringan).

## E. Keamanan (manual)

- [ ] E1 Pindai QR langkah 1 dari perangkat ketiga: 6 digit tidak cocok / sesi gagal.
- [ ] E2 Setelah sesi, kode langkah 1 lama tidak bisa dipakai ulang.
- [ ] E3 Pantau lalu lintas jaringan (Wireshark/`adb`): tidak ada permintaan keluar ke internet selama sinkron; tidak ada plaintext brankas.

## F. Pelaporan

Catat per baris yang gagal: perangkat, OS/versi, versi aplikasi, jaringan, galat tampil, dan langkah ulang. Perbarui bagian "Belum diverifikasi" di [`../releases/v0.3.0.md`](../releases/v0.3.0.md) dan [`../WORKLOG.md`](../WORKLOG.md) setelah semua baris dijalankan.
