# Panduan Pengembang — Sinkronisasi

## Struktur kode

```
frontend/src/lib/sync/
  types.ts         SyncDomain, ManifestEntry, SyncItem, DomainAdapter, Transport, SyncError
  merge.ts         remoteWins, planWant (LWW per item, tombstone menang di waktu sama)
  tombstones.ts    penanda hapus (IDB `formaknot_sync`), TombstoneStore yang bisa disuntik untuk tes
  secureChannel.ts secureTransport (HKDF + AES-GCM, counter, fragmentasi), confirmationCode
  protocol.ts      runSync: HELLO -> per domain MANIFEST -> WANT -> ITEM/CHUNK/ITEM_END -> DONE
  signaling.ts     encode/decodeOffer (FK5., baca juga FK1.), encode/decodeAnswer (FK6., baca juga FK2.)
  compactSdp.ts    SDP <-> bentuk biner ringkas (ufrag, pwd, fingerprint, kandidat host)
  webrtc.ts        createHost / createJoiner, isWebRtcAvailable (iceServers: [])
  camera.ts        acquireCamera(deviceId?) / listCameras / stopCamera (selalu atas permintaan)
  session.ts       availableDomains, buildAdapters, deviceLabel, secureLink, runPairedSync
  copy.ts          teks UI id/en
  testing.ts       memoryPipe() untuk tes tanpa WebRTC
  adapters/{vault,reminders,settings,history}.ts
frontend/src/lib/reminders/prefsStamp.ts   cap waktu preferensi pengingat
frontend/src/components/sync/              SyncApp, SyncScope, SyncReportView, QrCode, QrScanner
frontend/src/app/sync/page.tsx             rute (noindex; disallow di robots.ts)
```

Aturan lapisan: `protocol.ts` murni TypeScript di atas antarmuka `Transport`, sehingga diuji dengan kanal in-memory. WebRTC hanya muncul di `webrtc.ts` dan `session.ts`. Perbedaan platform tetap lewat `lib/platform/` (`deviceLabel` memakai `getPlatformKind`). Komponen baru harus kecil; jangan menambah ke `ToolWorkspace.tsx`.

## Format kode pairing

Bentuk baru (dipakai sejak addendum 5):

- `FK5.<base64url(S(16) | body)>` tuan rumah ke penyambung. `FK6.<base64url(body | tag(8))>` penyambung ke tuan rumah, `tag = HMAC(S, "fks5|reply|" + body)[0..8]`. Salt AES-GCM = `deriveSalt(S)`; kredensial ICE = `iceCredentials(S, "host"|"joiner")` (`pairingKeys.ts`). Balasan untuk tawaran FK1 memakai FK2.
- `body`: `flags(1)` (bit0/1 = ufrag/pwd disimpan terkemas, bit2 = kredensial diturunkan sehingga ufrag/pwd tidak ada, bit3-7 = jumlah kandidat), `len+ufrag`, `len+pwd` (hanya bila tidak diturunkan), `fingerprint(32)`, lalu kandidat `type(1) addr port(2)` (0 = IPv4, 1 = UUID mDNS, 2 = IPv6). Pemangkasan: IPv4 (maks. 6), jika tidak ada mDNS (maks. 2), jika tidak ada IPv6 (maks. 2). Kerangka SDP dibangun ulang di `sdpFromCompact` (role menentukan `a=setup`).
- Tes: `__tests__/sync/compactSignaling.test.ts` (SDP Chromium asli, IPv6/mDNS, kredensial non-base64, penyisipan baris, mutasi MAC, batas ukuran), `pairingWindow.test.ts` (jendela 30 menit, `expired`, gagal cepat), `signaling.test.ts` (format FK1/FK2 lama).

Bentuk lama (masih dapat dibaca):

- `FK1.<base64url(deflate-raw(JSON{v, sdp, s, salt}))>` dari tuan rumah ke penyambung (`s` = rahasia 32 byte, `salt` = 16 byte).
- `FK2.<base64url(deflate-raw(JSON{v, sdp, mac}))>` dari penyambung ke tuan rumah; `mac = HMAC(S, "fks1|answer|" + sdp)`.
- Batas panjang 12.000 karakter; versi `v` harus cocok. QR dirender 480 px (288 px tidak terbaca balik).
- Dekode memakai `decodeOffer`/`decodeAnswer` yang melempar `SyncError("protocol" | "version" | "integrity")`.

## Kanal aman

- Kunci per arah: `HKDF-SHA256(S, salt, "fks1|a2b" | "fks1|b2a")` -> AES-256-GCM. IV = 4 byte nol + counter 64-bit; AAD `fks1|frame`. Counter harus naik ketat (anti-replay).
- Satu pesan di kabel maksimum 16 KiB. Frame logis lebih besar dipecah (payload fragmen 16359 byte, flag 0 = akhir / 1 = lanjut) dan dirakit ulang di penerima (batas 32 MiB).
- `confirmationCode(S, salt)` -> 6 digit via HKDF `fks1|confirm`.

## Protokol

Tipe frame: `HELLO=1, MANIFEST=2, WANT=3, ITEM=4, CHUNK=5, ITEM_END=6, DONE=7`.

1. `HELLO {v:1, device, domains}`; domain efektif = irisan kedua sisi.
2. Tiap domain: tukar `MANIFEST`; panggil `adapter.preflight(remote)` (bisa memblokir domain, mis. `vault_conflict`); hitung `planWant`; kirim `WANT {ids}`.
3. Pengirim membalas `ITEM` + `CHUNK` (48 KiB) + `ITEM_END {sha256}`; penerima memverifikasi hash, ukuran (`maxItemBytes`, default 64 MiB), dan bahwa item memang diminta, lalu `adapter.apply`.
4. `DONE` -> `SyncReport` (received/sent/applied/skipped/blocked per domain).

Penggabungan (`remoteWins`): bandingkan `ts` ISO; tombstone vs item hidup dengan `ts` sama -> tombstone menang; keduanya hidup dengan `ts` sama -> identik, tidak dikirim. Tombstone lebih tua tidak menghapus item hidup yang lebih baru.

## Adapter per domain

| Domain | ID item | `ts` | Payload | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `vault` | id record, dan `~header` | `updatedAt` record / header | `EncryptedRecord` / header tanpa `quick` | `tag` pada header = `createdAt` untuk `preflight`; beda tag -> `vault_conflict`. Blok `quick` lokal dipertahankan. `header.updatedAt` hanya naik untuk perubahan header yang dibagikan |
| `reminders` | id pengingat | `updatedAt` | JSON | Tombstone dicatat oleh `idbReminderRepository.remove/removeMany/clear` |
| `settings` | `preset:<id>`, `prefs:reminders` | `createdAt` preset; cap waktu `formaknot_reminder_prefs_ts` | JSON | Daftar putih. `osNotifications` tidak pernah ikut |
| `history` | id riwayat | `createdAt` | `[u32 BE metaLen][meta JSON][blob]` | Batas 25 MB per item (`HISTORY_MAX_ITEM_BYTES`); item di atas batas tidak diiklankan di manifest; mati bawaan. Ekspor sensitif tidak pernah masuk riwayat |

## Menambah jenis data baru

1. Tambah nilai ke `SyncDomain`/`SYNC_DOMAINS` di `types.ts`.
2. Implementasikan `DomainAdapter` (`manifest`, `read`, `apply`; opsional `preflight`, `maxItemBytes`) di `adapters/<nama>.ts`. `apply` harus idempoten dan menerapkan LWW sendiri terhadap data lokal.
3. Daftarkan di `availableDomains` dan `buildAdapters` (`session.ts`), tambah label/hint di `copy.ts` (id **dan** en).
4. **Wajib** memanggil `recordTombstone(domain, id)` di setiap jalur hapus yang belum punya penanda hapus; tanpa itu penghapusan tidak akan sampai ke perangkat lain.
5. Tambah tes di `__tests__/sync/` (campur, hapus, idempoten pada run kedua).
6. Aturan keamanan proyek tetap berlaku: data kredensial hanya boleh berupa ciphertext; ekspor sensitif tidak memanggil `addHistoryEntry`.

## Pengujian

```bash
cd frontend
npx vitest run src/__tests__/sync   # protokol, kanal aman, signaling, adapter pengingat & brankas
npm test                            # seluruh suite (175 tes pada v0.3.0)
npx tsc --noEmit && npm run lint
```

E2E WebRTC asli antara dua konteks Chrome (kamera palsu), terhadap server yang berjalan:

```bash
NEXT_PUBLIC_VAULT_DEV=1 npm run build && <jalankan server produksi di :3000>
SYNC_E2E=1 CHROME_PATH=/usr/bin/google-chrome npx playwright test e2e/sync.spec.ts
```

Catatan: dev server (`next dev`) tidak selalu terhidrasi di sandbox CI; gunakan build produksi. Bila `fonts.googleapis.com` tidak terjangkau saat build lokal, stub font di `layout.tsx` hanya untuk build lokal dan **jangan di-commit**.

Cakupan yang belum ada: tes unit adapter `settings` (hanya jalur preset di e2e), riwayat dengan blob besar, dan semua uji di perangkat nyata ([CHECKLIST_UJI_PERANGKAT.md](./CHECKLIST_UJI_PERANGKAT.md)).

## Aturan yang tidak boleh dilanggar

- Jangan menambah `iceServers` (STUN/TURN) atau permintaan jaringan lain: itu melanggar tujuan "tanpa server" dan ADR-005.
- Jangan memuat sesi brankas di halaman Sinkron; adapter brankas hanya membaca dan menulis ciphertext lewat `IdbVaultRepository`.
- Jangan mengirim `header.quick`, kunci, atau plaintext.
- Setiap teks UI dwibahasa (`id` bawaan, `en`) di `copy.ts`; galat memakai `role="alert"`; tombol async dinonaktifkan saat memproses.
- Android: izin `CAMERA` ada di `AndroidManifest.xml` dengan `uses-feature camera required=false` agar perangkat tanpa kamera tetap bisa memasang aplikasi.
- Dependensi baru fitur ini: `qrcode`, `jsqr` (dibundel, tanpa CDN), `@types/qrcode`.
