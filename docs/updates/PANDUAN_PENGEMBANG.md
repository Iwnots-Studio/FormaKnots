# Panduan pengembang: pembaruan otomatis dengan konfirmasi & kompatibilitas update (v0.3.1)

Keputusan desain: [ARCHITECTURE_UPDATER.md](./ARCHITECTURE_UPDATER.md) (ADR-007) dan [ARCHITECTURE_UPDATES.md](./ARCHITECTURE_UPDATES.md) (ADR-006).

## 1. Sekali saja: membuat kunci penandatanganan desktop

Tanpa langkah ini rilis tetap sukses, tetapi **tidak ada** artefak pembaruan dan `latest.json`; aplikasi desktop hanya menawarkan "Buka halaman rilis". Bagian ini **harus dilakukan sebelum membangun rilis yang ingin bisa memperbarui dirinya**, karena kunci publik tertanam di aplikasi.

1. Buat pasangan kunci di komputer Anda (bukan di CI, bukan di repo):

   ```bash
   cd apps/desktop
   npx tauri signer generate -w ~/.tauri/formaknot.key
   ```

   Anda diminta kata sandi (disarankan). Hasilnya dua berkas: `formaknot.key` (**privat**) dan `formaknot.key.pub` (publik).

2. **Cadangkan** `formaknot.key` dan kata sandinya di tempat aman di luar repo (pengelola kata sandi). Bila hilang, aplikasi yang sudah terpasang **tidak akan bisa menerima pembaruan dari dalam aplikasi lagi** sampai pengguna memasang manual rilis dengan kunci baru. Jangan pernah commit berkas privat atau menempelkannya di chat/issue.

3. Di GitHub: **Settings → Secrets and variables → Actions → New repository secret**:

   | Secret | Isi |
   | :--- | :--- |
   | `TAURI_SIGNING_PRIVATE_KEY` | **seluruh isi** berkas `formaknot.key` |
   | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | kata sandi yang Anda pilih (kosongkan bila tanpa kata sandi) |

4. Tempel **kunci publik** (isi `formaknot.key.pub`, satu baris base64) ke `apps/desktop/src-tauri/tauri.updater.conf.json` pada `plugins.updater.pubkey`, menggantikan `REPLACE_WITH_PUBLIC_KEY`, lalu commit. Kunci publik memang boleh publik.

5. Periksa lokal: `node apps/desktop/scripts/enable-updater.mjs --check` harus mencetak "Updater configuration is valid."

Perilaku CI:

| Kondisi | Hasil |
| :--- | :--- |
| Secret kosong | Build sukses dengan `::warning::`; tanpa artefak pembaruan dan `latest.json` |
| Secret terisi, kunci publik masih placeholder | **Build gagal** dengan pesan jelas (tidak ada updater setengah jadi) |
| Secret terisi dan kunci publik asli | Artefak `.sig` dibuat, `latest.json` dihasilkan dan diunggah ke rilis |

Build manual lokal tidak memakai overlay; untuk mencobanya set `TAURI_SIGNING_PRIVATE_KEY` dan jalankan `enable-updater.mjs` lebih dulu (ubah `tauri.conf.json` di salinan kerja, jangan di-commit).

## 2. Android

Tidak ada kunci baru. Pemasang memakai keystore rilis yang sudah ada (kontinuitas tanda tangan diperiksa Android). Dua hal yang wajib benar tiap rilis:

- `versionCode` di `apps/mobile/android/app/build.gradle` **naik** (v0.3.0 = 3, v0.3.1 = 4).
- Rilis memuat **`app-release.apk`** dan **`SHA256SUMS.txt`** yang mencantumkan `app-release.apk` tepat satu kali (workflow sudah menghasilkannya).

## 3. Peta kode

Lihat bagian 4 di [ARCHITECTURE_UPDATER.md](./ARCHITECTURE_UPDATER.md). Ringkas:

```
frontend/src/components/updates/   UpdatePrompt, InstallControls, useUpdateInstaller, AutoCheckToggle, UpdateApp
frontend/src/lib/updates/          autoCheck.ts (kebijakan), prefs.ts (satu-satunya storage), githubReleases.ts (satu-satunya fetch)
frontend/src/lib/platform/appInstaller.ts   jembatan ke native
apps/desktop/src-tauri/            app_update.rs, main.rs, tauri.updater.conf.json
apps/desktop/scripts/              enable-updater.mjs, make-updater-manifest.mjs
apps/mobile/android/.../           ApkUpdater.java, ApkUpdateLogic.java, MainActivity.java
```

Aturan platform (CLAUDE.md): kode khusus platform hanya lewat `lib/platform/`. Komponen **tidak** memeriksa `__TAURI_INTERNALS__` langsung.

## 4. Aturan yang dijaga tes

| Tes | Menjaga |
| :--- | :--- |
| `__tests__/updates/hygiene.test.ts` | `fetch` hanya di `githubReleases.ts`; storage hanya di `prefs.ts` dan hanya dua kunci; cek otomatis hanya di `UpdatePrompt` (native saja, lewat `autoCheck.ts`, keputusan sebelum permintaan); `UpdatePrompt` dipasang sekali di layout; pemasang tidak mengimpor modul update; vault/sync/reminders tidak mengimpor update maupun pemasang |
| `__tests__/updates/autoCheck.test.ts` | mati = tanpa permintaan; < 24 jam = tanpa permintaan; gagal tidak dicatat; sukses dicatat; hanya yang lebih baru ditawarkan; versi tak terbaca tak pernah memunculkan dialog |
| `__tests__/updates/prefs.test.ts` | batas 24 jam, jam mundur, storage diblokir, nilai sampah |
| `__tests__/updates/appInstaller.test.ts` | pemetaan galat, hasil di Tauri/Android, pembatalan, batas waktu 30 menit, kondisi balapan izin |
| `__tests__/updates/updaterScripts.test.ts` | `enable-updater.mjs` menolak placeholder; `make-updater-manifest.mjs` menolak tanda tangan versi berbeda, tag/repo tak valid, nama aset tak aman |
| `__tests__/updates/manifests.test.ts` | semua versi sama; `versionCode` ≥ 4; identitas tetap; CSP satu host; `pubkey` basis kosong; endpoint tetap; `requireSignedVersion`; tanpa `updater:` di capability; izin Android seminimal mungkin |
| `e2e/updates.spec.ts` | alur UI lengkap (23 tes) dengan GitHub dan native di-mock |
| Rust `app_update.rs` | mesin status, versi persis, gerbang kunci, klasifikasi galat |
| Java `ApkUpdateLogicTest` | daftar putih URL APK, parser checksum, `versionCode` |

## 5. Checklist rilis

1. Naikkan versi di semua manifest (tes `manifests` gagal bila ada yang tertinggal) dan **`versionCode` Android**.
2. Pastikan secret keystore Android dan secret `TAURI_SIGNING_PRIVATE_KEY*` terisi, dan kunci publik asli ada di `tauri.updater.conf.json`.
3. Jangan ubah `identifier` Tauri, `applicationId` Android, atau keystore. Sidik jari sertifikat saat ini: `52:FA:0F:A7:85:70:60:5D:C8:C0:47:2B:AF:C3:30:2F:AF:71:01:0D:EA:13:2A:F2:CF:70:EB:89:21:EE:05:13`. Verifikasi dengan `keytool -printcert -jarfile app-release.apk` sebelum mengumumkan rilis.
4. Jangan publikasikan sebagai *pre-release* bila ingin ditawarkan (`releases/latest` mengabaikannya). Tag harus `vMAJOR.MINOR.PATCH` murni.
5. Tulis `docs/releases/<tag>.md` (diwajibkan workflow).
6. Setelah rilis: unduh `latest.json` dari aset rilis dan pastikan `version` sama dengan tag dan ketiga URL mengarah ke aset yang ada. Tanda tangan harus mencatat `version:` yang sama (pembuat manifest menggagalkan rilis bila tidak).
7. Uji pembaruan dari rilis N ke N+1 di perangkat nyata sebelum mengumumkan (lihat [PANDUAN_PENGUJIAN.md](./PANDUAN_PENGUJIAN.md)).

Jaga nama aset: `*_x64-setup.exe`, `*.dmg`, `*.AppImage`/`*.deb`, `app-release.apk`, `SHA256SUMS.txt`; artefak pembaruan: `*_x64-setup.exe.sig`, `*.app.tar.gz(.sig)`, `*.AppImage.sig`. Nama aset harus hanya berisi huruf, angka, `.`, `_`, `-` (GitHub mengganti karakter lain dan memutus URL di `latest.json`).

## 6. Aturan migrasi data

1. Menaikkan versi IndexedDB wajib menulis `upgrade(db, oldVersion)` yang **tidak menghapus** store lama.
2. Tambahkan tes upgrade di `idbUpgrade.test.ts` dari fixture v1 ke versi baru. Fixture v1 jangan diubah.
3. Format brankas: naikkan `VAULT_VERSION`, pertahankan pembacaan versi lama.
4. Protokol sync: naikkan `PROTOCOL_VERSION`; sisi lama menolak dengan pesan "perbarui keduanya".
5. Penghapusan data hanya lewat tindakan eksplisit pengguna, tidak pernah efek samping update.

## 7. Mengubah sumber, host, atau perilaku update

Mengubah repo/host, menambah host ke CSP, melonggarkan konfirmasi, atau memberi capability `updater:*` ke WebView adalah perubahan keputusan: tulis ADR baru, perbarui `manifests.test.ts`, halaman `/privacy`, dan panduan pengguna.

## 8. Menjalankan lokal

```bash
cd frontend
npx vitest run src/__tests__/updates
npm run build && npx playwright test e2e/updates.spec.ts   # butuh server produksi di :3000
```
Di aplikasi Tauri/Android sungguhan pengecekan memakai GitHub nyata. Untuk mencoba dialog tanpa rilis baru, jalankan build dengan versi lebih rendah dari rilis terbaru di GitHub.
