# Build dan Rilis (Windows & Android)

Melengkapi [`../SETUP.md`](../SETUP.md) dan [`../INSTALL.md`](../INSTALL.md) untuk hal yang berubah karena brankas.

## 1. Setup pertama (wajib setelah menarik perubahan ini)

```powershell
cd frontend
npm install
```

Script `postinstall` menjalankan `scripts/sync-vendor-assets.mjs` yang menyalin ke `frontend/public/vendor/`:

- `ffmpeg/core/` dari `@ffmpeg/core` (JS + WASM, sekitar 31 MB)
- `tesseract/` worker, core WASM, dan data bahasa `eng` + `ind` (sekitar 12 MB)

Folder ini di-gitignore dan dibuat ulang otomatis. `npm run dev` dan `npm run build` menjalankan sinkronisasi yang sama (`predev`, `prebuild`, `prebuild:native`). **Jika langkah ini dilewati, `npm run dev` berhenti dengan galat.**

Dependensi baru (versi dipin tepat): `hash-wasm`, `@zxcvbn-ts/core`, `@zxcvbn-ts/language-common`, `@ffmpeg/core`, `@tesseract.js-data/eng`, `@tesseract.js-data/ind`; dev: `fake-indexeddb`. `package-lock.json` sudah diregenerasi (sebelumnya tidak sinkron sehingga `npm ci` gagal).

Variabel lingkungan:

| Variabel | Fungsi |
| :--- | :--- |
| `NEXT_PUBLIC_VAULT_DEV=1` | Mengaktifkan brankas di web **hanya** pada `next dev`. Diabaikan di build produksi |
| `NEXT_PUBLIC_FFMPEG_CORE_URL` | Opsional: ganti lokasi FFmpeg core. Default lokal `/vendor/ffmpeg/core` |

## 2. Desktop (Windows, Tauri)

```powershell
cd apps/desktop
npm run dev          # tauri dev
npm run build        # tauri build
scripts\build-release.ps1 -Version "x.y.z"
```

### Verifikasi CSP (belum pernah diuji, lakukan sebelum rilis)

CSP baru ada di `apps/desktop/src-tauri/tauri.conf.json` (`default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval' blob:`; `worker-src 'self' blob:`; `connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:* blob: data:`; `object-src 'none'`). Dikembangkan di Linux tanpa Windows/Rust, jadi **belum diverifikasi di runtime Tauri**.

Langkah uji:

1. `npm run dev` di `apps/desktop`.
2. Jalankan minimal satu tool tiap kategori, `/studio`, dan `/pipeline` (FFmpeg dan OCR dalam mode Browser, dengan jaringan dimatikan).
3. Buka DevTools: konsol harus bebas pelanggaran CSP.
4. Di konsol jalankan `fetch("https://example.com")`: harus ditolak.
5. Buat brankas, simpan item, kunci, buka kembali.

Jika ada pelanggaran: perbaiki di `tauri.conf.json` (jangan menambah `'unsafe-inline'` ke `script-src`). Bila hash `style-src` bermasalah, `dangerousDisableAssetCspModification: ["style-src"]` sudah diset sebagai jalan keluar terbatas.

### Perilaku yang berubah di desktop

- Worker LAN kustom (`WorkerConnectionCard`) tidak bisa dipakai karena `connect-src` hanya mengizinkan `127.0.0.1`. Sidecar bawaan normal. Putuskan: sembunyikan opsi itu di desktop atau izinkan rentang privat secara eksplisit.
- Tautan situs di detail item mungkin tidak terbuka di Tauri; kemungkinan butuh `tauri-plugin-opener` (rencana M5).

## 3. Android (Capacitor)

```powershell
cd apps/mobile
npm run sync                         # build:native lalu cap sync
scripts\build-android.ps1            # build debug/APK
scripts\build-release.ps1 -Version "x.y.z"
```

Perubahan yang berlaku:

- `AndroidManifest.xml`: `allowBackup="false"`, `fullBackupContent="false"`, `dataExtractionRules="@xml/data_extraction_rules"`; berkas `res/xml/data_extraction_rules.xml` mengecualikan semuanya dari cloud backup dan device transfer.
- **Ukuran APK naik dari sekitar 5,5 MB ke sekitar 48 MB** karena FFmpeg dan data OCR kini dibundel. Ini harga untuk benar-benar offline tanpa CDN. Jika terlalu besar: opsi lain adalah mengunduh mesin itu sekali saat pertama dipakai (dengan verifikasi hash), tetapi itu mengorbankan prinsip "tanpa jaringan".
- Verifikasi setelah build: `aapt dump xmltree app-debug.apk AndroidManifest.xml` harus menunjukkan `allowBackup=false`.

## 4. Verifikasi build web/native

```powershell
cd frontend
npm run build:native    # harus menghasilkan out/ lengkap, termasuk out/vault/index.html
npm run build           # build web; /vault hanya menampilkan ajakan memasang aplikasi
```

## 5. Daftar periksa rilis

- [ ] `npm install` bersih; `npm test`, `npm run lint`, `npx tsc --noEmit` hijau
- [ ] `npm audit` ditinjau
- [ ] e2e brankas lulus (lihat PANDUAN_PENGEMBANG §7)
- [ ] CSP diuji di `tauri dev` Windows (§2)
- [ ] APK/installer diuji di perangkat nyata: buat brankas, simpan item, kunci/buka, ekspor lalu impor `.fkvault`, tutup paksa aplikasi lalu buka lagi
- [ ] Android: cek `allowBackup=false` pada APK akhir
- [ ] Tidak ada request ke CDN saat tool FFmpeg/OCR dijalankan offline
- [ ] Naikkan `CACHE_NAME` di `frontend/public/sw.js` bila aset web berubah
- [ ] Perbarui `docs/CHANGELOG.md`, `docs/WORKLOG.md`, `docs/INSTALL.md` (ukuran file, SHA-256)
- [ ] Commit Conventional Commits; tag versi

## 6. Pemeliharaan

- Memperbarui `@ffmpeg/core`, tesseract, atau `hash-wasm`: ubah versi pin, jalankan `npm install`, ulangi §2 dan §5. Perubahan `hash-wasm` wajib melewati vektor uji Argon2id.
- Parameter KDF di brankas yang sudah ada tersimpan di header, jadi mengubah default tidak merusak brankas lama.
