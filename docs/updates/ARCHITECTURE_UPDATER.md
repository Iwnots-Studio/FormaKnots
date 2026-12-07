# Arsitektur: Pembaruan Otomatis dengan Konfirmasi (Updater) — FormaKnot

> Status: **Accepted** · Tanggal: 2026-12-07 · ADR-007 · Versi: **0.3.1** · Mengubah ADR-006 (D2 dan D3). Cakupan: `frontend/`, `apps/desktop/src-tauri/` (plugin updater + 3 perintah), `apps/mobile/` (pemasang APK + 3 method bridge), `.github/workflows/release.yml`. Backend Python **tidak** disentuh.
> Permintaan: "Ketika sudah ada update, langsung muncul konfirmasi; ketika di-accept, update terdownload dan terinstall."

## 0. Ringkasan

- Saat aplikasi **native** dibuka, aplikasi memeriksa GitHub **satu kali** (paling sering **sekali per 24 jam**). Jika ada versi yang **lebih baru**, langsung muncul **dialog konfirmasi** dengan catatan rilis.
- **Perbarui sekarang** → aplikasi mengunduh, memverifikasi, dan memasang. **Nanti** → tidak ada yang diunduh. Tanpa persetujuan tidak ada unduhan.
- **Windows / macOS / Linux (AppImage):** plugin updater Tauri; berkas diverifikasi **tanda tangan minisign** sebelum dipasang.
- **Android:** APK diunduh dari rilis resmi, diverifikasi **SHA-256**, diperiksa nama paket dan `versionCode`, lalu diserahkan ke pemasang sistem Android (Android tetap memeriksa tanda tangan dan meminta ketukan **Pasang**).
- **Web:** tidak pernah memeriksa. **iOS:** tidak didukung.
- Ada **sakelar mati** di halaman Pembaruan. Tombol manual **Cek pembaruan** tetap ada.

## 1. Yang berubah dari ADR-006

| Butir ADR-006 | Sekarang |
| :--- | :--- |
| D2: tanpa pengecekan otomatis | Diganti: cek saat dibuka (native saja), ≤ 1× / 24 jam, bisa dimatikan |
| D3: tidak ada pemasang di dalam aplikasi | Diganti: pemasang di dalam aplikasi, hanya setelah konfirmasi |
| D5: CSP satu host `api.github.com` | **Tetap.** Updater berjalan di Rust/Java, bukan di WebView, jadi CSP tidak dilonggarkan lagi |
| D6: daftar putih URL | **Tetap**, plus daftar putih URL APK yang lebih sempit (bagian 3) |
| D7: tidak ada data terkirim | **Tetap.** Tidak ada versi, ID, atau data pengguna yang dikirim |

Aturan lama yang tidak berubah: vault, sync, dan reminders tidak mengimpor modul update maupun pemasang (dijaga tes).

## 2. Keputusan

### D1 — Kapan memeriksa

Satu kali saat aplikasi dibuka (satu kali per peluncuran proses, termasuk di React Strict Mode), **hanya bila** semua syarat berikut benar:

1. platform native (Tauri atau Capacitor-Android), bukan web, bukan iOS;
2. sakelar `fk.updates.auto` tidak bernilai `"0"` (bawaan: hidup);
3. pengecekan sukses terakhir (`fk.updates.lastCheck`) lebih dari 24 jam lalu, atau belum pernah, atau tercatat di masa depan (jam diundur).

Keputusan 1–3 dibuat **sebelum** permintaan apa pun (`lib/updates/autoCheck.ts`, diuji). Permintaan yang **gagal** (offline, rate limit, respons aneh) **tidak** dicatat sebagai pengecekan, jadi peluncuran berikutnya mencoba lagi; pengecekan yang **sukses** dicatat walaupun tidak ada versi baru, itulah yang membatasi jadi sekali sehari. Kegagalan senyap: tidak ada dialog galat saat startup.

Yang disimpan di localStorage hanya dua nilai biasa: sakelar dan waktu cek terakhir. Tidak ada versi, ID, atau isi respons.

### D2 — Dialog konfirmasi

Muncul **hanya** bila versi di GitHub **lebih besar** dari versi terpasang. Bila versi terpasang tidak terbaca, tidak ada dialog (tidak bisa menjawab "lebih baru dari apa?"). Dialog modal (`role="dialog"`, `aria-modal`), fokus dikunci, `Escape` menunda, catatan rilis sebagai **teks biasa**. Selama pemasangan berjalan dialog tidak bisa ditutup tak sengaja.

### D3 — Windows, macOS, Linux: plugin updater Tauri + kunci penandatanganan

| Opsi | Putusan | Alasan |
| :--- | :-: | :--- |
| **Plugin updater Tauri + kunci minisign** | **Dipilih** | Berkas diverifikasi **di Rust** terhadap kunci publik yang tertanam di aplikasi. Penyerang yang membajak halaman rilis tetap tidak bisa memasukkan pemasang berbahaya tanpa kunci privat. |
| Unduh pemasang lalu jalankan tanpa tanda tangan | Ditolak | Tidak ada pembuktian keaslian di sisi aplikasi; hanya mengandalkan TLS dan akun GitHub. |
| Hanya buka halaman rilis (ADR-006) | Tetap sebagai cadangan | Dipakai bila kunci belum dipasang atau pemasangan tidak didukung. |

Perintah kustom (bukan API JS plugin), supaya capability `updater:default` **tidak** perlu diberikan ke WebView (hak minimum):

- `app_update_support` → `{supported, reason}`
- `app_update_progress` → status untuk polling 500 ms
- `install_app_update(expected_version)`

Alur `install_app_update`: tolak bila sedang berjalan → pastikan kunci publik asli terpasang dan (Linux) berjalan sebagai AppImage → `check()` ke endpoint tetap → versi dari manifest **harus sama persis** dengan `expected_version` yang disetujui pengguna (`version_mismatch` bila berubah) → `download()` dengan progres → hentikan sidecar `formaknot-worker` (kunci berkas Windows) → `install()` → mulai ulang. Bila gagal, sidecar dihidupkan lagi dan aplikasi lama tetap utuh.

Konfigurasi:

- Basis (`tauri.conf.json`): `plugins.updater` selalu ada dengan `pubkey: ""` dan endpoint tetap `https://github.com/Iwnots-Studio/FormaKnots/releases/latest/download/latest.json`. Tanpa blok ini plugin gagal membaca konfigurasi dan aplikasi **tidak mau start**, jadi blok ini wajib ada walau kunci belum ada.
- `pubkey` kosong atau placeholder ⇒ `app_update_support` menjawab `not_configured` **sebelum** jaringan apa pun; UI jatuh ke tombol "Buka halaman rilis".
- Overlay CI (`tauri.updater.conf.json`): `bundle.createUpdaterArtifacts: true`, kunci publik asli, `requireSignedVersion: true`. Digabung ke `tauri.conf.json` **hanya di workspace CI** dan **hanya bila** secret `TAURI_SIGNING_PRIVATE_KEY` terisi. Bila secret terisi tetapi kunci publik masih placeholder, build **gagal dengan jelas** (`enable-updater.mjs`), bukan menghasilkan updater yang tak bisa memverifikasi apa pun.
- `latest.json` dibuat CI (`make-updater-manifest.mjs`) dan **menolak** tanda tangan yang tidak mencatat versi yang sama dengan tag.

### D4 — Android: unduh APK sendiri, verifikasi, serahkan ke pemasang sistem

Plugin updater Tauri tidak berlaku di Android, jadi ada pemasang kecil sendiri (`ApkUpdater.java` + `ApkUpdateLogic.java`).

1. **URL** harus persis `https://github.com/Iwnots-Studio/FormaKnots/releases/download/vX.Y.Z/app-release.apk` (tanpa query, fragmen, port, userinfo, karakter kontrol; versi tiga angka). Selain itu ditolak sebelum jaringan apa pun.
2. Unduh **`SHA256SUMS.txt`** dari rilis yang sama (≤ 64 KB). Entri `app-release.apk` harus ada **tepat satu** dan valid; tidak ada ⇒ `checksum_missing` dan tidak memasang.
3. Unduh APK (batas 300 MB, timeout 15 s sambung / 30 s baca). Host akhir setelah redirect harus `github.com` atau `*.githubusercontent.com` lewat HTTPS dan status 200. SHA-256 dihitung **saat streaming**; tidak cocok ⇒ berkas dihapus, `checksum`.
4. `getPackageArchiveInfo`: **nama paket harus sama** dengan aplikasi ini dan `versionCode` **lebih besar** dari yang terpasang.
5. Izin "Pasang aplikasi tidak dikenal" (`canRequestPackageInstalls`, API 26+): bila belum ada, buka pengaturannya dan tampilkan `needs_permission`; pengguna kembali dan menekan **Saya sudah mengizinkan, lanjutkan**.
6. Serahkan APK lewat `FileProvider` (`<applicationId>.fileprovider`, tidak diekspor) dengan `ACTION_VIEW`. Android menampilkan layar pasang dan **memeriksa tanda tangan**; pengguna mengetuk **Pasang**.

Sengaja **tidak** ada pemeriksaan tanda tangan di kode kami: Android sendiri menolak menimpa aplikasi dengan sertifikat berbeda, dan itu pemeriksaan yang lebih kuat daripada yang bisa kami tulis. Izin baru: `REQUEST_INSTALL_PACKAGES`.

**Batas jujur:** `SHA256SUMS.txt` berasal dari rilis yang sama dengan APK. Ia melindungi dari berkas rusak, unduhan terpotong, dan pergantian di CDN, tetapi **bukan** dari akun GitHub yang diambil alih. Perlindungan terhadap kasus itu adalah kontinuitas tanda tangan Android (penyerang tidak punya keystore).

### D5 — Kontrak galat bersama

Rust, Java, dan TypeScript memakai kode yang sama (`busy`, `not_configured`, `unsupported_install`, `unsupported`, `no_update`, `version_mismatch`, `network`, `signature`, `checksum`, `checksum_missing`, `too_large`, `invalid_apk`, `wrong_package`, `not_newer`, `rejected`, `failed`). Teks dua bahasa dipetakan di UI; pesan mentah dari native **tidak pernah** ditampilkan, kode tak dikenal menjadi `failed`.

### D6 — Hanya aplikasi yang diminta pengguna yang dipasang

`expectedVersion` (desktop) dan URL APK (Android) berasal dari rilis yang **dilihat** pengguna di dialog. Native menolak bila yang ditemukan ulang berbeda. Dialog tidak pernah memasang tanpa ketukan **Perbarui sekarang**.

## 3. Model ancaman

| Ancaman | Mitigasi | Sisa risiko |
| :--- | :--- | :--- |
| Rilis/`latest.json` dipalsukan (akun GitHub diambil alih) — desktop | Tanda tangan minisign diverifikasi terhadap kunci publik tertanam; `requireSignedVersion` | Kunci privat bocor dari secret CI |
| Idem — Android | Android menolak APK bertanda tangan berbeda; `versionCode` harus naik; nama paket harus sama | Keystore bocor |
| Pengunduhan dialihkan ke host lain | URL diperiksa; host akhir `github.com`/`*.githubusercontent.com` HTTPS; ukuran dibatasi | Rendah |
| Downgrade ke versi rentan | Desktop: `allowDowngrades` tidak aktif; Android: `versionCode` harus lebih besar | Rendah |
| Kunci privat hilang | Pengguna tidak bisa menerima pembaruan dalam aplikasi sampai memasang manual rilis dengan kunci baru | **Cadangkan kunci** (panduan pengembang) |
| Pelacakan | Tanpa token/cookie/ID/versi; ≤ 1×/24 jam; bisa dimatikan; GitHub tetap melihat IP | IP |
| WebView disusupi memicu pemasangan | Perintah menerima hanya versi yang cocok dengan manifest bertanda tangan; Android hanya URL rilis resmi | Penyerang tetap tak bisa memasang apa pun selain rilis resmi yang sah |
| Dua pemasangan bersamaan | `try_begin` (Rust) dan `busy` (Java) | — |

Pemasang Windows **belum** ditandatangani kode (Authenticode): SmartScreen bisa memperingatkan. Tanda tangan minisign pembaruan **bukan** pengganti Authenticode. Build macOS belum dinotarisasi.

## 4. Struktur kode

```
frontend/src/
  components/updates/
    UpdatePrompt.tsx       dialog saat dibuka (dipasang sekali di app/layout.tsx)
    InstallControls.tsx    tombol, progres, galat (dipakai dialog dan halaman)
    useUpdateInstaller.ts  hook status pemasangan
    AutoCheckToggle.tsx    sakelar mati di /updates
    UpdateApp.tsx          halaman manual (+ tombol pasang)
  lib/updates/
    autoCheck.ts           kebijakan saat dibuka (diuji, tanpa browser)
    prefs.ts               SATU-SATUNYA yang memakai localStorage (2 kunci)
  lib/platform/appInstaller.ts   jembatan ke perintah native (Tauri / Android)
apps/desktop/src-tauri/
  src/app_update.rs        logika murni (status, versi, kunci, galat) + tes
  src/main.rs              plugin + 3 perintah
  tauri.updater.conf.json  overlay (kunci publik; hanya dipakai CI)
apps/desktop/scripts/
  enable-updater.mjs       menggabung overlay, menolak placeholder
  make-updater-manifest.mjs  membuat latest.json dari artefak bertanda tangan
apps/mobile/android/app/src/main/java/id/iwnots/formaknot/
  ApkUpdateLogic.java      aturan murni (URL, checksum, versionCode) + tes JUnit
  ApkUpdater.java          unduh, verifikasi, pemasang
  MainActivity.java        startApkUpdate / getApkUpdateStatusJson / installDownloadedApk
.github/workflows/release.yml   langkah opsional penandatanganan + latest.json
```

## 5. Yang terverifikasi dan yang belum

**Terverifikasi (otomatis, sandbox):** kebijakan cek (9 tes), pengaturan (11), pemasang/jembatan (16), skrip CI (12), invarian konfigurasi (13 di `manifests`), hygiene (10), e2e dengan GitHub dan native di-mock (23), logika murni Rust (5) dan Java (8), build produksi. Mutasi sengaja pada penjaga (hapus pemeriksaan web, urutan cek, kunci storage ketiga, interval 24 → 1 jam, pasang dua kali, cek gagal dicatat) semuanya membuat tes gagal.

**Belum terverifikasi:** kompilasi `main.rs` (butuh pustaka GTK/WebKit; CI yang akan mengompilasi) dan `ApkUpdater.java`; pemasangan nyata di Windows/macOS/Linux/Android; rantai tanda tangan sungguhan; apakah Tauri CLI 2.13 menulis `version:` ke komentar tepercaya (dijaga: pembuat manifest menggagalkan rilis bila tidak); perilaku `app.restart()` setelah pemasangan; pembaruan macOS lewat `.app.tar.gz`; perilaku SmartScreen pada pemasang tanpa Authenticode. Daftar uji perangkat: [`PANDUAN_PENGUJIAN.md`](./PANDUAN_PENGUJIAN.md).

## 6. Di luar cakupan

Pembaruan delta, kanal beta, penjadwalan pemasangan, pembaruan latar belakang tanpa konfirmasi, penandatanganan kode Authenticode/notarisasi, pembaruan web (ditangani hosting), iOS.
