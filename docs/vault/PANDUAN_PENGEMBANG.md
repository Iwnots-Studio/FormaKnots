# Panduan Pengembang Brankas

Untuk yang akan memelihara atau menambah fitur brankas. Baca juga [KEAMANAN.md](./KEAMANAN.md) dan aturan keamanan di `CLAUDE.md`.

## 1. Aturan yang tidak boleh dilanggar

1. Rahasia tidak keluar dari `vault.worker.ts` kecuali satu nilai saat reveal/copy.
2. Tidak ada jaringan: jangan menambah `fetch`, `XMLHttpRequest`, atau `navigator.sendBeacon` di `lib/vault/**` dan `components/vault/**`. Brankas tidak boleh menyentuh sidecar FastAPI. (Belum ada test otomatis; saran: tambahkan test yang memindai direktori itu.)
3. Ekspor sensitif tidak memanggil `addHistoryEntry`.
4. `lib/vault/domain` dan `lib/vault/crypto` tidak boleh mengimpor React, `runtime.ts`, atau `idb`. Perbedaan platform masuk lewat `lib/platform/`.
5. Tanpa CDN saat runtime; aset vendor di `frontend/public/vendor/`.
6. Jangan menulis `console.log` yang memuat data item. Error dari worker tidak boleh menyertakan data pengguna (lihat `serializeError`).
7. Teks UI bilingual (`id` default, `en`) di `components/vault/vaultCopy.ts`.

## 2. Peta kode

```
frontend/src/
  app/vault/                  layout.tsx (VaultSessionProvider, kunci saat keluar halaman), page.tsx
  lib/vault/
    crypto/    bytes · kdf · envelope · recoveryKey · format · totp     (murni, tanpa DOM)
    domain/    types · providerDetect · generator · validate · audit · csvImport · attachments
    core.ts    createVault · unlockWithPassword/Recovery · changeMasterPassword · rotateRecoveryKey · verifyMasterPassword
    ports.ts   VaultRepository (antarmuka penyimpanan)
    idbVaultRepository.ts      implementasi IndexedDB `formaknot_vault`
    worker/    vaultService (logika) · protocol (RPC) · vault.worker (entry) · client (sisi UI)
    VaultSessionContext.tsx    state sesi, timer idle, pengaturan, throttle
    idleLock.ts                IdleLockTimer murni (jam bisa diinjeksi)
    featureFlag.ts             isVaultSupported()
  lib/platform/clipboard.ts    copySensitive (hapus otomatis)
  lib/platform/appLifecycle.ts onAppBackgroundChange
  components/vault/            VaultApp · VaultWorkspace · UnlockCard · CreateVaultWizard · ItemList · ItemDetail ·
                               ItemEditor · PasswordGenerator · StrengthMeter · VaultToolsDialog · backupFile · ui · vaultCopy
  components/vault/attachments/ AttachmentPicker · AttachmentGallery · AttachmentViewer · AttachmentFileList · useAttachmentUrl
  components/home/PersonalSpaceSection.tsx
frontend/scripts/sync-vendor-assets.mjs      menyalin aset FFmpeg/Tesseract ke public/vendor
```

Titik sentuh di kode lama: `Navbar.tsx` (tautan `/vault`), `CommandPalette.tsx` (entri halaman; judul item **tidak** diindeks), `i18n/dictionaries.ts` (`navVault`), `app/page.tsx` (Ruang Pribadi), `mediaClient.ts` dan `ocrClient.ts` (aset lokal).

## 3. Alur data

```
UI (React) ──postMessage──► vault.worker.ts ──► VaultService ──► core/crypto
   ▲  hanya ringkasan/nilai tunggal                  │
   └──────────────────────────────────────────────── └──► VaultRepository ──► IndexedDB
```

- `client.ts` mengirim `{ id, method, args }` dan menunggu `{ id, ok, result | error }`.
- Metode yang diizinkan didaftar di `VAULT_METHODS` (`protocol.ts`): `status`, `create`, `unlock`, `unlockWithRecovery`, `resetPasswordWithRecovery`, `lock`, `list`, `audit`, `getSecret`, `getItem`, `getAttachment`, `totp`, `upsert`, `remove`, `markRotated`, `verifyPassword`, `changePassword`, `rotateRecovery`, `exportBackup`, `importBackup`, `importCsv`, `exportPlain`, `destroy`. Nama di luar daftar ditolak.
- `list` hanya mengembalikan ringkasan (judul, jenis, tag, penanda), bukan secret.
- Kode galat (`VaultErrorCode`): galat kripto (mis. `wrong_key`, `invalid_format`), galat state, `validation`, `internal`.

### Menambah metode RPC

1. Tambah metode di `VaultService` (`vaultService.ts`) dan uji di `service.test.ts`.
2. Tambah namanya ke `VAULT_METHODS` di `protocol.ts` (tipe `VaultMethod` otomatis ikut).
3. Ekspos lewat `VaultSessionContext.tsx` bila UI membutuhkannya.
4. Pastikan nilai kembalian tidak membawa secret kecuali memang tujuan metodenya.

Contoh nyata: `resetPasswordWithRecovery` dibuat atomik (buka dengan Recovery Key dan ganti password dalam satu operasi) setelah e2e menemukan balapan pada alur dua langkah.

## 4. Format data

Header (`meta/header`) memuat `format: "fkvault"`, `version: 1`, `kdf`, `recoverySalt`, `wraps.password`, `wraps.recovery`, `createdAt`, `updatedAt`. `validateHeader()` menolak format asing, versi tak dikenal, dan base64/tanggal tidak valid. Cadangan (`VaultExportFile`) membungkus header + `items` + `tombstones` dengan `kind: "backup"` dan `exportedAt`.

**Lampiran (v0.4.1)** tidak mengubah format atau `VAULT_VERSION`:

- Item menyimpan metadata di `attachments: AttachmentRef[]` (`id`, `name`, `mime`, `size`, `width?`, `height?`, `addedAt`). `toSummary` meneruskan metadata ini; bytenya tidak pernah ada di ringkasan.
- Byte disimpan di record terpisah `att_<uuid>` dengan payload `{ type: "fk-attachment", v: 1, id, itemId, mime, data(base64) }`, rev selalu 1 (tidak pernah diubah, hanya dibuat atau dihapus).
- `upsert(draft, added)`: `draft.attachments` = daftar lampiran lama yang dipertahankan (tanpa field ini = pertahankan semua; ref yang tidak dimiliki item diabaikan), `added` = berkas baru. Record item, record lampiran baru, dan tombstone lampiran yang dibuang ditulis dalam satu `putMany`.
- `remove` ikut men-tombstone lampiran. `importBackup` mendekripsi lampiran dengan kunci cadangan lalu mengenkripsi ulang dengan kunci brankas ini.
- `listItemRecords()` melewati rentang kunci `att_` saat unlock; `getRecord(id)` membaca satu lampiran. `getAttachment` hanya melayani id yang masih tercantum di salah satu item, dan memeriksa `itemId` di payload.
- Rendering diputuskan saat simpan: `sniffImageMime` (magic bytes) → gambar; selain itu `sanitizeFileMime` dan tidak pernah dirender. Lihat `isImageAttachment`.

**Mengubah format:** naikkan `VAULT_VERSION`, tambah jalur migrasi di `format.ts`, dan pertahankan kemampuan membaca versi lama. Jangan pernah mengubah makna AAD (`fkv1|id|rev`) tanpa versi baru.

## 5. Menambah jenis item atau field

1. Ubah tipe di `domain/types.ts`.
2. Ubah validasi di `domain/validate.ts` (batas panjang, tipe).
3. Tambah ke `ItemEditor`, `ItemDetail`, dan string di `vaultCopy.ts` (id dan en).
4. Bila relevan, tambahkan ke audit (`domain/audit.ts`) dan impor/ekspor.
5. Tambah test domain dan, bila mengubah alur, e2e.

Menambah provider API key: tambahkan pola awalan di `domain/providerDetect.ts` beserta test.

## 6. Pengaturan dan konstanta

| Hal | Nilai | Lokasi |
| :--- | :--- | :--- |
| Kunci otomatis | default 5; pilihan 1, 5, 15, 30 menit | `VaultSessionContext.tsx` (`AUTOLOCK_CHOICES`) |
| Penghapusan clipboard | default 30; pilihan 15, 30, 60, 90 detik | `CLIPBOARD_CHOICES` |
| Tenggang latar belakang | 60 detik | `BACKGROUND_GRACE_MS` |
| Percobaan gratis sebelum jeda | 5; lalu 2^n detik, maks 300 detik | `FAILURE_FREE_ATTEMPTS` |
| Reveal otomatis tertutup | 20 detik | `ItemDetail.tsx` (`REVEAL_MS`) |
| Argon2id default | m=65.536 KiB, t=3, p=1 | `crypto/kdf.ts` |
| PBKDF2 | 600.000 iterasi minimum | `crypto/kdf.ts` |
| Audit | 365 hari / 14 hari / 7 hari | `domain/audit.ts` (`DEFAULT_AUDIT`) |
| Generator | panjang 8–128, default 20 | `domain/generator.ts` |
| Panjang master password minimum | 10 | `core.ts` (`MIN_MASTER_PASSWORD_LENGTH`) |
| Ukuran gambar maksimal | 5 MB | `domain/attachments.ts` (`MAX_IMAGE_BYTES`) |
| Ukuran berkas maksimal | 25 MB | `MAX_FILE_BYTES` |
| Lampiran per item | 20 | `MAX_ATTACHMENTS_PER_ITEM` |

## 7. Pengujian

```powershell
cd frontend
npm test                      # Vitest: 145 test (80 brankas) di src/__tests__/
npm run lint
npx tsc --noEmit
npm run build:native          # memastikan /vault ter-export dan worker terbundel
```

Cakupan test brankas (`src/__tests__/vault/`):

| File | Menguji |
| :--- | :--- |
| `crypto.test.ts` | Vektor uji Argon2id dan PBKDF2, round-trip envelope, 1 byte diubah gagal, record ditukar gagal, password salah gagal, header rusak/versi asing |
| `totp.test.ts` | Vektor RFC 6238 Appendix B, parser `otpauth://` |
| `domain.test.ts` | Generator, deteksi provider, validasi, audit, impor CSV |
| `idleLock`/sesi | Tidak ada test khusus saat ini; hanya tercakup e2e |
| `service.test.ts` | Alur lengkap `VaultService`, termasuk reset dengan Recovery Key dan canary "tidak ada plaintext di penyimpanan" |
| `featureFlag.test.ts` | Web false; tauri/capacitor true; produksi dengan flag dev false |

Uji e2e (browser sungguhan, bukan `fake-indexeddb`):

```powershell
$env:NEXT_PUBLIC_VAULT_DEV = "1"; npm run dev      # terminal 1
$env:VAULT_E2E = "1"; npx playwright test e2e/vault.spec.ts   # terminal 2
```

Spec dilewati bila `VAULT_E2E` tidak diset. Saat ini e2e terakhir dijalankan 27/27 di Chrome, mencakup: buat brankas, simpan login dan API key, salin, kunci/buka, reset lewat Recovery Key, nol request jaringan keluar, dan tidak ada scroll horizontal di 375 px.

**Menjalankan test brankas dengan Argon2id lambat:** test memakai parameter murah lewat injeksi `deps.kdf`; jangan menurunkan parameter produksi.

## 8. Checklist PR yang menyentuh brankas

- [ ] `npm test`, `npm run lint`, `npx tsc --noEmit` hijau
- [ ] Tidak ada `fetch`/jaringan baru di `lib/vault/**`
- [ ] Tidak ada rahasia di log, pesan galat, atau URL
- [ ] Teks baru ada di `id` dan `en`
- [ ] Target sentuh ≥ 44 px, tombol ikon punya `aria-label`
- [ ] Perubahan format punya migrasi dan test
- [ ] `docs/CHANGELOG.md` dan `docs/WORKLOG.md` diperbarui
- [ ] Commit memakai Conventional Commits: `feat(vault): …`, `fix(vault): …`
