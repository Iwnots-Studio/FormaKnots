# Sinkronisasi antar perangkat — Dokumentasi

Fitur **Sinkron** (`/sync`) menyamakan data FormaKnot di dua perangkat milikmu **langsung lewat WiFi** (WebRTC), dipasangkan dengan kode QR. Tanpa akun, tanpa server, tanpa cloud.

> Status per 2026-12-07 (v0.3.0): **fitur selesai dan teruji otomatis** (protokol, kanal aman, WebRTC asli antar dua konteks Chrome, QR bolak-balik). **Belum diuji di perangkat Windows/Android sungguhan** (izin kamera di WebView2/Capacitor, WiFi nyata). Checklist uji perangkat nyata: [CHECKLIST_UJI_PERANGKAT.md](./CHECKLIST_UJI_PERANGKAT.md).

## Peta dokumen

| Dokumen | Untuk siapa | Isi |
| :--- | :--- | :--- |
| [PANDUAN_PENGGUNA.md](./PANDUAN_PENGGUNA.md) | Pengguna akhir | Langkah pairing, apa yang disinkronkan, aturan penggabungan, contoh skenario |
| [KEAMANAN.md](./KEAMANAN.md) | Pengguna & auditor | Lapisan enkripsi, apa yang dilindungi dan **yang tidak**, risiko yang diketahui |
| [PANDUAN_PENGEMBANG.md](./PANDUAN_PENGEMBANG.md) | Pengembang | Struktur kode, protokol, format data, cara menambah jenis data, pengujian |
| [FAQ_TROUBLESHOOTING.md](./FAQ_TROUBLESHOOTING.md) | Semua | Pertanyaan umum dan perbaikan masalah koneksi |
| [CHECKLIST_UJI_PERANGKAT.md](./CHECKLIST_UJI_PERANGKAT.md) | Penguji/rilis | Skenario uji manual di Windows + Android yang belum pernah dijalankan |
| [ARCHITECTURE_SYNC.md](./ARCHITECTURE_SYNC.md) | Pengembang/auditor | Dokumen desain asli: opsi yang ditolak, protokol, model ancaman, ADR-005 |

## Ringkasan

- **Pairing dua langkah dengan QR.** Perangkat pertama menampilkan QR, perangkat kedua memindainya lalu menampilkan QR balasan, perangkat pertama memindai balasan itu. Kedua layar menampilkan angka 6 digit yang harus sama.
- **Yang disinkronkan** (kamu pilih): Brankas (tetap terenkripsi), Pengingat, Preset & pengaturan, Riwayat konversi (mati bawaan).
- **Penggabungan:** perubahan terbaru menang per item; penghapusan ikut terbawa.
- **Enkripsi dua lapis:** DTLS bawaan WebRTC + AES-256-GCM aplikasi dengan kunci dari rahasia di dalam QR.
- **Tanpa server:** `iceServers` kosong, tidak ada STUN/TURN, tidak ada permintaan keluar.

## Platform

| Platform | Sinkron | Catatan |
| :--- | :--- | :--- |
| Windows (Tauri) | Ya | Termasuk Brankas |
| Android (Capacitor) | Ya | Perlu izin kamera untuk memindai QR (opsional, ada alur tempel kode); termasuk Brankas |
| Web & PWA | Sebagian | Pengingat, preset/pengaturan, riwayat. **Brankas tidak ditawarkan** (ADR-004) |
| iOS, macOS, Linux | Belum diuji | Kode yang sama, tetapi belum diverifikasi |

## Belum ada (jangan diandalkan)

- Perangkat ketiga otomatis atau sinkron latar belakang: sinkronisasi selalu dijalankan manual, berpasangan.
- Jalur cadangan jika WiFi mengisolasi perangkat (tidak ada TURN): gunakan ekspor/impor `.fkvault` untuk Brankas.
- Penggabungan dua brankas yang berbeda: dilaporkan sebagai konflik, tidak ada yang ditimpa.
- Verifikasi di perangkat nyata (lihat checklist).

## Tautan terkait

- [`../vault/README.md`](../vault/README.md) — Brankas (dan alasan hanya Windows/Android)
- [`../reminders/README.md`](../reminders/README.md) — Pengingat
- [`../ARCHITECTURE_VAULT_REMINDERS.md`](../ARCHITECTURE_VAULT_REMINDERS.md) — ADR-004 dan penunjuk ke ADR-005
- [`../releases/v0.3.0.md`](../releases/v0.3.0.md) — catatan rilis
