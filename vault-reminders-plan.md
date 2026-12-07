# Plan: Brankas Kredensial, API Key & Pengingat Tenang

## Status (2026-12-07)
- Selesai & teruji: M0 (kecuali verifikasi T0.1 di Windows), M1, M2, M3. Vitest 89/89, e2e brankas 27/27 di Chrome, `tsc`/`eslint` bersih, `build:native` lulus.
- `[~]` T0.1: CSP sudah dipasang, tetapi belum diuji di `tauri dev` (butuh Windows + Rust).
- M4 (Pengingat) selesai dan diuji di browser — lihat docs/reminders/. Belum diverifikasi: notifikasi latar belakang Android (dependensi Capacitor belum ditambahkan).
- Belum dikerjakan: M5 (pengerasan native: quick unlock, FLAG_SECURE, clipboard sensitif), M6.

## Goal
Menambahkan brankas password/API key terenkripsi lokal (zero-knowledge) dan sistem pengingat bertingkat ke FormaKnot, tanpa jaringan dan tanpa melewati sidecar FastAPI.
Desain lengkap: [`docs/ARCHITECTURE_VAULT_REMINDERS.md`](docs/ARCHITECTURE_VAULT_REMINDERS.md).

## Aturan selama implementasi
- Rahasia tidak pernah keluar dari `vault.worker.ts` kecuali saat reveal/copy satu field.
- Tidak ada `fetch` di `lib/vault/**` dan `lib/reminders/**` (dicek oleh test).
- Ekspor brankas tidak pernah memanggil `addHistoryEntry`.
- Setiap milestone selesai dengan `npm test` + `npm run lint` hijau dan satu commit `feat(vault): …` / `feat(reminders): …`.

## M0 — Hardening prasyarat (wajib sebelum brankas dirilis)
- [~] T0.1 Isi `app.security.csp` di `apps/desktop/src-tauri/tauri.conf.json` (lihat §2 S1) → Verify: `npm run tauri dev`, jalankan 1 tool per kategori + `/studio` + `/pipeline`, console tanpa pelanggaran CSP; `fetch("https://example.com")` dari devtools ditolak.
- [x] T0.2 Salin `@ffmpeg/core@0.12.6/dist/umd/*` ke `frontend/public/vendor/ffmpeg/core/` lewat script `postinstall`, ganti `baseURL` di `mediaClient.ts:80` → Verify: matikan jaringan, konversi video mode Browser berhasil; test Playwright memastikan 0 request ke `unpkg.com`.
- [x] T0.3 Bundel worker/core/traineddata Tesseract ke `public/vendor/tesseract/` dan set path di `ocrClient.ts` → Verify: OCR jalan saat offline; 0 request ke `cdn.jsdelivr.net`.
- [x] T0.4 `android:allowBackup="false"` (atau `dataExtractionRules`) di `AndroidManifest.xml` → Verify: build APK lolos, `aapt dump xmltree` menunjukkan nilai baru.
- [x] T0.5 `lib/vault/featureFlag.ts` → `isVaultSupported()` true hanya untuk `tauri`/`capacitor` (+ `next dev` dengan `NEXT_PUBLIC_VAULT_DEV=1`) → Verify: unit test web=false, tauri=true, capacitor=true, produksi+flag dev=false.

## M1 — Inti kripto (TypeScript murni, `lib/vault/crypto/`)
- [x] T1.1 `kdf.ts`: Argon2id (`hash-wasm`), kalibrasi durasi, fallback PBKDF2-SHA256 600k → Verify: Vitest lulus vektor uji Argon2id RFC 9106 & PBKDF2 RFC 7914/6070.
- [x] T1.2 `envelope.ts`: generate/wrap/unwrap VK, HKDF per item, AES-256-GCM dengan AAD `fkv1|id|rev` → Verify: test round-trip, 1 byte diubah → gagal, record ditukar antar id → gagal, password salah → gagal.
- [x] T1.3 `recoveryKey.ts` + `format.ts` (validasi header v1, hook migrasi) → Verify: header rusak/versi asing ditolak dengan error yang jelas.
- [x] T1.4 `totp.ts` (RFC 6238, SHA1/256/512, parser `otpauth://`) → Verify: lulus vektor uji Appendix B RFC 6238.

## M2 — Sesi & penyimpanan
- [x] T2.1 `idbVaultRepository.ts`: DB `formaknot_vault` (store `meta`, `items`, `tombstones`) → Verify: test dengan `fake-indexeddb`.
- [x] T2.2 `worker/vault.worker.ts` + `protocol.ts` (RPC bertipe: create, unlock, lock, list, getSecret, upsert, delete, export, audit) → Verify: test bahwa `list` tidak pernah mengembalikan field rahasia.
- [x] T2.3 `VaultSessionContext.tsx`: auto-lock (idle, `visibilitychange`, `appStateChange`), `worker.terminate()` saat lock → Verify: Vitest fake timers, terkunci tepat setelah 5 mnt idle.
- [x] T2.4 Test "canary": simpan rahasia `CANARY-7f3a…`, dump seluruh IndexedDB + `localStorage` → Verify: string canary tidak ditemukan di mana pun.

## M3 — UI Brankas (`/vault`)
- [x] T3.1 `CreateVaultWizard` + `UnlockCard` → Verify: e2e buat brankas, Recovery Key wajib dikonfirmasi, unlock salah menampilkan `role="alert"`.
- [x] T3.2 `ItemList` + `ItemDetailPanel` (2 panel ≥1024px, 1 panel di 375px) → Verify: screenshot 375/768/1440 light & dark tanpa scroll horizontal.
- [x] T3.3 `LoginEditor` (+ TOTP dengan hitung mundur), `ApiKeyEditor` (deteksi provider, environment, kedaluwarsa, rotasi), `SecureNoteEditor`, `GeneratorPopover` → Verify: unit test `providerDetect.ts` & generator tanpa bias (chi-square sederhana).
- [x] T3.4 `SecretField` (reveal 20 dtk, copy + auto-clear 30 dtk) → Verify: e2e clipboard kosong setelah 30 dtk (Playwright `grantPermissions`).
- [x] T3.5 Navbar, section "Ruang Pribadi" di beranda, entri CommandPalette, i18n `id`/`en` → Verify: palette tidak menampilkan judul item brankas.
- [x] T3.6 Ekspor/impor `.fkvault` + ekspor CSV/.env dengan re-auth → Verify: impor ke brankas baru menghasilkan jumlah & isi sama; riwayat `/history` tidak bertambah.
- [x] T3.7 Impor CSV Chrome/Edge & Bitwarden (`csvImport.ts`, parser RFC 4180 dengan kutipan & baris baru) → Verify: fixture tiap format menghasilkan item yang benar; baris rusak dilaporkan, tidak menggagalkan impor.

## M4 — Pengingat (`lib/reminders/`, `/reminders`)
- [ ] T4.1 Domain murni: `recurrence.ts`, `quietHours.ts`, `escalation.ts` (coalesce, cap harian) → Verify: test jam tenang melewati tengah malam, akhir bulan (31 → 30/28), coalesce 10 mnt.
- [ ] T4.2 `idbReminderRepository.ts`, `RemindersProvider` (tick 60 dtk), `Toast.tsx`, `ReminderBell`, `ReminderDrawer`, `TodayStrip`, `ReminderEditor` → Verify: e2e pengingat jatuh tempo memunculkan titik + toast, "Tunda besok pagi" memindahkan ke digest.
- [ ] T4.3 Pengingat turunan brankas (kedaluwarsa/rotasi/umur password) berteks generik → Verify: teks notifikasi tidak memuat judul/provider item.
- [ ] T4.4 Adapter Capacitor `@capacitor/local-notifications` (2 channel, izin saat pertama perlu, jadwal ≤50 terdekat) → Verify: di HP Android 13+, notifikasi muncul saat app ditutup; tanpa suara di channel "tenang".
- [ ] T4.5 Adapter Tauri: `tauri-plugin-notification`, tray, `autostart` opt-in, scheduler Rust `reminders.rs` → Verify: jendela ditutup ke tray, notifikasi tetap muncul; tanpa opt-in, catch-up saat dibuka.

## M5 — Pengerasan native
- [ ] T5.1 Quick unlock: `keystore.rs` (`keyring`) & plugin biometrik Capacitor; master password wajib tiap 14 hari/setelah restart → Verify: unlock biometrik gagal setelah ganti master password.
- [ ] T5.2 `FLAG_SECURE` saat di `/vault`, clipboard `EXTRA_IS_SENSITIVE` (Android 13+) via `MainActivity.java` → Verify: screenshot Android di `/vault` hitam.
- [ ] T5.3 (opsional) Pengecualian riwayat clipboard Windows (`CanIncludeInClipboardHistory = 0`) → Verify: Win+V tidak menampilkan nilai yang disalin.

## M6 — Verifikasi (terakhir)
- [ ] `cd frontend && npm test && npm run lint && npx playwright test` hijau; `npm run build:native` lengkap.
- [ ] Test jaringan nol: Playwright `page.route("**/*")` mencatat 0 request non-`self` selama alur brankas & pengingat.
- [ ] Uji manual Windows (`build-release.ps1`) & Android release APK: buat → isi → lock → unlock → copy → ekspor → impor.
- [ ] Review keamanan oleh agen/orang terpisah atas diff M1–M5 (fokus `lib/vault/**`, `main.rs`, `MainActivity.java`).
- [ ] Perbarui `docs/ARCHITECTURE.md`, `docs/CHANGELOG.md`, `docs/PREVIEW.md` (screenshot baru), `README.md`.

## Done When
- [ ] Rahasia tidak ditemukan dalam bentuk plaintext di storage mana pun (test canary hijau).
- [ ] Brankas berjalan offline penuh di Windows & Android; mati total di web.
- [ ] Pengingat muncul sesuai tangga eskalasi, menghormati jam tenang & batas harian, dan teksnya tidak membocorkan isi brankas.

## Catatan
- Urutan wajib: M0 → M1 → M2. M3 dan M4.1–M4.2 bisa paralel setelah M2. M5 paling akhir sebelum M6.
- Keputusan cakupan v1 (§12): TOTP & impor CSV masuk, Windows + Android dulu (iOS menyusul), brankas di web mati total.
