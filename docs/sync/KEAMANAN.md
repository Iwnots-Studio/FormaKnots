# Keamanan Sinkronisasi

Dokumen ini menjelaskan apa yang dilindungi sinkronisasi antar perangkat, dan yang **tidak**. Desain lengkap dan alasan keputusan: [ARCHITECTURE_SYNC.md](./ARCHITECTURE_SYNC.md).

> **Peringatan jujur:** fitur ini belum diaudit pihak independen dan belum diuji di perangkat Windows/Android sungguhan. Jangan menganggapnya setara produk sinkron yang sudah diaudit.

## Lapisan perlindungan

| Lapis | Mekanisme | Melindungi dari |
| :--- | :--- | :--- |
| 1. Pairing fisik | Kode QR dipindai langsung dari layar ke kamera. Berisi rahasia pairing 32 byte (`S`) dan fingerprint DTLS | Perangkat asing di WiFi yang sama ikut menyambung |
| 2. Otentikasi balasan | QR kedua berisi `HMAC(S, "fks1\|answer\|" + SDP)` | Pihak yang tidak memegang `S` mengirim answer palsu |
| 3. DTLS WebRTC | Enkripsi bawaan DataChannel | Penyadapan di jaringan |
| 4. AES-256-GCM aplikasi | Kunci per arah dari HKDF-SHA256(`S`, salt, `fks1\|a2b` / `fks1\|b2a`); nonce = 4 byte nol + counter 64-bit; AAD `fks1\|frame` | Penyadapan jika DTLS salah dikonfigurasi, modifikasi frame |
| 5. Anti-replay | Counter wajib naik ketat; frame lama atau duplikat memutus sesi | Pengulangan frame |
| 6. Integritas item | SHA-256 per item diperiksa sebelum diterapkan; item yang tidak diminta ditolak; batas ukuran | Item rusak atau disusupkan |
| 7. Kode cocok 6 digit | HKDF dari `S` (`fks1\|confirm`) ditampilkan di kedua layar | Salah pasang / man-in-the-middle |

`S` hanya hidup di memori selama sesi dan tidak disimpan.

## Yang tidak pernah keluar dari perangkat

- **Plaintext dan kunci Brankas.** Hanya *ciphertext* (header tanpa blok `quick` + record terenkripsi) yang berpindah. Kunci brankas tidak pernah meninggalkan worker brankas, dan halaman Sinkron tidak memuat sesi brankas. Tes `never puts plaintext on the wire` memeriksa byte di kabel.
- **Blok `quick` (kunci cepat sidik jari/Windows Hello).** Dibuang dari header sebelum dikirim, dan blok lokal dipertahankan saat header lawan diterapkan.
- **Token worker, bahasa, tema, sakelar notifikasi sistem.**
- Tidak ada permintaan ke server mana pun: `iceServers: []` (tanpa STUN/TURN), tidak ada server sinyal.

## ADR-005: pelonggaran aturan "brankas tidak menyentuh jaringan"

Aturan proyek lama melarang data brankas masuk jaringan. Sekarang: *ciphertext* brankas boleh berpindah **hanya** lewat kanal langsung dua perangkat milik pengguna yang dipasangkan fisik lewat QR. Tetap dilarang: worker FastAPI, server mana pun, CDN, relay pihak ketiga, plaintext, dan kunci. Konsekuensi yang diterima: ada salinan ciphertext di perangkat kedua, sama seperti file cadangan `.fkvault`; keamanan tetap bertumpu pada password master dan Recovery Key.

## Risiko yang diketahui dan keterbatasan

| Risiko | Penjelasan | Mitigasi |
| :--- | :--- | :--- |
| Foto QR langkah 1 | QR memuat `S`. Orang yang memotretnya dan berada di jaringan yang sama sebelum sesi selesai bisa mencoba menyambung | Cocokkan angka 6 digit, jangan bagikan foto/kode, sesi satu kali pakai, tutup sesi setelah selesai |
| Kode teks dikirim lewat chat | Kode teks sama sensitifnya dengan QR | Kirim hanya lewat kanal yang kamu percaya; hindari grup/publik |
| Pengingat dan riwayat tidak terenkripsi | Tidak dienkripsi di penyimpanan lokal; di kabel hanya dilindungi lapis transport | Jangan menaruh rahasia di pengingat; riwayat mati bawaan |
| Salinan ciphertext brankas di perangkat kedua | Perangkat kedua yang hilang membawa salinan ciphertext | Password master kuat; perangkat dikunci; cabut perangkat dengan mengganti password |
| Quick unlock tetap valid setelah ganti password di perangkat lain | Kunci brankas (VK) sama, kunci cepat terikat biometrik perangkat | Cabut kunci cepat di perangkat itu dari Pengaturan Brankas |
| Cap waktu dan LWW | Perubahan "terbaru" ditentukan jam perangkat; jam yang salah bisa memenangkan versi lama | Aktifkan waktu otomatis |
| Tombstone 180 hari | Perangkat yang lama tidak disinkronkan dapat menghidupkan kembali item yang sudah dihapus | Sinkronkan rutin |
| Konflik brankas berbeda | Tidak ada penggabungan otomatis | Impor `.fkvault` (butuh password masing-masing) |
| mDNS / client isolation | Koneksi bisa gagal di jaringan yang menyamarkan IP lokal atau mengisolasi klien | Gagal tertutup (tidak ada jalur cadangan lewat server); pakai WiFi/hotspot lain atau cadangan manual |
| Belum diaudit & belum diuji di perangkat nyata | Hanya diuji otomatis | Lihat [CHECKLIST_UJI_PERANGKAT.md](./CHECKLIST_UJI_PERANGKAT.md) |

## Perilaku gagal

- Tag GCM salah, counter mundur, hash item tidak cocok, atau frame berlebihan: sesi **diputus** dan UI melaporkan "Data gagal diverifikasi, sinkronisasi dihentikan". Tidak ada perubahan rusak yang disimpan.
- Item yang tidak diminta dan item di atas batas ukuran ditolak. Batas: riwayat 25 MB per item, frame logis 32 MiB, kode pairing 12.000 karakter.
- Versi protokol berbeda: ditolak dengan pesan versi.
- Brankas berbeda: dilewati, tidak ada yang ditimpa.

## Melaporkan masalah keamanan

Jangan membuka issue publik untuk kerentanan. Hubungi pengelola repositori (Iwnots Studio) secara privat.
