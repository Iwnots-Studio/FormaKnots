# Panduan pengujian: cek pembaruan & kompatibilitas update

## Otomatis (sudah dijalankan 2026-12-07)

| Perintah | Hasil |
| :--- | :--- |
| `npx vitest run` | 225 lulus (50 baru untuk pembaruan) |
| `npx tsc --noEmit` / `npm run lint` | bersih |
| `npm run build` | sukses; rute `/updates` terbit statis |
| `npx playwright test e2e/updates.spec.ts` | 6 lulus (GitHub di-mock) |
| `rustc --test` pada fungsi validasi URL | 2 lulus (diekstrak terpisah) |

**Uji mutasi** (penjaga benar-benar gagal bila aturan dilanggar): menambah `useEffect` yang memanggil cek, menambah `fetch` liar, melebarkan CSP, mengubah `versionName`/`applicationId`, dan mengimpor modul update dari vault, masing-masing membuat tes yang relevan gagal; berkas dipulihkan setelahnya.

**Belum terverifikasi:** kompilasi Rust penuh (`cargo build` Tauri) dan Java `MainActivity` (CI rilis akan mengompilasinya); perilaku di Windows/macOS/Linux/Android sungguhan; CSP Tauri sungguhan (e2e berjalan di browser biasa, tidak menerapkan CSP Tauri).

## Manual di perangkat (checklist)

Gunakan **dua build berurutan** (mis. rilis N dan N+1) agar ada versi baru untuk dideteksi.

### Semua platform
- [ ] A1 Buka Pembaruan tanpa menekan apa pun, pantau lalu lintas (Wireshark/`adb`/Fiddler): **nol** permintaan ke GitHub.
- [ ] A2 Tekan **Cek pembaruan**: tepat satu permintaan ke `api.github.com`, lalu diam.
- [ ] A3 Mode pesawat → tekan cek: pesan "Tidak dapat terhubung", tombol **Cek lagi** aktif, aplikasi lain tetap berfungsi.
- [ ] A4 Cek berulang cepat sampai terkena rate limit (opsional): pesan khusus muncul.

### Windows (Tauri) — memeriksa CSP dan perintah native
- [ ] W1 Cek berhasil (membuktikan `connect-src` memperbolehkan `api.github.com`; bila gagal "Tidak dapat terhubung" padahal online, CSP memblokir).
- [ ] W2 Tombol Unduh membuka browser bawaan ke unduhan `…_x64-setup.exe`.
- [ ] W3 Pasang di atas versi lama (tanpa menghapus data): brankas, pengingat, riwayat, preset **tetap ada**; brankas terbuka dengan password lama.

### Android (Capacitor)
- [ ] D1 Cek berhasil dan tombol Unduh membuka browser/pengunduh ke `app-release.apk`.
- [ ] D2 Pasang APK baru di atas yang lama: tidak ada pesan "paket bertentangan"; data tetap ada (ini membuktikan tanda tangan dan `versionCode`).
- [ ] D3 Pastikan tidak ada izin baru yang diminta setelah pemasangan.

### Kompatibilitas data
- [ ] K1 Buat brankas + pengingat + preset di versi lama, perbarui, lalu verifikasi semuanya.
- [ ] K2 Sinkronkan dua perangkat dengan versi berbeda: harus muncul pesan "versi tidak cocok, perbarui keduanya" (bukan kerusakan data).
- [ ] K3 Buka cadangan `.fkvault` buatan versi lebih baru di versi lama: ditolak dengan pesan versi, tanpa mengubah brankas.

Catat hasil dan perangkat/versi OS di `docs/WORKLOG.md`.
