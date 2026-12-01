# Panduan Instalasi & Distribusi Aplikasi — FormaKnot by IWNOTS (`v0.2.9`)

Dokumen ini menjelaskan cara menginstal, memverifikasi integritas file rilis, menghubungkan worker opsional, dan membangun ulang aplikasi **FormaKnot** by **IWNOTS** *(Innovative Web and Network Oriented Technology Studio)* di **Desktop Windows**, **Android Phone & Tablet**, **iOS / iPadOS**, **macOS / Linux**, serta **Web / PWA / Docker**.

> **[Lihat Galeri Preview Semua Halaman (`32` Screenshot) → `./PREVIEW.md`](./PREVIEW.md)** · **[Catatan Rilis & Changelog Lengkap → `./CHANGELOG.md`](./CHANGELOG.md)**

---

## 1. Ringkasan Varian Aplikasi & Artefak Rilis

| Platform | Metode Instalasi | Nama Artefak / Lokasi | Ukuran | Kemampuan Eksekusi |
| :--- | :--- | :--- | :---: | :--- |
| **Windows (`x64`) — Installer** | Wizard NSIS (`.exe`) | `FormaKnot-v0.2.9-windows-x64-setup.exe` | `291.21 MB` | **100% Offline Penuh (40/40 alat)**: WebView UI + sidecar FastAPI Python & FFmpeg terpaket lokal. |
| **Windows (`x64`) — Portabel** | Ekstrak ZIP tanpa install | `FormaKnot-v0.2.9-windows-x64-portable.zip` | `294.53 MB` | **100% Offline Penuh (40/40 alat)**: jalankan `FormaKnot.exe` langsung bersama `formaknot-worker.exe`. |
| **Android (Phone & Tablet)** | Sideload Signed APK / Play AAB | `FormaKnot-v0.2.9-android-release.apk` / `.aab` | `5.47 MB` / `5.30 MB` | **32/40 alat + PDF Studio & Pipeline On-Device** tanpa server, **Simpan ke Folder (SAF) + Bagikan**, serta pairing **LAN/Docker Worker**. |
| **iOS & iPadOS (`iPhone`/`iPad`)** | Build Xcode di macOS / PWA | `apps/mobile/ios/App/App.xcworkspace` | Source | Sama seperti Android (Capacitor 7 WKWebView + OS Share Sheet + Filesystem + LAN Worker pairing). |
| **macOS & Linux Desktop** | Build dari source / GitHub CI | `.github/workflows/release.yml` (`apps/desktop/`) | CI / Source | Tauri v2 + sidecar FastAPI/FFmpeg lokal (`.dmg`, `.AppImage`, `.deb`). |
| **Web / PWA / Docker** | Browser modern / `docker compose` | `docker-compose.yml` (`:3000` & `:8000`) | Self-host | Zero-install di Chrome/Edge/Safari (*Install App / Add to Home Screen*) atau full-stack server lokal. |

---

## 2. Verifikasi Checksum SHA-256

Setiap rilis di GitHub menyertakan berkas `SHA256SUMS.txt`. Pastikan hash berkas unduhan cocok sebelum menjalankan installer atau APK:

| File Artefak | SHA-256 (`v0.2.9`) |
| :--- | :--- |
| `FormaKnot-v0.2.9-windows-x64-setup.exe` | `39a042510c202809514fb5e71432d589b6c5e097ec912fec967340035d5a83bf` |
| `FormaKnot-v0.2.9-windows-x64-portable.zip` | `4659c8201b1927069521de785c2abed7e89cbffe8bf79e478550b401ef85c60a` |
| `FormaKnot-v0.2.9-android-release.apk` | `53e16250289408a70c8f310ba5e16d5a9fc5c982ab70ba905da9b44a303cf0df` |
| `FormaKnot-v0.2.9-android-release.aab` | `2541a0c699557047a0ed7e0795c14418df8a708a78a2f3d373427f19f0e1d0be` |

### Di Windows (PowerShell)
```powershell
Get-FileHash .\FormaKnot-v0.2.9-windows-x64-setup.exe -Algorithm SHA256
Get-FileHash .\FormaKnot-v0.2.9-android-release.apk -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

### Di Linux / macOS / Git Bash
```bash
sha256sum -c SHA256SUMS.txt
```

---

## 3. Instalasi di Desktop Windows (`x64`)

### Persyaratan Sistem Windows
- **OS**: Windows 10 (`Build 19041+`) atau Windows 11 (`64-bit / x64`).
- **Runtime**: Microsoft Edge WebView2 Runtime (sudah terpasang bawaan di Windows 11; *installer NSIS* otomatis mengunduh bootstrapper WebView2 bila belum ada).
- **RAM**: Minimal `4 GB` (`8 GB` direkomendasikan saat menjalankan *AI Background Remover `rembg`* atau *Video Upscale 4K*).

### Cara A — Menggunakan Installer (`FormaKnot-v0.2.9-windows-x64-setup.exe`)
1. Unduh `FormaKnot-v0.2.9-windows-x64-setup.exe` dari halaman **GitHub Releases**.
2. Buka installer. Jika muncul dialog **Windows Protected your PC (SmartScreen)** karena binary rilis open-source ini belum memakai sertifikat EV komersial, klik **More info → Run anyway** (setelah memastikan SHA-256 cocok dengan `SHA256SUMS.txt`).
3. Ikuti wizard instalasi sampai selesai. Installer otomatis mendaftarkan:
   - Pintasan **FormaKnot** di Start Menu / Desktop.
   - Sidecar lokal `formaknot-worker.exe` (FastAPI + PyMuPDF + Pillow + OpenCV + RapidOCR + `rembg` + `ffmpeg`/`ffprobe`).
   - Asosiasi berkas sistem (`Open with FormaKnot` untuk `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.mp4`, `.mp3`, `.zip`).
4. Jalankan **FormaKnot**. Aplikasi desktop otomatis menyalakan worker lokal di port `127.0.0.1` acak yang terlindungi token sesi acak `X-FormaKnot-Token`, lalu otomatis mematikan proses worker dan menghapus `%LOCALAPPDATA%\id.iwnots.formaknot\tmp` begitu jendela ditutup.

### Cara B — Menggunakan Paket Portabel (`FormaKnot-v0.2.9-windows-x64-portable.zip`)
1. Unduh `FormaKnot-v0.2.9-windows-x64-portable.zip`.
2. Ekstrak seluruh isi ZIP ke folder permanen (misalnya `D:\Apps\FormaKnot\`).
   > **Penting:** Pastikan `FormaKnot.exe` dan `formaknot-worker.exe` selalu berada **dalam folder yang sama**.
3. Klik dua kali `FormaKnot.exe`. Tidak memerlukan hak akses administrator.

### Menghapus Instalasi (Uninstall)
- **Versi Installer**: Buka **Windows Settings → Apps → Installed apps → FormaKnot → Uninstall**.
- **Versi Portabel**: Hapus folder tempat Anda mengekstrak ZIP dan (opsional) folder cache `%LOCALAPPDATA%\id.iwnots.formaknot`.

---

## 4. Instalasi di Android Phone & Tablet (`.apk`)

### Persyaratan Sistem Android
- **OS**: Android 6.0 Marshmallow (`minSdk 23`) atau lebih baru (`targetSdk 35` / Android 15); direkomendasikan **Android 10+** dengan **Android System WebView** terbaru dari Play Store.
- **Ruang Kosong**: `±35 MB` setelah terpasang.

### Langkah Instalasi Signed APK
1. Unduh `FormaKnot-v0.2.9-android-release.apk` di perangkat Android Anda (atau transfer via USB / ADB).
2. Ketuk file `.apk` dari app **Files / File Manager**.
3. Jika diminta izin memasang aplikasi di luar Play Store, aktifkan **Allow from this source / Izinkan dari sumber ini** untuk File Manager tersebut, lalu ketuk **Install**.
4. *(Alternatif Developer via ADB)*:
   ```bash
   adb install -r FormaKnot-v0.2.9-android-release.apk
   ```

### Fitur Native Android & Tablet
- **Share Sheet Langsung (*Kirim ke FormaKnot*)**: Pilih satu atau banyak file (`PDF`, gambar, audio, video, atau dokumen) di WhatsApp / Gallery / Google Drive / File Manager → ketuk **Share → FormaKnot**. Aplikasi langsung terbuka dengan file sudah dimuat di halaman beranda (`StagedFilesContext` + jembatan `FormaKnotAndroid`).
- **Open With**: Membuka `.pdf`, gambar, media, atau berkas teks dari pengelola file langsung dengan FormaKnot.
- **2 Tombol Ekspor Terpisah (`Unduh` ke Folder + `Bagikan`)**:
  - Tombol **Unduh** (*Download / Save*) langsung membuka pemilih folder Android (Android Storage Access Framework `ACTION_CREATE_DOCUMENT`) atau menyimpan langsung ke **Folder Simpan Bawaan** pilihan Anda (atur lewat link **Atur Folder** di bawah tombol Unduh maupun di menu `/privacy` via `ACTION_OPEN_DOCUMENT_TREE`).
  - Tombol **Bagikan** (*Share*) terpisah membuka Share Sheet OS Android (`@capacitor/share`) untuk meneruskan hasil ke WhatsApp, Email, Telegram, atau Google Drive secara instan.
- **Layout Responsif Tablet & Layar Lipat**: UI menyesuaikan otomatis dari lebar `375px` ponsel hingga tablet split-view (`768px–1440px`) dengan `viewportFit: "cover"` aman terhadap poni/navigation bar.

### Menghubungkan Android/Tablet ke Worker LAN / Docker / Cloud *(Opsional)*
Secara otomatis saat tidak ada Worker eksternal yang tersambung, aplikasi Android & Tablet langsung menjalankan **32 dari 40 alat Hybrid/Browser** beserta **Interactive PDF Studio** (termasuk redaksi hitam permanen) dan **Pipeline Builder** langsung di perangkat tanpa menyentuh jaringan (`pdf-lib`, `pdfjs-dist`, Canvas, `JSZip`, `Tesseract.js`, dan `@ffmpeg/ffmpeg` WASM untuk media).

Untuk menjalankan **8 alat khusus Worker** yang membutuhkan LibreOffice / `pdf2docx` / enkripsi AES-256 (`Word/Excel/PPT <-> PDF` dan `Kunci / Buka Kunci PDF AES-256`) atau mempercepat batch berat dari ponsel/tablet:
1. Jalankan backend FormaKnot di PC/Laptop/Docker pada jaringan Wi-Fi yang sama:
   ```powershell
   cd backend
   .\.venv\Scripts\uvicorn.exe omniforge.main:app --host 0.0.0.0 --port 8000
   ```
   *(Pastikan firewall Windows/Linux membuka port `8000` di profil jaringan **Private** dan cek IP lokal PC via `ipconfig` / `hostname -I`, misalnya `http://192.168.1.25:8000`.)*
2. Di aplikasi Android **FormaKnot**, buka halaman **`/privacy`** (*Privasi & Keamanan* dari menu navbar).
3. Pada kartu **Koneksi Worker Lokal / Jaringan (Desktop & Mobile)**, masukkan URL worker misalnya `http://192.168.1.25:8000` (serta token `X-FormaKnot-Token` bila server mengaktifkan autentikasi IPC), lalu klik **Simpan & Uji Koneksi**.
4. Kembalikan ke kosong atau klik **Reset Default** kapan saja untuk kembali ke **Mode Khusus Browser**.

---

## 5. Instalasi di iOS & iPadOS (`iPhone` / `iPad`)

Karena Apple membatasi kompilasi aplikasi iOS/iPadOS hanya di mesin **macOS dengan Xcode**, artefak `.ipa` tidak dibuat di host Windows. Anda dapat memilih salah satu dari dua cara berikut:

### Cara A — Instal sebagai PWA Native-Like *(Tanpa Mac)*
1. Buka URL web deployment FormaKnot (Vercel / Cloudflare / server LAN Anda) di **Safari** iPhone atau iPad.
2. Ketuk ikon **Share** → **Add to Home Screen (Tambahkan ke Layar Utama)**.
3. Jalankan dari ikon Layar Utama dalam mode layar penuh offline-capable.

### Cara B — Compile Project Xcode (`apps/mobile/ios/App`) di macOS
1. Pastikan terpasang **macOS**, **Xcode 15+**, **Node.js 20+**, dan **CocoaPods** (`brew install cocoapods`).
2. Ekspor bundle statis dan sinkronkan Capacitor iOS:
   ```bash
   cd apps/mobile
   npm ci
   npm run build:frontend
   npx cap sync ios
   cd ios/App
   pod install
   open App.xcworkspace
   ```
3. Di **Xcode**: pilih target **`App`** → tab **Signing & Capabilities** → pilih **Team** Apple Developer Anda dan sesuaikan Bundle Identifier (`id.iwnots.formaknot`).
4. Hubungkan iPhone/iPad atau pilih Simulator, lalu tekan **Run (`Cmd + R`)** atau **Product → Archive** untuk membuat `.ipa`.

---

## 6. Build Aplikasi Desktop & Mobile Dari Source Code

### A. Build Sidecar FastAPI + FFmpeg (`Windows` / `macOS` / `Linux`)
```powershell
cd backend
py -3.12 -m venv .venv          # Di macOS/Linux: python3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev,desktop]"
.\.venv\Scripts\python.exe scripts/build_sidecar.py
```
Script otomatis mendeteksi target triple (`x86_64-pc-windows-msvc`, `aarch64-apple-darwin`, `x86_64-apple-darwin`, atau `x86_64-unknown-linux-gnu`), membundel `ffmpeg` & `ffprobe` lokal bila ada, dan menempatkan binary di `apps/desktop/src-tauri/binaries/formaknot-worker-<triple>`.

### B. Build Desktop Executable & Installer (`apps/desktop/`)
**Syarat tambahan:** [Rust Toolchain](https://rustup.rs/), dan di Windows: Visual Studio 2022 Build Tools (**Desktop development with C++**).
```powershell
cd apps/desktop
npm ci
# Windows (NSIS Setup + Portable ZIP ke releases/v0.2.9/):
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-release.ps1 -Version "0.2.9"

# macOS / Linux:
npx tauri build
```

### C. Build Android Release APK & AAB Tertandatangani (`apps/mobile/`)
**Syarat tambahan:** JDK 21 dan Android SDK Platform 35 + Build Tools 35.

1. Gunakan script otomatis (membuat keystore PKCS12 lokal di folder gitignored `apps/mobile/keystore/` bila belum ada):
   ```powershell
   cd apps/mobile
   npm ci
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-release.ps1 -Version "0.2.9"
   ```
2. Atau pakai keystore produksi Anda sendiri via variabel lingkungan sebelum memanggil `./gradlew assembleRelease bundleRelease`:
   - `FORMAKNOT_KEYSTORE_PATH`
   - `FORMAKNOT_KEYSTORE_PASSWORD`
   - `FORMAKNOT_KEY_ALIAS`
   - `FORMAKNOT_KEY_PASSWORD`
3. Output terverifikasi `apksigner` tersimpan di `releases/v0.2.9/FormaKnot-v0.2.9-android-release.apk` dan `.aab`.

### D. Otomatisasi Multi-OS via GitHub Actions
Workflow [`.github/workflows/release.yml`](../.github/workflows/release.yml) mem-build **Windows NSIS**, **macOS Apple Silicon (`.dmg`)**, **Linux (`.AppImage` & `.deb`)**, dan **Android APK/AAB** secara paralel setiap kali tag `v*` dipush ke GitHub (`git tag vX.Y.Z && git push origin vX.Y.Z`).

---

## 7. Jalankan Web App / Full-Stack Docker Lokal

Lihat panduan lengkap pengembangan & Docker di [SETUP.md](./SETUP.md) serta panduan hosting produksi di [DEPLOYMENT.md](./DEPLOYMENT.md):
```bash
cp .env.example .env
docker compose up --build
```
Akses **Frontend UI** di `http://localhost:3000` dan **Swagger FastAPI Docs** di `http://localhost:8000/docs`.

---

## 8. Troubleshooting Cepat

| Gejala | Penyebab & Solusi |
| :--- | :--- |
| Windows menampilkan peringatan SmartScreen saat membuka `.exe` | Aplikasi open-source ini ditandatangani hash SHA-256 (`SHA256SUMS.txt`). Verifikasi hash terlebih dahulu, lalu pilih **More info → Run anyway**. |
| Aplikasi portabel gagal memproses PDF/Video (`Worker offline`) | Pastikan `FormaKnot.exe` dan `formaknot-worker.exe` masih berada di **satu folder yang sama** dan tidak terhapus oleh antivirus saat ekstraksi. |
| Android `Parse error` / gagal install APK | Pastikan file APK tidak terpotong saat diunduh (cek `SHA256SUMS.txt`) dan hapus instalasi *debug* lama (`app-debug.apk`) sebelum memasang *release* APK dengan keystore baru. |
| Android gagal tersambung ke Worker LAN PC | Pastikan PC & ponsel berada di Wi-Fi yang sama, backend dijalankan dengan `--host 0.0.0.0`, dan URL di `/privacy` memakai IP LAN nyata (`http://192.168.x.x:8000`, **bukan** `localhost` atau `127.0.0.1`). |
