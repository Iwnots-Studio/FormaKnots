# Panduan pengembang: cek pembaruan & kompatibilitas update

## Peta kode

```
frontend/src/
  app/updates/page.tsx                 rute /updates
  components/updates/UpdateApp.tsx     UI (kartu hasil, tombol, galat)
  components/platform/UpdateNetworkNote.tsx   catatan di /privacy
  lib/updates/
    constants.ts       repo, URL API, batas ukuran/waktu (tetap, tidak bisa dikonfigurasi)
    version.ts         parse + bandingkan semver, versi terpasang (NEXT_PUBLIC_APP_VERSION)
    githubReleases.ts  SATU-SATUNYA pemanggil fetch; validasi payload
    assets.ts          pilih aset per OS
    copy.ts            teks id/en
  lib/platform/
    nativeOs.ts        deteksi OS dari user agent (hanya native)
    openExternal.ts    daftar putih URL + pembuka (Tauri / Android / web)
apps/desktop/src-tauri/src/main.rs     perintah open_release_url (+ tes Rust)
apps/desktop/src-tauri/tauri.conf.json CSP connect-src: https://api.github.com
apps/mobile/android/.../MainActivity.java   openExternalUrl
```

## Aturan yang dijaga tes

| Tes | Menjaga |
| :--- | :--- |
| `__tests__/updates/hygiene.test.ts` | `fetch` hanya di `githubReleases.ts`; tidak ada storage/cookie/log/`dangerouslySetInnerHTML`; tidak ada efek yang memicu cek otomatis; vault/sync/reminders tidak mengimpor modul update |
| `__tests__/updates/manifests.test.ts` | semua versi manifest sama; `versionCode` bilangan bulat ≥ 3; identitas `id.iwnots.formaknot` tidak berubah; CSP Tauri hanya mengizinkan satu host eksternal |
| `__tests__/updates/idbUpgrade.test.ts` | DB v1 "emas" (history, reminders, vault, sync) tetap terbaca kode saat ini |
| `__tests__/updates/githubReleases.test.ts` | validasi payload, penolakan aset asing, batas waktu/pembatalan, kode galat |
| `__tests__/updates/openExternal.test.ts` | daftar putih URL, jalur Tauri/Android/web |
| `e2e/updates.spec.ts` | alur UI lengkap dengan GitHub di-mock; **nol permintaan sebelum tombol ditekan** |
| Rust `release_url_tests` (main.rs) | daftar putih URL di sisi native |

## Checklist rilis agar update tetap kompatibel

1. Naikkan versi di semua manifest (tes `manifests` akan gagal bila ada yang tertinggal).
2. **Naikkan `versionCode` Android** (harus lebih besar dari rilis sebelumnya; saat ini 3 di v0.3.0).
3. Jangan ubah `identifier` Tauri, `applicationId` Android, atau keystore. Jika secret keystore di GitHub Actions berubah, **APK tidak akan bisa menimpa versi lama**. Sidik jari sertifikat saat ini: `52:FA:0F:A7:85:70:60:5D:C8:C0:47:2B:AF:C3:30:2F:AF:71:01:0D:EA:13:2A:F2:CF:70:EB:89:21:EE:05:13`. Verifikasi dengan `keytool -printcert -jarfile app-release.apk` sebelum mengumumkan rilis.
4. Jangan publikasikan rilis sebagai *pre-release* bila ingin ditawarkan ke pengguna (`releases/latest` mengabaikannya, dan itu disengaja).
5. Tag harus `vMAJOR.MINOR.PATCH` murni. Tag dengan sufiks (`-rc1`) dianggap tidak valid dan tidak pernah ditawarkan.
6. Jaga nama aset: `*_x64-setup.exe`, `*.dmg`, `*.AppImage`/`*.deb`, `app-release.apk`, `SHA256SUMS.txt`. Mengubah pola nama berarti memperbarui `lib/updates/assets.ts` dan tesnya; bila aset tidak cocok, UI tetap menawarkan halaman rilis.
7. Tulis `docs/releases/<tag>.md` (diwajibkan workflow). Isinya juga yang ditampilkan sebagai catatan rilis (teks biasa).

## Aturan migrasi data

1. Menaikkan versi IndexedDB wajib menulis `upgrade(db, oldVersion)` yang **tidak menghapus** store lama.
2. Tambahkan tes upgrade di `idbUpgrade.test.ts` dari fixture v1 ke versi baru dengan data nyata. Fixture v1 jangan diubah.
3. Format brankas: naikkan `VAULT_VERSION`, pertahankan pembacaan versi lama, tulis ulang hanya setelah brankas berhasil dibuka.
4. Protokol sync: naikkan `PROTOCOL_VERSION`; sisi lama menolak dengan pesan "perbarui keduanya".
5. Penghapusan data hanya lewat tindakan eksplisit pengguna.

## Mengubah sumber update atau menambah pemasang otomatis

Mengubah repo/host, menambah host ke CSP, atau menambah pemasang otomatis adalah perubahan keputusan: tulis ADR baru (ganti ADR-006), perbarui `manifests.test.ts`, halaman `/privacy`, dan panduan pengguna. Untuk updater Tauri: butuh kunci minisign, `latest.json` dari CI, plugin updater, dan capability; kunci privat hilang berarti pengguna terkunci di versi lama, jadi rencanakan pencadangan kunci.

## Menjalankan lokal

```bash
cd frontend
npx vitest run src/__tests__/updates
npm run build && npx playwright test e2e/updates.spec.ts   # butuh server produksi di :3000
```
Di Tauri/Android sungguhan, `/updates` memakai GitHub nyata; untuk uji tanpa internet, pakai e2e (GitHub di-mock).
