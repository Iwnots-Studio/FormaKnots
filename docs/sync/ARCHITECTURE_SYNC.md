# Arsitektur: Sinkronisasi Antar-Perangkat (langsung, tanpa server) — FormaKnot

> Status: **Accepted** · Tanggal: 2026-12-07 · Cakupan: `frontend/` (+ izin kamera di `apps/mobile/`). Backend Python **tidak** disentuh.
> Keputusan produk: transport **langsung antar-perangkat lewat WiFi dengan pairing QR**; cakupan **Brankas, Pengingat, Preset/Pengaturan, Riwayat**.

## 0. Ringkasan

- Dua perangkat dipasangkan dengan **kode QR** (dua langkah, tanpa server). Setelah terhubung, data bertukar lewat **WebRTC DataChannel** di jaringan lokal. Tidak ada server sinyal, TURN, atau cloud milik kita.
- Setiap pesan dibungkus lagi dengan **AES-256-GCM** memakai kunci dari rahasia pairing (di dalam QR). DTLS bawaan WebRTC adalah lapis pertama, kunci aplikasi adalah lapis kedua.
- Model sinkronisasi: **state-based, last-writer-wins per item + tombstone**. Kedua sisi bertukar *manifest* (id, waktu, ukuran), lalu masing-masing meminta item yang lebih baru di sisi lain.
- **Brankas disinkronkan sebagai ciphertext.** Kunci brankas (VK) tidak pernah keluar dari worker, plaintext tidak pernah lewat kanal sinkron. Perangkat baru "mengadopsi" brankas perangkat lama (header + record), lalu dibuka dengan password master yang sama.
- Aturan lama "data Brankas tidak pernah masuk jaringan" **dilonggarkan secara terbatas**: ciphertext brankas boleh lewat kanal pairing langsung dua perangkat milik pengguna di jaringan lokal. Tetap dilarang: FastAPI worker, server mana pun, CDN, dan plaintext brankas.

## 1. Mengapa bukan opsi lain

| Opsi | Putusan | Alasan |
| :--- | :-: | :--- |
| Server relay IWNOTS | Ditolak | Perlu akun, hosting, operasional; memperbesar permukaan serangan. |
| Folder cloud pilihan pengguna | Ditolak (pilihan pengguna) | Sederhana, tapi pengguna memilih jalur langsung. File `.fkvault` tetap bisa dipakai manual sebagai cadangan. |
| **WebRTC + QR (dipilih)** | **Dipilih** | Tanpa server; satu kode untuk Tauri dan Capacitor; DTLS bawaan. |
| Server TCP/HTTP di desktop (Rust/sidecar) | Ditolak | Butuh kode native baru dan melewati sidecar FastAPI (dilarang untuk data brankas). |

## 2. Alur pairing (tanpa server)

```
Perangkat A (tuan rumah)                         Perangkat B (penyambung)
1. Buat RTCPeerConnection + DataChannel
2. Kumpulkan ICE (non-trickle) → SDP offer
3. Buat rahasia pairing S (32 byte acak)
4. Tampilkan QR #1 = {v, offer(SDP, terkompresi), S, salt}
                                                 5. Pindai QR #1
                                                 6. setRemoteDescription(offer), buat answer (ICE selesai)
                                                 7. Tampilkan QR #2 = {v, answer, HMAC(S, answer)}
8. Pindai QR #2, cek HMAC, setRemoteDescription
9. DataChannel terbuka → kedua sisi menurunkan kunci sesi dari S
10. Kedua layar menampilkan kode 6 digit (HKDF dari S); pengguna memastikan sama
```

- QR #1 membawa SDP, yang memuat **fingerprint sertifikat DTLS**. Karena QR dipindai langsung secara fisik, penyerang di jaringan tidak bisa menyisipkan fingerprint lain tanpa menukar QR itu sendiri.
- HMAC pada QR #2 membuktikan penjawab memegang S, bukan sekadar orang yang bisa mengirim answer.
- **Cadangan tanpa kamera:** kode yang sama berupa teks (salin/tempel). Peringatkan pengguna: kode teks memuat S, kirim hanya lewat kanal yang ia percaya.
- SDP dikompresi (`deflate-raw`) lalu base64url agar muat dalam satu QR (±700 karakter dalam uji; QR dirender 480 px dan terbaca balik oleh jsQR). SDP hanya memakai kandidat host (`iceServers: []`: nol permintaan keluar). **Diganti oleh addendum 5 (FK3/FK4) lalu addendum 6 (FK5/FK6, 2026-12-07)**; format FK1/FK2 tetap dapat dibaca.
- **Kamera & mDNS:** Chromium menyamarkan alamat lokal sebagai nama `*.local` kecuali halaman sedang memegang akses kamera. *(Diubah oleh addendum 5: kamera kini sesuai permintaan; perangkat yang hanya menampilkan QR tidak membukanya.)*

## 3. Kanal aman (lapis aplikasi)

- `K_a2b`, `K_b2a` = HKDF-SHA256(S, salt = 16 byte acak dari QR #1, info = `fks1|a2b` / `fks1|b2a`).
- Setiap frame: `AES-256-GCM(key, iv = 0x00000000 ‖ counter64, aad = tipe frame)`. Counter naik monoton per arah; frame dengan counter ≤ terakhir ditolak (anti-replay), tag gagal = sesi diputus.
- Satu pesan di kabel dibatasi 16 KiB (ukuran yang disepakati semua implementasi WebRTC). Frame logis yang lebih besar (manifest panjang, item) dipecah menjadi fragmen ber-flag di `secureChannel` dan dirakit ulang (batas 32 MiB).
- Rahasia S hanya hidup di memori selama sesi, tidak disimpan.

## 4. Protokol

Pesan kontrol berupa JSON kecil, data item berupa chunk biner.

1. `HELLO {v:1, device, domains[]}`: kedua sisi mengirim; domain yang dipakai = irisan, dan hanya yang diaktifkan pengguna.
2. Per domain: `MANIFEST {domain, entries:[{id, ts, del?, size?}]}`.
3. Setiap sisi menghitung `want` (id yang di sisi lain lebih baru), lalu `WANT {domain, ids}`.
4. Pengirim membalas `ITEM {domain, id, ts, del, size, sha256}` + chunk + akhir; penerima memeriksa sha256, lalu `apply`.
5. `DONE {domain, applied, skipped}` → ringkasan laporan di UI. Sesi ditutup.

Penggabungan (`decide`): bandingkan `ts` (ISO); tombstone vs item hidup dengan `ts` sama → tombstone menang; `ts` sama dan keduanya hidup → dianggap identik.

## 5. Cakupan data per domain

| Domain | ID item | `ts` | Payload | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| **Brankas** | id record + `~header` | `updatedAt` record / header | `EncryptedRecord` / header (tanpa `quick`) | Ciphertext murni. Brankas harus terkunci (halaman /sync tidak memuat sesi brankas). Hanya Windows/Android. |
| **Pengingat** | id pengingat | `updatedAt` | JSON | Tidak terenkripsi (sama seperti di penyimpanan lokal). Perlu muat ulang aplikasi setelahnya. |
| **Preset & pengaturan** | `preset:<id>` per preset kustom, dan `prefs:reminders` | `createdAt` preset; cap waktu `formaknot_reminder_prefs_ts` untuk preferensi | JSON | Hanya daftar putih; bahasa/tema/token worker **tidak** ikut. |
| **Riwayat** | id riwayat | `createdAt` | metadata + blob | Tidak terenkripsi dan bisa besar: **mati secara bawaan**, batas 25 MB per item, tampilkan total sebelum jalan. Ekspor sensitif memang tidak masuk riwayat. |

### Tombstone

Pengingat, preset, dan riwayat belum punya penanda hapus. Ditambah DB kecil `formaknot_sync` (`tombstones`: `domain:id → deletedAt`, disimpan 180 hari). Jalur hapus yang ada mencatatnya. Item hidup dengan `ts` lebih baru dari tombstone menang (item dibuat ulang).

### Identitas brankas

Brankas dikenali lewat `header.createdAt` (stabil: tidak berubah saat ganti password/Recovery Key).

- `header.updatedAt` adalah cap waktu bagian header yang *dibagikan* (wrap/KDF). Mendaftar atau mencabut quick unlock (lokal per perangkat) **tidak** menaikkannya, supaya perubahan lokal tidak pernah terlihat lebih baru daripada ganti password di perangkat lain (ditemukan lewat tes).
- Lokal belum punya brankas → **adopsi** header + record dari lawan.
- Sama-sama punya, `createdAt` sama → gabung record (LWW), header LWW menurut `updatedAt`; blok `quick` lokal dipertahankan.
- Sama-sama punya, `createdAt` beda → **konflik**: domain brankas dilewati dan dilaporkan; jalur resmi adalah impor cadangan (`.fkvault`) yang sudah ada, karena menggabungkan dua VK berbeda butuh password masing-masing.

## 6. Model ancaman

**Dilindungi:**
- Penyadap di WiFi yang sama → DTLS + AES-GCM aplikasi; isi brankas tetap ciphertext.
- Perangkat lain di WiFi mencoba ikut → butuh S dari QR yang dipindai langsung.
- Replay/modifikasi frame → counter + tag GCM; item diverifikasi sha256.
- Plaintext brankas bocor ke main thread/jaringan → tidak pernah dibuat, karena hanya ciphertext yang dipindahkan.

**Di luar cakupan / keterbatasan jujur:**
- Orang yang memotret QR #1 (memuat S) lalu berada di jaringan yang sama sebelum sesi selesai. Mitigasi: kode 6 digit dicocokkan, QR hanya valid untuk satu sesi, ditutup saat selesai.
- Pengingat dan riwayat tidak terenkripsi di penyimpanan lokal maupun di kanal (selain lapis transport).
- WiFi yang mengisolasi klien (AP isolation, WiFi tamu) memblokir koneksi langsung. Tanpa TURN tidak ada jalur cadangan; gunakan cadangan `.fkvault` manual.
- Alamat lokal pada ICE bisa disamarkan Chromium dengan mDNS (`*.local`). Bila resolusi mDNS gagal di jaringan tertentu, koneksi gagal dan UI menyarankan jaringan lain atau cadangan manual.
- **Belum diuji di perangkat nyata** (Windows/Android WebView, kamera, WiFi rumah/kantor). Yang sudah diuji: protokol (in-memory), WebRTC DataChannel asli antar dua konteks Chrome (`e2e/sync.spec.ts`), dan QR bolak-balik lewat jsQR.
- Setelah ganti password di perangkat A lalu sinkron, quick unlock di perangkat B tetap berlaku (VK sama, terikat biometrik perangkat); cabut manual dari Pengaturan Brankas bila perlu.

## 6a. Keputusan: pelonggaran aturan keamanan (ADR-005)

Aturan proyek lama: *"data brankas tidak pernah masuk jaringan"*. Diubah menjadi:

> Plaintext dan kunci brankas tidak pernah meninggalkan worker brankas. **Ciphertext** brankas (header + record terenkripsi) boleh dipindahkan hanya lewat kanal sinkron langsung dua perangkat milik pengguna, yang dipasangkan fisik lewat QR, dibungkus DTLS + AES-GCM aplikasi. Tetap terlarang: worker FastAPI, server mana pun, CDN, dan relay pihak ketiga.

Konsekuensi yang diterima: salinan ciphertext ada di perangkat kedua (sama seperti cadangan `.fkvault`); keamanan tetap bertumpu pada password master + Recovery Key. Tes `never puts plaintext on the wire` memeriksa byte kabel; `noNetwork.test.ts` tetap melarang API jaringan di `lib/vault/`.

## 7. Batasan platform

- **Windows (Tauri/WebView2)** dan **Android (Capacitor WebView)**: WebRTC DataChannel tersedia. Kamera lewat `getUserMedia` (Android perlu izin `CAMERA`).
- **Web (ter-host)**: sinkronisasi tidak ditawarkan untuk Brankas (ADR-004); domain lain bisa dipakai.
- CSP Tauri tidak membatasi WebRTC; `media-src blob:` sudah cukup untuk pratinjau kamera.

## 8. Struktur kode

```
frontend/src/lib/sync/
  types.ts  merge.ts  tombstones.ts  secureChannel.ts  protocol.ts  signaling.ts  webrtc.ts  camera.ts  session.ts  copy.ts  testing.ts
  adapters/{vault,reminders,settings,history}.ts
frontend/src/components/sync/   SyncApp.tsx  SyncScope.tsx  SyncReportView.tsx  QrCode.tsx  QrScanner.tsx
frontend/src/app/sync/page.tsx
```

Pemisahan: `protocol.ts` murni TypeScript di atas antarmuka `Transport` sehingga diuji dengan kanal in-memory tanpa WebRTC.

## 9. Pengujian

Panduan lengkap: [`PANDUAN_PENGEMBANG.md`](./PANDUAN_PENGEMBANG.md). Skenario uji perangkat nyata (belum dijalankan): [`CHECKLIST_UJI_PERANGKAT.md`](./CHECKLIST_UJI_PERANGKAT.md).


- Unit: `decide`, tombstone, secureChannel (tamper, replay), signaling (HMAC salah ditolak, kompresi bolak-balik).
- Integrasi: dua sesi + adapter in-memory (campur, hapus, konflik, chunk besar); adapter brankas dengan `IdbVaultRepository` (adopsi, gabung, konflik).
- Browser: dua halaman dalam satu browser membuktikan alur WebRTC + signaling; bukan pengganti uji di dua perangkat sungguhan.

## 5. Addendum 2026-12-07: pairing yang lebih ringan (tetap tanpa server)

**Latar:** uji pakai menemukan empat gangguan: kode terlalu panjang, jendela terlalu singkat, tidak ada pemilih kamera di desktop, dan alur dua arah yang menuntut memindai balik di laptop.

**Keputusan (D1-D4)**

| # | Keputusan | Alasan |
| :-: | :--- | :--- |
| D1 | (digantikan D5) Kode ringkas **FK3** (tawaran) dan **FK4** (balasan): hanya ICE ufrag/pwd, fingerprint DTLS SHA-256, dan hingga 6 kandidat host, dalam biner. SDP standar dibangun ulang di sisi pembaca. Tawaran ±170 karakter, balasan ±120 (sebelumnya ±600 dan ±570). Deflate tidak membantu karena isinya acak. FK1/FK2 tetap dapat dibaca; SDP tanpa fingerprint jatuh balik ke FK1/FK2. | QR lebih jarang dan lebih mudah terbaca; balasan cukup pendek untuk disalin/ditempel. |
| D2 | (digantikan D5) MAC balasan: `HMAC-SHA256(S, "fks3|reply|" + body)` dipotong 80 bit, dibandingkan *constant-time*. | Satu percobaan per tawaran dalam jendela 10 menit; 2^-80 cukup. Pembaca juga menolak byte sisa, panjang di luar batas, dan karakter kredensial non-cetak (mencegah penyisipan baris SDP). |
| D3 | (jendela diubah jadi 30 menit oleh D7) Jendela pairing 10 menit (`PAIRING_WINDOW_MS`) untuk seluruh pertukaran manual, kode galat `expired` terpisah. Kegagalan jaringan sungguhan tetap cepat lewat status ICE `failed`. Sebelumnya 30 detik dihitung sejak QR pertama dibuat. | Pertukaran manual membutuhkan waktu. |
| D4 | Kamera hanya sesuai permintaan: perangkat yang menampilkan QR tidak membukanya; HP yang memindai membukanya otomatis; laptop punya tombol, daftar pemilih kamera (`facingMode` hanya `ideal`, `deviceId` eksak saat dipilih). Timeout menunggu izin 60 dtk, tidak memblokir tempel-kode. | Laptop tanpa kamera/webcam kurang praktis untuk memindai layar HP. |

**Ditolak:** (a) server relay sinyal: melanggar "tanpa server" dan butuh host eksternal di CSP; (b) desktop sebagai penerima LAN (port lokal, firewall, cleartext Android): besar dan tidak dapat diuji penuh di sini. Karena itu alur satu-scan sejati ala WhatsApp Desktop **tidak** dicapai: balasan HP tetap harus sampai ke desktop (tempel/ketik, atau webcam). Yang berkurang: tidak ada lagi keharusan memindai di laptop.

**Risiko yang diketahui:** tanpa kamera, perangkat penampil QR mengiklankan nama mDNS (`*.local`). Terukur di Chromium: kode tawaran berisi satu kandidat mDNS. Antar dua konteks Chrome pada satu mesin sambungan terbentuk; di LAN nyata bergantung pada HP yang memegang kamera (alamat IP asli). Dua laptop tanpa kamera belum teruji; solusi: nyalakan kamera di salah satunya.

---

## Addendum 6 — Kode lebih pendek (FK5/FK6) dan jendela 30 menit (2026-12-07)

**Latar:** kode FK3 (±170 karakter) masih dianggap terlalu panjang; diminta setara kode OTP 6-8 digit. Di HP, jendela 10 menit habis karena berpindah aplikasi (menyalin kode, membuka aplikasi lain) ikut dihitung; pesan "kode kedaluwarsa" muncul.

**Batas yang tidak bisa dilewati tanpa server:** kode 6-8 digit hanya ±20-27 bit. Sidik jari DTLS saja 256 bit, dan alamat lawan (IP+port) harus sampai ke sisi yang lain. Kode sependek OTP hanya mungkin bila sebuah server (relay sinyal) menyimpan tawaran/balasan dan kode itu cuma kunci pencarian. Opsi relay ditawarkan dan **ditolak** (tetap tanpa server), jadi ukuran yang dikejar adalah yang sependek mungkin tanpa server.

**Keputusan (D5-D8)**

| # | Keputusan | Alasan |
| :-: | :--- | :--- |
| D5 | **FK5** (tawaran) = `b64u(secret(16) \| body)`; **FK6** (balasan) = `b64u(body \| tag(8))`, `tag = HMAC(secret, "fks5|reply|" + body)[0..8]`. Terukur di Chromium nyata: tawaran **95** karakter, balasan **84** (sebelumnya ±170 / ±120). Rahasia 16 byte (128 bit, cukup untuk satu kali pakai); salt AES-GCM diturunkan dari rahasia (`deriveSalt`), tidak lagi dikirim. Tag 64 bit: satu percobaan per tawaran dalam jendela 30 menit. | Setiap byte yang dibuang memendekkan kode; 64 bit cukup untuk satu percobaan. |
| D6 | **Kredensial ICE diturunkan dari rahasia** (HKDF/HMAC, label berbeda untuk tuan rumah dan penyambung; ufrag 8 karakter, pwd 24 karakter) dan dipasang dengan mengubah SDP lokal sebelum `setLocalDescription`. Kode hanya memuat bendera "diturunkan", sehingga ufrag/pwd (±30 karakter) tidak ikut dikirim. Setelah `setLocalDescription`, kode memeriksa bahwa browser benar-benar memakainya; bila tidak, koneksi dibuat ulang dan kredensial dikirim eksplisit (bendera bit2 = 0). | Memotong ±30-35 karakter per kode tanpa menurunkan keamanan: pwd ICE bukan rahasia kriptografis utama (kanal aplikasi AES-GCM dari rahasia tetap dipakai di atas DTLS). |
| D7 | Jendela pairing **30 menit** (`PAIRING_WINDOW_MS`). | Pindah aplikasi di HP memakan waktu; 30 menit masih satu sesi pairing, dan kode tetap satu kali pakai. |
| D8 | Pemangkasan kandidat: IPv4 yang bisa dipakai (maks. 6), kalau tidak ada mDNS (maks. 2), kalau tidak ada IPv6 (maks. 2). Loopback, link-local, dan alamat tidak ditentukan dibuang. | Kandidat mDNS/IPv6 berlebih ±20 byte per kandidat dan jarang membantu bila IPv4 ada. |

**Kompatibilitas:** FK1/FK2 tetap terbaca. Balasan untuk tawaran FK1 dari perangkat v0.3.0 dibuat sebagai FK2 (tuan rumah lama tidak bisa membaca FK6). Sebaliknya, perangkat v0.3.0 **tidak** bisa membaca FK5/FK6 dan FK3/FK4: pasangan HP v0.3.0 dengan versi baru perlu memperbarui keduanya. FK3/FK4 hanya ada di cabang pengembangan dan tidak dibaca lagi.

**Belum diverifikasi:** pengubahan SDP untuk kredensial pada Android WebView, WebKit (iOS), dan Firefox (pemeriksaan pasca-pasang dan jalur jatuh-balik ada, tetapi belum dijalankan di sana); pairing di HP dan PC nyata dengan jendela 30 menit.
