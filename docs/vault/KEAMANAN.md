# Keamanan Brankas

Dokumen ini menjelaskan cara kerja dan batas perlindungan. Desain lengkap dan alasan keputusan ada di [`../ARCHITECTURE_VAULT_REMINDERS.md`](../ARCHITECTURE_VAULT_REMINDERS.md).

## 1. Prinsip

- **Zero-knowledge, lokal saja.** Tidak ada server, akun, atau sinkronisasi. Kode di `lib/vault/**` dan `components/vault/**` tidak memuat pemanggilan `fetch`/`XMLHttpRequest`/`sendBeacon` (diperiksa manual; uji e2e juga memverifikasi tidak ada request keluar), dan data tidak pernah menyentuh sidecar FastAPI. Belum ada test otomatis khusus untuk larangan ini.
- **Kunci hanya di worker.** Seluruh kripto berjalan di Dedicated Web Worker (`vault.worker.ts`). UI tidak pernah memegang kunci; ia hanya menerima satu nilai yang sudah didekripsi saat reveal atau copy.
- **Mengunci = menghancurkan worker** (`worker.terminate()`), lalu state React dibersihkan.
- **Hanya runtime native.** Tauri dan Capacitor. Web ter-host/PWA tidak memuat worker brankas (ADR-004).

## 2. Hierarki kunci

```
Master password ─Argon2id(salt, m/t/p terkalibrasi)─► KEK ─AES-256-GCM unwrap─┐
Recovery Key (160 bit acak) ─HKDF-SHA256(recoverySalt)─► Recovery KEK ─unwrap─┤
                                                                              ▼
                                                              Vault Key (VK, 256 bit acak)
                                                                              │ HKDF-SHA256, info "fkv1|item|<id>"
                                                                              ▼
                                                         Kunci item ─AES-256-GCM─► record
```

| Komponen | Detail |
| :--- | :--- |
| KDF | Argon2id via `hash-wasm` (dibundel lokal). Default 64 MiB, t=3, p=1; saat membuat brankas parameter dikalibrasi dan memori diturunkan bila perangkat kehabisan memori. Batas minimum OWASP ditegakkan saat parameter dibaca dari file |
| Fallback KDF | PBKDF2-SHA256, 600.000 iterasi (batas 600.000–10.000.000), bila WASM tidak tersedia |
| Enkripsi | AES-256-GCM, IV 96-bit acak per operasi |
| AAD record | `fkv1|<id>|<rev>`: record tidak bisa ditukar antar item, dan nomor revisi tidak bisa dipalsukan. Mengembalikan satu record ke versi lamanya sendiri **tidak** terdeteksi |
| AAD pembungkus password | `fkv1|vk|password|<kdfTag>`: mengikat pembungkus ke parameter KDF-nya |
| Recovery Key | 160 bit acak, Base32 Crockford 8×4. Salt terpisah, jadi mengganti password tidak membatalkannya |
| Kunci di memori | `CryptoKey` non-extractable; buffer sementara di-`fill(0)` |
| Password | Dinormalisasi NFC; minimal 10 karakter |

Mengganti master password hanya membungkus ulang VK; record tidak berubah.

## 3. Apa yang ada di disk

IndexedDB `formaknot_vault` (terpisah dari `formaknot_local_history`), tiga store:

- `meta`: header (format, versi, parameter KDF, salt, dua pembungkus VK, tanggal)
- `items`: `{ id, rev, updatedAt, iv, ct }`. Lampiran (v0.4.1) adalah record di store yang sama dengan id `att_<uuid>`; isinya (nama berkas, jenis, byte) juga di dalam ciphertext, dengan kunci HKDF per record dan AAD `fkv1|id|rev` seperti item.
- `tombstones`: `{ id, deletedAt }`

**Plaintext hanya `id`, `rev`, `updatedAt`.** Judul, username, URL, penyedia, jenis item, tag, catatan, serta nama dan isi lampiran semuanya ada di dalam ciphertext. Yang terlihat dari luar: jumlah record `att_` dan ukuran ciphertext-nya, sehingga orang yang menyalin disk bisa memperkirakan ada berapa lampiran dan seberapa besar. Test *canary* memverifikasi bahwa rahasia uji tidak muncul sebagai plaintext di IndexedDB maupun localStorage.

File `.fkvault` berisi header + record + penanda hapus apa adanya; aman disimpan di mana saja, tetapi kekuatannya tetap sama dengan master password cadangan itu.

## 4. Model ancaman

### Dilindungi

| Ancaman | Perlindungan |
| :--- | :--- |
| Perangkat/backup dicuri atau disalin | Hanya ciphertext; serangan offline diperlambat Argon2id |
| Android cloud backup/adb | `allowBackup="false"`, `fullBackupContent="false"`, `data_extraction_rules.xml` mengecualikan semuanya |
| Tool yang memproses file tak tepercaya, atau dependensi terkompromi | VK hanya ada di worker, bukan di `window`; CSP Tauri membatasi sumber dan tujuan koneksi |
| Aset dari CDN yang bisa diganti | FFmpeg dan Tesseract kini dibundel lokal di `public/vendor/` (S2, S3) |
| Rahasia masuk riwayat | Ekspor plaintext tidak memanggil `addHistoryEntry`; ekspor butuh konfirmasi master password |
| Brankas terbuka tak sengaja | Kunci otomatis idle, latar belakang (60 detik), pindah halaman |
| Clipboard | Dihapus otomatis (default 30 detik) bila masih berisi nilai yang sama |
| Server ter-host mengirim JS lain | Brankas mati total di web |
| Lampiran berbahaya (HTML, SVG berskrip, berkas yang menyamar sebagai gambar) | Hanya byte yang terdeteksi sebagai PNG/JPEG/GIF/WebP/AVIF/BMP yang dirender di `<img>`. Berkas lain tidak pernah dibuka atau dijalankan, hanya bisa disimpan salinannya. Klaim tipe gambar tanpa byte cocok disimpan sebagai `application/octet-stream` |
| Lampiran terhapus tertinggal | Hapus lampiran atau item menulis tombstone dalam transaksi yang sama, dan tombstone ikut sinkronisasi |

### Tidak dilindungi (jujur ke pengguna)

- **Malware/keylogger** yang berjalan sebagai pengguna yang sama, atau OS yang sudah terkompromi.
- **Forensik memori saat brankas terbuka.** JavaScript tidak menjamin string terhapus dari memori; mitigasinya best-effort (didekripsi hanya saat diminta, buffer di-nolkan, worker dihancurkan saat kunci).
- **Lupa password dan kehilangan Recovery Key**: tidak ada jalan pulih.
- **Manipulasi data oleh pihak yang punya akses tulis ke disk**: perubahan isi record terdeteksi (GCM) dan item yang gagal diverifikasi disembunyikan dengan pemberitahuan jumlahnya, tetapi **penghapusan atau rollback seluruh record belum dideteksi**. Manifest integritas dijadwalkan v2.
- **Brute-force ringan atas password lemah**: Argon2id memperlambat, tetapi password pendek tetap rentan. Jeda setelah 5 kali salah hanya kenyamanan UI, bukan batas keamanan.
- **Salinan lampiran**: "Simpan salinan" menulis berkas **tidak terenkripsi** ke lokasi yang dipilih pengguna. Gambar dan berkas yang sedang dibuka ada di memori sebagai `Blob` plaintext; URL-nya dicabut saat ditutup atau saat brankas terkunci, tetapi JavaScript tidak menjamin memorinya langsung ditimpa.
- **Layar dan clipboard**: belum ada `FLAG_SECURE` dan penanda clipboard sensitif (M5). Perekaman layar dan aplikasi pembaca clipboard masih bisa melihat nilai yang sedang ditampilkan atau disalin.

## 5. Pengerasan yang sudah diterapkan

| Kode | Temuan | Status |
| :-: | :--- | :--- |
| S1 | CSP Tauri `null` | CSP dipasang di `tauri.conf.json`. **Belum diuji di `tauri dev` Windows** |
| S2 | FFmpeg core diunduh dari unpkg saat runtime | Dibundel lokal; `baseURL` mengikuti `NEXT_PUBLIC_FFMPEG_CORE_URL` bila diisi |
| S3 | Tesseract memakai CDN | Worker, core, dan data bahasa (eng, ind) dibundel lokal |
| S4 | Android `allowBackup` | Dimatikan |
| S5 | Hasil tool masuk riwayat plaintext | Ekspor brankas melewati riwayat |
| S6 | Token worker kustom di localStorage | Belum dipindah ke brankas |
| S7 | Web ter-host | Brankas dimatikan |

Efek samping CSP: Worker LAN kustom tidak bisa dipakai di desktop (`connect-src` hanya `127.0.0.1`); sidecar bawaan tetap berfungsi.

## 6. Dependensi terkait keamanan

`hash-wasm` 4.13.0 (Argon2id), `@zxcvbn-ts/core` 4.3.0 dan `language-common` 4.2.0 (meter kekuatan), WebCrypto bawaan platform untuk AES-GCM, HKDF, PBKDF2, dan HMAC. Semua versi dipin tepat dan dibundel lokal. Tinjau pembaruan secara manual dan jalankan `npm audit` sebelum rilis.

## 7. Melapor kerentanan

Jangan membuka issue publik berisi detail eksploit. Hubungi pemilik proyek (IWNOTS Studio) secara langsung.
