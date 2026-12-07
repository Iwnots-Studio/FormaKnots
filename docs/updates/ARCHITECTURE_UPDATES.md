# Arsitektur: Kompatibilitas Update & Cek Pembaruan (GitHub Releases) — FormaKnot

> Status: **Accepted; D2 dan D3 diubah oleh [ADR-007](./ARCHITECTURE_UPDATER.md) (v0.3.1)** · Tanggal: 2026-12-07 · ADR-006 · Cakupan: `frontend/`, `apps/desktop/src-tauri/` (1 perintah + CSP), `apps/mobile/` (1 method bridge). Backend Python **tidak** disentuh.
> Permintaan: aplikasi harus kompatibel untuk di-update, dan punya pengecekan update di dalam aplikasi yang terhubung ke GitHub. **Koneksi hanya terjadi saat pengecekan itu.**

> **Pembaruan 0.3.1:** keputusan D2 (tanpa pengecekan otomatis) dan D3 (tanpa pemasang di dalam aplikasi) di bawah ini **sudah tidak berlaku** untuk aplikasi native. Pengganti dan alasannya ada di [ARCHITECTURE_UPDATER.md](./ARCHITECTURE_UPDATER.md). Keputusan lain (sumber GitHub Releases, CSP satu host, daftar putih URL, tanpa data terkirim, satu sumber versi, aturan migrasi) tetap berlaku. Teks di bawah dipertahankan sebagai catatan sejarah keputusan.

## 0. Ringkasan

- Halaman baru **`/updates`** ("Pembaruan"). Tombol **Cek pembaruan** membuat **satu** permintaan `GET` ke GitHub Releases API. Tidak ada pengecekan otomatis, tidak ada polling, tidak ada layanan latar belakang.
- Hasilnya: versi terpasang, versi terbaru, catatan rilis, dan tombol unduh yang sesuai platform. Unduhan dibuka di **browser sistem**; pemasangan dilakukan pengguna.
- **Tidak ada pemasang otomatis di dalam aplikasi** (alasan di bagian 3). Yang dijamin adalah *kompatibilitas*: identitas aplikasi, tanda tangan, dan data lokal bertahan lewat update.
- Aturan keamanan lama tetap: kode vault, sync, dan reminders **tidak boleh** memakai jaringan atau mengimpor modul update (dijaga tes).

## 1. Fakta yang diverifikasi (bukan asumsi)

| Fakta | Bukti |
| :--- | :--- |
| Repo publik, rilis bisa dibaca tanpa token | `gh api repos/Iwnots-Studio/FormaKnots` → `private:false` |
| APK v0.2.9, v0.2.10, v0.3.0 ditandatangani **sertifikat yang sama** | `keytool -printcert -jarfile`, SHA-256 `52:FA:0F:A7:…:21:EE:05:13` pada ketiganya |
| `versionCode` naik tiap rilis | v0.2.9 = 1, v0.2.10 = 2, v0.3.0 = 3 |
| Identitas aplikasi stabil | Android `applicationId = id.iwnots.formaknot`; Tauri `identifier = id.iwnots.formaknot` |
| Semua IndexedDB masih di versi skema 1 | `formaknot_local_history`, `formaknot_vault`, `formaknot_reminders`, `formaknot_sync` |
| Format brankas menolak versi lebih baru | `lib/vault/crypto/format.ts` melempar `unsupported_version` |
| Protokol sync menolak versi berbeda | `PROTOCOL_VERSION` dicek di HELLO dan signaling |
| CSP Tauri menutup `connect-src` selain `self`, IPC, dan loopback | `tauri.conf.json` |
| v0.3.0 **belum** punya pengecek update | Fitur ini baru ada di rilis berikutnya; pengguna v0.3.0 harus memasang sekali secara manual |

Yang **tidak** bisa diverifikasi dari sandbox: bahwa secret keystore di GitHub Actions masih terisi (API secrets diblokir). Namun hasil rilis v0.3.0 sudah menunjukkan APK bertanda tangan stabil.

## 2. Keputusan

### D1 — Sumber: GitHub Releases API, `releases/latest`

`GET https://api.github.com/repos/Iwnots-Studio/FormaKnots/releases/latest`

- Hanya mengembalikan rilis non-draft, non-prerelease. Cocok: pre-release tidak ditawarkan ke pengguna.
- Hanya header `Accept` (aman CORS, tanpa preflight). Tanpa token, tanpa cookie (`credentials: "omit"`), tanpa referrer.
- Batas laju tanpa token: 60 permintaan/jam/IP. Respons 403/429 ditampilkan sebagai pesan "terlalu sering mengecek", bukan kegagalan misterius.
- Repo ditanam sebagai konstanta; **tidak** ada URL yang bisa dikonfigurasi pengguna (mencegah pengalihan ke sumber lain).

### D2 — Koneksi hanya saat diminta *(diganti ADR-007 D1: cek saat dibuka, ≤ 1×/24 jam, bisa dimatikan)*

Tidak ada pengecekan saat aplikasi dibuka dan tidak ada timer. Satu ketukan = satu permintaan = selesai. Timeout 10 detik, tanpa retry otomatis. Bila offline, aplikasi tetap penuh fungsi dan pesan "tidak ada koneksi" ditampilkan di halaman itu saja.

Pengecekan otomatis (opt-in) **sengaja ditunda**. Bila dibuat nanti: default mati, maksimal sekali per 24 jam, dan butuh pembaruan dokumen privasi.

### D3 — Hanya cek + serahkan ke browser, bukan pemasang dalam-aplikasi *(diganti ADR-007 D3/D4: pemasang dengan konfirmasi)*

| Opsi | Putusan | Alasan |
| :--- | :-: | :--- |
| Plugin updater Tauri | Ditunda | Butuh pasangan kunci minisign baru, `latest.json` yang dihasilkan CI, kunci privat di secret, dan perubahan CSP + capability. Kunci hilang = pengguna terkunci di versi lama. Terlalu besar untuk permintaan ini. |
| Unduh + pasang APK dari dalam aplikasi | Ditolak | Butuh izin `REQUEST_INSTALL_PACKAGES`, alur "install unknown apps" per-aplikasi, dan CORS redirect dari `objects.githubusercontent.com`. Risiko tinggi, tidak bisa diuji di sandbox. |
| **Cek + buka halaman/tautan unduh di browser (dipilih)** | **Dipilih** | Tanpa kode pemasang. Browser/OS yang memverifikasi dan menjalankan; Android memeriksa tanda tangan sebelum menimpa. |

Konsekuensi: pengguna masih menekan "pasang" sendiri. Ini disengaja dan dinyatakan jelas di UI dan panduan.

### D4 — Matriks platform

| Platform | Menampilkan cek? | Unduhan yang ditawarkan | Mekanisme buka |
| :--- | :-: | :--- | :--- |
| Windows (Tauri) | Ya | `FormaKnot_<v>_x64-setup.exe` | Perintah Tauri `open_release_url` |
| macOS (Tauri) | Ya | `FormaKnot_<v>_aarch64.dmg` | idem |
| Linux (Tauri) | Ya | `.AppImage`, lalu `.deb` | idem |
| Android (Capacitor) | Ya | `app-release.apk` | `FormaKnotAndroid.openExternalUrl` |
| Web (PWA/hosted) | **Tidak** | — | Web di-update oleh hosting + service worker; halaman menjelaskan ini |

Selalu ada tautan cadangan ke halaman rilis dan ke `SHA256SUMS.txt` bila ada di aset rilis.

### D5 — CSP: satu host, hanya baca

Tauri `connect-src` ditambah **tepat satu** host: `https://api.github.com`. Tidak ada wildcard.
Trade-off: ini melonggarkan CSP yang sebelumnya menutup semua host eksternal. Dampak praktis rendah karena `script-src` tetap `'self'` (penyerang harus sudah menjalankan skrip), tetapi tidak nol: skrip yang sudah berjalan bisa mengirim data lewat URL ke host itu. Alternatif (permintaan dari Rust) butuh dependensi HTTP baru dan tidak bisa diverifikasi build-nya di sandbox. Tercatat sebagai risiko yang diterima; dapat diperketat bila updater Rust dibuat.
Android (Capacitor) dan web tidak punya CSP yang membatasi di repo ini; tidak ada perubahan.

### D6 — Pembuka tautan eksternal dengan daftar putih

Lewat `lib/platform/openExternal.ts` (aturan CLAUDE.md: perbedaan platform hanya di `lib/platform/`).
- Tauri: perintah Rust `open_release_url(url)` hanya menerima awalan `https://github.com/Iwnots-Studio/FormaKnots/releases` dan **tanpa shell** (argumen proses terpisah: `rundll32 url.dll,FileProtocolHandler` / `open` / `xdg-open`).
- Android: `FormaKnotAndroid.openExternalUrl(url)` memeriksa host `github.com` + awalan path yang sama lalu `ACTION_VIEW`.
- Web: `window.open(url, "_blank", "noopener,noreferrer")` setelah validasi yang sama di TypeScript.
Validasi dilakukan **dua kali** (TypeScript dan sisi native), sehingga bug di satu sisi tidak membuka tautan sembarang.

### D7 — Data tidak dikirim, hanya versi dibandingkan di lokal

Permintaan tidak membawa versi terpasang, ID perangkat, atau data apa pun. Perbandingan versi dilakukan di perangkat. GitHub tetap melihat alamat IP dan User-Agent yang dibawa setiap permintaan HTTP; ini dinyatakan di halaman privasi.

### D8 — Satu sumber versi

`frontend/package.json` → `NEXT_PUBLIC_APP_VERSION` lewat `next.config.ts` saat build (web dan native). Tes konsistensi memastikan versi yang sama di `tauri.conf.json`, `Cargo.toml`, `build.gradle` (versionName), backend, dan `sw.js` tidak terpisah.

## 3. Kompatibilitas update (yang dijamin vs. tidak)

| Aspek | Jaminan | Penjaga |
| :--- | :--- | :--- |
| Data lokal bertahan setelah update | Ya, selama identitas sama | `identifier`/`applicationId` tidak berubah; tes konsistensi manifest |
| Android menimpa di tempat | Ya, selama tanda tangan sama dan `versionCode` lebih tinggi | Sertifikat diverifikasi sama pada 3 rilis; tes `versionCode` bilangan bulat ≥ 3 dan `versionName` = versi paket |
| Skema IndexedDB lama terbuka oleh kode baru | Ya | Tes upgrade memakai fake-indexeddb: buat DB v1 berisi data, buka lewat kode saat ini, data utuh |
| Kode lama membaca data yang lebih baru | **Ditolak dengan aman**, bukan dirusak | Brankas: `unsupported_version`. Sync: tolak `version` berbeda dan minta kedua sisi diperbarui |
| Downgrade ke versi lebih lama | **Tidak didukung** | Android menolak downgrade; di desktop pengguna diperingatkan di panduan |
| Update diam-diam tanpa tindakan pengguna | Tidak ada | Disengaja (D3) |

### Aturan migrasi (wajib saat menaikkan skema)

1. Menaikkan versi IndexedDB wajib menulis handler `upgrade(oldVersion)` yang **tidak menghapus** store lama.
2. Wajib menambah tes upgrade dari versi sebelumnya dengan data nyata.
3. Perubahan format brankas wajib menaikkan `VAULT_VERSION` dan menjaga pembacaan versi sebelumnya; menulis ulang hanya setelah pengguna berhasil membuka brankas.
4. Perubahan protokol sync wajib menaikkan `PROTOCOL_VERSION`; sisi lama menolak dengan pesan "perbarui keduanya".
5. Hapus data hanya lewat tindakan eksplisit pengguna, tidak pernah sebagai efek samping update.

## 4. Model ancaman (ringkas)

| Ancaman | Mitigasi | Sisa risiko |
| :--- | :--- | :--- |
| Respons GitHub dipalsukan/dimanipulasi (mis. proxy jahat tanpa TLS valid) | HTTPS wajib; URL unduhan divalidasi awalan `https://github.com/Iwnots-Studio/FormaKnots/releases/download/`; catatan rilis ditampilkan sebagai teks biasa, tidak pernah HTML | CA yang dikompromikan; tidak ada pin sertifikat |
| Tautan unduhan mengarah ke tempat lain | Daftar putih di TypeScript dan di Rust/Java | Rendah |
| Akun GitHub/rilis dikompromikan | Di luar kendali aplikasi; pengguna dapat membandingkan `SHA256SUMS.txt` | Sedang; tanpa penandatanganan rilis terpisah, pemasang desktop tidak diverifikasi aplikasi |
| Catatan rilis berisi tautan menyesatkan | Teks biasa, tautan tidak dibuat dapat diklik | Rendah |
| Pelacakan pengguna | Tanpa token/cookie/ID; satu permintaan saat diminta | GitHub melihat IP |
| Pemicu pengecekan beruntun (rate limit) | Tombol nonaktif saat proses; pesan khusus 403/429 | Rendah |

Pemasang desktop **belum** ditandatangani kode (code signing) — Windows SmartScreen dan Gatekeeper tetap bisa memperingatkan. Itu di luar cakupan ADR ini.

## 5. Struktur kode

```
frontend/src/
  app/updates/page.tsx                 rute (server component tipis)
  components/updates/UpdateApp.tsx     UI (kartu, tombol, hasil)
  lib/updates/
    version.ts        parse + bandingkan semver, versi terpasang
    githubReleases.ts satu-satunya file yang memanggil fetch
    assets.ts         pilih aset sesuai OS, validasi URL
    copy.ts           teks id/en
  lib/platform/
    nativeOs.ts       deteksi OS native (windows/macos/linux/android)
    openExternal.ts   pembuka tautan dengan daftar putih
apps/desktop/src-tauri/src/main.rs     perintah open_release_url
apps/mobile/.../MainActivity.java      method openExternalUrl
```

## 6. Di luar cakupan (sengaja)

Pemasang otomatis, penandatanganan rilis terpisah, kanal beta, cek otomatis berkala, notifikasi push pembaruan, dan pembaruan web (sudah ditangani hosting).

## 7. Cara menguji

Lihat `docs/updates/PANDUAN_PENGUJIAN.md`.
