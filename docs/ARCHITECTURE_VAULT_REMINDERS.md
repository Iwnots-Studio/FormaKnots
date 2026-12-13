# Arsitektur: Brankas Kredensial, API Key & Pengingat Tenang — FormaKnot

> Status: **Accepted** · Tanggal: 2026-12-06 · Cakupan: `frontend/`, `apps/desktop/`, `apps/mobile/` (backend Python **tidak** disentuh)
> Plan eksekusi: [`../vault-reminders-plan.md`](../vault-reminders-plan.md)

## 0. Ringkasan

- **Semua kriptografi berjalan di klien**, di dalam satu *Dedicated Web Worker* (`vault.worker.ts`). Kunci brankas tidak pernah ada di main thread, tidak pernah dikirim ke sidecar FastAPI, dan tidak pernah lewat jaringan.
- **Hierarki kunci 3 lapis**: Master Password → (Argon2id) → KEK → membuka **Vault Key (VK)** acak 256-bit → (HKDF per item) → AES-256-GCM per record. Ganti password cukup membungkus ulang VK.
- **Hexagonal (ports & adapters)**: domain & crypto murni TypeScript (satu kode untuk Web/Tauri/Capacitor); hal yang beda per platform (keychain OS, notifikasi, clipboard, layar aman) masuk adapter di `lib/platform/`.
- **Pengingat dipisah dari brankas** supaya tetap bisa berbunyi saat brankas terkunci; teks notifikasi untuk item brankas **selalu generik** ("1 API key perlu dirotasi"), tanpa nama layanan.
- **Ada pekerjaan prasyarat**: CSP Tauri masih `null` dan FFmpeg core diunduh dari `unpkg.com` saat runtime. Keduanya harus beres sebelum brankas dikirim (§2).

---

## 1. Kondisi Codebase Saat Ini (ringkasan onboarding)

| Layer | Teknologi | Catatan relevan |
| :--- | :--- | :--- |
| UI | Next.js 16 App Router, React 19, Tailwind v4, `lucide-react` | Satu codebase → web (SSR/standalone) & native (`output: "export"` ke `frontend/out/`) |
| Storage klien | `idb` (IndexedDB `formaknot_local_history`), `localStorage` | Riwayat menyimpan **blob hasil dalam bentuk plaintext**; preset & token worker di `localStorage` |
| Platform adapter | `frontend/src/lib/platform/runtime.ts` | Deteksi `web` / `tauri` / `capacitor`, `saveExportedBlob()`, `workerFetch()` |
| Desktop | Tauri v2 (`apps/desktop/src-tauri/src/main.rs`) | Plugin: hanya `dialog`. Sidecar PyInstaller di loopback + `X-FormaKnot-Token` |
| Mobile | Capacitor 7 (`apps/mobile/`), bridge Java `FormaKnotAndroid` di `MainActivity.java` | Filesystem + Share; `allowBackup="true"`, `usesCleartextTraffic="true"` |
| Backend | FastAPI (`backend/src/omniforge/`) | Ephemeral workspace, TTL sweeper — **tidak dipakai untuk fitur baru** |

**Pola yang diikuti fitur baru:**
- Logika di `src/lib/<domain>/`, UI di `src/components/<domain>/`, route di `src/app/<route>/page.tsx`.
- Teks bilingual `id`/`en` (dictionaries + pola `locale === "id" ? … : …`).
- Design system: kanvas slate, aksen `blue-600`, border `1px`, kartu `rounded-xl`, ikon `lucide-react`, target sentuh `min-h-[44px]`, angka/kunci pakai `font-mono` (JetBrains Mono).
- Konvensi commit: Conventional Commits dengan scope (`feat(mobile): …`).
- Utang teknis yang **jangan ditiru**: `ToolWorkspace.tsx` (4.172 baris). UI brankas dipecah menjadi komponen kecil.

---

## 2. Temuan Keamanan pada Kode Saat Ini (prasyarat)

Brankas menyimpan data paling sensitif di aplikasi. Karena berbagi origin dan WebView dengan 40 tool yang memproses file tak tepercaya, beberapa hal yang sekarang "cukup aman" berubah jadi wajib.

| # | Temuan | Lokasi | Tingkat | Tindakan |
| :-: | :--- | :--- | :-: | :--- |
| S1 | CSP dimatikan (`"csp": null`) di Tauri | `apps/desktop/src-tauri/tauri.conf.json` | **Tinggi** | Pasang CSP ketat (`default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:*`, `worker-src 'self' blob:`). Uji ke-40 tool. |
| S2 | FFmpeg core (JS + WASM) diunduh dari `https://unpkg.com/@ffmpeg/core@0.12.6` saat runtime, tanpa verifikasi integritas, lalu dieksekusi di worker *same-origin* (punya akses IndexedDB) | `frontend/src/lib/client-engines/mediaClient.ts:80` | **Tinggi** | Self-host di `public/vendor/ffmpeg/core/` (sudah ada folder `vendor/ffmpeg`). Juga bertentangan dengan klaim "offline". |
| S3 | `Tesseract.recognize()` dipanggil tanpa `workerPath`/`corePath`/`langPath`, sehingga memakai lokasi CDN bawaan tesseract.js (worker, core WASM, dan data bahasa diunduh saat runtime) | `frontend/src/lib/client-engines/ocrClient.ts:9,37` | Sedang | Bundel worker, core, dan `eng`/`ind` traineddata ke `public/vendor/tesseract/`, lalu set path-nya. |
| S4 | `android:allowBackup="true"` → IndexedDB ikut backup cloud/adb | `apps/mobile/android/app/src/main/AndroidManifest.xml` | Sedang | `allowBackup="false"` atau `dataExtractionRules` yang mengecualikan WebView storage. Ciphertext brankas aman, tapi riwayat & pengingat tidak. |
| S5 | Hasil tool disimpan ke riwayat (`addHistoryEntry`) sebagai blob plaintext | `frontend/src/lib/storage/historyDb.ts` | Sedang (untuk fitur baru) | Ekspor brankas (CSV/.env) **wajib melewati** riwayat. Ekspor Capacitor menulis ke cache dir → hapus setelah share. |
| S6 | Token worker kustom disimpan plaintext di `localStorage` | `runtime.ts` (`formaknot_custom_worker_token`) | Rendah | Setelah brankas ada, opsi simpan token ini di brankas. |
| S7 | Build web di-host (Vercel/Cloudflare) | `docs/DEPLOYMENT.md` | **Tinggi untuk brankas** | Di web ter-host, server bisa mengirim JS berbeda di setiap kunjungan → tidak ada jaminan zero-knowledge. Brankas **mati by default** di build web ter-host (lihat ADR-004). |

**Catatan penerapan S1 (CSP Tauri)** — ada beberapa hal yang mudah salah:
- Export statis Next.js menyisipkan `<script>` inline (`self.__next_f.push(...)`). Tauri v2 menambahkan hash script/style inline ke CSP saat build; jangan menambah `'unsafe-inline'` ke `script-src`. Bila hash `style-src` membuat `'unsafe-inline'` diabaikan dan style rusak, gunakan `dangerousDisableAssetCspModification: ["style-src"]` hanya untuk `style-src`.
- Kebutuhan minimum yang terlihat dari kode: `img-src 'self' blob: data:`, `media-src 'self' blob:`, `worker-src 'self' blob:` (ffmpeg.wasm & pdf.js), `script-src 'self' 'wasm-unsafe-eval'`.
- `connect-src` yang hanya mengizinkan `127.0.0.1` **memblokir Worker LAN kustom** dari `WorkerConnectionCard` di desktop. Putuskan: hilangkan opsi itu di desktop, atau izinkan rentang privat secara eksplisit.

---

## 3. Model Ancaman

**Dilindungi:**
- Laptop/HP hilang atau dicuri, disk/backup tersalin → data hanya ciphertext; serangan offline diperlambat Argon2id.
- File berbahaya yang diproses tool (PDF/HTML/EPUB/Markdown) atau dependensi pihak ketiga yang terkompromi → VK ada di worker terisolasi, bukan di `window`; CSP membatasi exfiltrasi.
- Intip layar / screen recording → nilai rahasia tersembunyi default, `FLAG_SECURE` Android pada layar brankas.
- Clipboard bocor → auto-clear, penanda *sensitive* di Android 13+, pengecualian riwayat clipboard Windows (v2).
- Notifikasi di layar kunci → teks generik, visibilitas `private`.

**Di luar cakupan (harus jujur ke pengguna):**
- Malware/keylogger yang berjalan sebagai user yang sama, atau OS yang sudah terkompromi.
- Forensik memori saat brankas **sedang terbuka**. JavaScript tidak bisa menjamin penghapusan string dari memori; mitigasi best-effort: rahasia hanya didekripsi saat diminta, buffer di-`fill(0)`, worker di-`terminate()` saat lock.
- Lupa master password **dan** kehilangan Recovery Key → data tidak bisa dipulihkan (konsekuensi zero-knowledge).

---

## 4. Keputusan Arsitektur (ADR ringkas)

### ADR-001 — Di mana kriptografi berjalan?

| Opsi | Kompleksitas | Keamanan | Portabilitas | Putusan |
| :--- | :-: | :-: | :-: | :-: |
| A. TypeScript + WebCrypto di **Dedicated Worker** | Rendah | Baik (terisolasi dari DOM) | Satu kode untuk 3 platform | **Dipilih** |
| B. Rust (Tauri) + Kotlin/Swift (Capacitor) native | Tinggi (3 implementasi) | Terbaik | Rendah, web tidak bisa | Ditolak untuk v1 |
| C. Sidecar FastAPI | Sedang | Buruk (rahasia lewat HTTP loopback; tidak ada di mobile) | Rendah | Ditolak |

**Konsekuensi:** Port `VaultCrypto` sengaja dibuat sebagai antarmuka sehingga di desktop bisa diganti implementasi Rust kelak tanpa menyentuh UI.

### ADR-002 — Penyimpanan
IndexedDB database baru `formaknot_vault` (terpisah dari `formaknot_local_history`) di semua platform, plus ekspor terenkripsi `.fkvault` untuk backup. Alasan: sudah ada `idb`, berjalan identik di WebView2 dan Android WebView. Risiko: uninstall Tauri dengan opsi "hapus data" atau "Clear storage" Android menghapus brankas → onboarding wajib mendorong backup `.fkvault`.

### ADR-003 — Penjadwal pengingat per platform
Logika (rekurensi, jam tenang, eskalasi) murni TS; **penyampaian** lewat port `NotificationScheduler`:

| Platform | Adapter | Bisa berbunyi saat app tertutup? |
| :--- | :--- | :--- |
| Web / PWA | In-app (toast + badge) + Notification API saat tab terbuka | **Tidak.** Catch-up saat dibuka. |
| Tauri | `tauri-plugin-notification` + scheduler Rust + tray (opt-in autostart) | Ya, jika opt-in "berjalan di latar belakang" |
| Capacitor | `@capacitor/local-notifications` (alarm OS, *inexact*) | Ya. iOS maksimal 64 notifikasi tertunda → jadwalkan ≤50 terdekat |

### ADR-005 — Sinkronisasi ciphertext antar perangkat (2026-12-07)
Aturan "tidak pernah masuk jaringan" dilonggarkan secara terbatas: ciphertext brankas boleh lewat kanal pairing langsung (QR + WebRTC + AES-GCM) antar dua perangkat pengguna. Plaintext/kunci tetap tidak pernah keluar dari worker. Rincian dan ancaman: [`sync/ARCHITECTURE_SYNC.md`](./sync/ARCHITECTURE_SYNC.md) §6a.

### ADR-006 — Cek pembaruan lewat GitHub (2026-12-07)
Satu-satunya koneksi keluar atas permintaan pengguna: satu `GET` baca ke `api.github.com` saat tombol "Cek pembaruan" ditekan. Kode brankas, sync, dan pengingat tidak boleh memakainya (dijaga tes). Rincian: [`updates/ARCHITECTURE_UPDATES.md`](./updates/ARCHITECTURE_UPDATES.md).

### ADR-004 — Brankas di web: **mati total** (diputuskan 2026-12-06)
Brankas hanya berjalan di runtime native (`tauri` dan `capacitor`, dicek saat runtime lewat `getPlatformKind()`). Di web — ter-host maupun PWA — halaman `/vault` hanya menampilkan kartu "Brankas tersedia di aplikasi Windows & Android", dan worker kripto tidak pernah dimuat. Satu-satunya pengecualian: `next dev` dengan `NEXT_PUBLIC_VAULT_DEV=1`, hanya untuk pengembangan & e2e, dan diabaikan di build produksi. Pengingat tetap tersedia di web, tetapi opsi "pengingat privat" (yang butuh VK) hanya ada di native.

---

## 5. Arsitektur yang Diusulkan

```mermaid
flowchart TB
  subgraph UI["Main thread (React)"]
    VR["/vault · /reminders routes"]
    VS["VaultSessionContext\n(state: locked/unlocked, idle timer)"]
    RS["RemindersProvider\n(tick, toast, badge)"]
  end
  subgraph W["vault.worker.ts (Dedicated Worker)"]
    RPC["Typed RPC (postMessage)"]
    CORE["VaultCore: KDF · Envelope · Index · Audit"]
    VK[("VK di memori worker\n(non-extractable CryptoKey)")]
  end
  subgraph Ports["Ports (antarmuka)"]
    REPO["VaultRepository"]
    KS["SecureKeyStore"]
    CB["ClipboardPort"]
    NS["NotificationScheduler"]
    SS["SecureScreenPort"]
  end
  subgraph Adapters["Adapters per platform (lib/platform)"]
    IDB["IndexedDB formaknot_vault / formaknot_reminders"]
    TAURI["Tauri: keyring · notification · clipboard · tray"]
    CAP["Capacitor: biometric keystore · local-notifications · FLAG_SECURE"]
    WEB["Web: no-op keystore · in-app scheduler"]
  end
  VR --> VS --> RPC --> CORE --> VK
  CORE --> REPO --> IDB
  VS --> KS
  VR --> CB
  RS --> NS
  VR --> SS
  KS & CB & NS & SS --> TAURI & CAP & WEB
  SIDECAR["FastAPI sidecar"]:::off
  CORE -. "tidak pernah" .-> SIDECAR
  classDef off stroke-dasharray: 5 5,opacity:0.5
```

**Aturan dependensi:** `lib/vault/domain` & `lib/vault/crypto` tidak boleh mengimpor React, `runtime.ts`, atau `idb`. UI tidak pernah memegang VK — hanya menerima *field* yang sudah didekripsi saat diminta.

### Peta modul

```
frontend/src/
  app/vault/page.tsx                 app/reminders/page.tsx
  lib/vault/
    domain/   types.ts · generator.ts · providerDetect.ts · audit.ts · validate.ts
    crypto/   kdf.ts · envelope.ts · recoveryKey.ts · format.ts      ← murni, 100% unit test
    worker/   vault.worker.ts · protocol.ts · client.ts
    ports.ts                                                         ← VaultRepository, SecureKeyStore, ClipboardPort, SecureScreenPort
    idbVaultRepository.ts · VaultSessionContext.tsx · featureFlag.ts
  lib/reminders/
    domain/   types.ts · recurrence.ts · quietHours.ts · escalation.ts
    ports.ts · idbReminderRepository.ts · RemindersProvider.tsx
  lib/platform/
    runtime.ts (+ isVaultSupported) · secureKeyStore.ts · clipboard.ts · notifications.ts · secureScreen.ts
  components/vault/       VaultShell · UnlockCard · CreateVaultWizard · ItemList · ItemDetailPanel ·
                          LoginEditor · ApiKeyEditor · SecureNoteEditor · SecretField · GeneratorPopover ·
                          AutoLockBadge · VaultSettingsCard
  components/reminders/   ReminderBell · ReminderDrawer · ReminderEditor · TodayStrip
  components/shared/      Toast.tsx (primitive baru, dipakai juga oleh tool lain)
apps/desktop/src-tauri/src/   keystore.rs · reminders.rs (scheduler + tray) · clipboard.rs
apps/mobile/android/.../MainActivity.java   + setSecureScreen(), copySensitive()
```

---

## 6. Cara Kerja Kriptografi

### Hierarki kunci

```mermaid
flowchart LR
  MP["Master Password"] -->|"Argon2id\n(salt 16B, m=64MiB t=3 p=1)"| KEK["KEK 256-bit"]
  RK["Recovery Key\n(160-bit acak, base32)"] -->|"HKDF-SHA256"| RKEK["Recovery KEK"]
  DK["Device Key\n(OS keychain / Keystore)"] -.->|"opsional: quick unlock"| DWRAP
  KEK -->|"AES-256-GCM unwrap"| VK["Vault Key (VK)\n256-bit acak"]
  RKEK -->|"AES-256-GCM unwrap"| VK
  DWRAP["wrap di keychain OS"] -.-> VK
  VK -->|"HKDF(info = item:id)"| IK["Item Key"]
  IK -->|"AES-256-GCM\nIV 96-bit acak, AAD = fkv1|id|rev"| REC["Record terenkripsi"]
```

- **KDF:** Argon2id via `hash-wasm` (dibundel lokal, bukan CDN). Parameter dikalibrasi saat pembuatan (target ~0,5–1 detik; minimum OWASP m=19 MiB, t=2). Fallback **PBKDF2-SHA256 600.000 iterasi** bila WASM tidak tersedia. Parameter disimpan di header → bisa di-upgrade saat unlock berikutnya.
- **Recovery Key** berentropi tinggi, jadi cukup HKDF (tidak perlu Argon2). Ditampilkan **sekali**, dikonfirmasi dengan mengetik ulang 4 grup.
- **AAD** mengikat ciphertext ke `id` + `rev` → record tidak bisa ditukar antar item.
- **Integritas brankas (v2):** manifest HMAC (kunci turunan VK) atas daftar `(id, rev)` untuk mendeteksi item yang dihapus/di-*rollback* oleh pihak yang punya akses tulis ke disk.

### Format penyimpanan (`formaknot_vault`)

```jsonc
// store "meta", key "header"
{
  "format": "fkvault", "version": 1,
  "kdf":   { "alg": "argon2id", "m": 65536, "t": 3, "p": 1, "salt": "<b64>" },
  "wraps": {
    "password": { "alg": "A256GCM", "iv": "<b64>", "ct": "<b64>" },
    "recovery": { "alg": "A256GCM", "iv": "<b64>", "ct": "<b64>" }
  },
  "createdAt": "2026-12-06T15:00:00Z"
}
// store "items"  → { "id": "<uuid>", "rev": 3, "updatedAt": "...", "iv": "<b64>", "ct": "<b64>" }
// store "tombstones" → { "id": "<uuid>", "deletedAt": "..." }   (untuk merge impor .fkvault)
```

Plaintext hanya `id`, `rev`, `updatedAt`. **Judul, URL, username, provider, tipe item semuanya di dalam ciphertext.**

### Alur utama

| Alur | Langkah |
| :--- | :--- |
| **Buat brankas** | Kalibrasi KDF → generate VK & Recovery Key → wrap VK 2× → tulis header → tampilkan Recovery Key + dorong ekspor `.fkvault` |
| **Unlock** | Worker baru dibuat → derive KEK → unwrap VK (gagal GCM = password salah) → import VK non-extractable, buffer di-`fill(0)` → dekripsi semua record → bangun **indeks tampilan** (judul, username, provider, 4 karakter terakhir) → kirim indeks ke UI. Nilai rahasia tetap di worker. |
| **Reveal / Copy** | UI minta `getSecret(id, field)` → worker kembalikan satu nilai → reveal otomatis tertutup 20 dtk; copy → clipboard dihapus setelah 30 dtk (hanya jika isinya masih sama) |
| **Simpan item** | UI kirim draft → worker validasi → `rev+1`, IV baru → tulis record |
| **Lampiran (gambar & dokumen)** | Tiap gambar/berkas = record terenkripsi sendiri `att_<uuid>` di store `items` (format sama, ikut `.fkvault` & sync). Item hanya menyimpan metadata (`attachments`). Unlock melewati rentang kunci `att_`; gambar didekripsi satu per satu saat item dibuka (`getAttachment`), tampil lewat `blob:` URL yang dicabut saat ditutup/terkunci. Hapus gambar/item → tombstone dalam transaksi yang sama. Hanya byte yang terdeteksi sebagai PNG/JPEG/GIF/WebP/AVIF/BMP yang pernah dirender (maks 5 MB); berkas lain (maks 25 MB) bersifat opak: tidak pernah dibuka/dipratinjau, hanya bisa "Simpan salinan". Tipe gambar yang diklaim tanpa byte cocok → `application/octet-stream`. Maks 20 lampiran per item. |
| **Lock** | Idle 5 mnt (default), tab tersembunyi > 1 mnt, `appStateChange` background (Capacitor), atau tombol Lock → `worker.terminate()` + bersihkan state React |
| **Ganti password** | Minta password lama → unwrap VK → wrap dengan KEK baru → ganti `wraps.password`. Record tidak perlu dienkripsi ulang. |
| **Quick unlock (v2)** | Butuh master password sekali → VK di-wrap dengan Device Key yang dilindungi Windows Hello/Credential Manager (`keyring` crate) atau Android Keystore + biometrik. Master password tetap wajib setiap 14 hari & setelah restart (bisa diatur). |
| **Ekspor** | `.fkvault` = header + record apa adanya (sudah terenkripsi, aman disimpan di mana saja). CSV/`.env` plaintext: minta master password ulang + peringatan, **tidak** lewat `addHistoryEntry`, file cache Capacitor dihapus setelah share. |

---

## 7. Model Data

```ts
type VaultItem = LoginItem | ApiKeyItem | SecureNoteItem;

interface BaseItem { id: string; kind: "login" | "apiKey" | "note"; title: string; tags: string[];
                     favorite: boolean; createdAt: string; updatedAt: string; notes?: string }

interface LoginItem extends BaseItem { kind: "login"; username: string; password: string;
  urls: string[]; totp?: { secret: string; digits: 6 | 8; period: number; algorithm: "SHA1" | "SHA256" | "SHA512" } /* v1, RFC 6238 */; passwordChangedAt: string }

interface ApiKeyItem extends BaseItem { kind: "apiKey"; provider: string /* auto-detect dari prefix */;
  secret: string; keyId?: string; environment: "dev" | "staging" | "prod"; scopes?: string[];
  project?: string; expiresAt?: string; rotateEveryDays?: number; lastRotatedAt?: string;
  envVarName?: string /* untuk ekspor .env, mis. OPENAI_API_KEY */ }

interface SecureNoteItem extends BaseItem { kind: "note"; body: string }
```

- **Deteksi provider** (lokal, tabel regex): `sk-`/`sk-proj-` (OpenAI), `sk-ant-` (Anthropic), `ghp_`/`github_pat_` (GitHub), `AKIA` (AWS), `AIza` (Google), `xox[bp]-` (Slack), `sk_live_`/`sk_test_` (Stripe → otomatis set `environment`).
- **Generator**: `crypto.getRandomValues` + *rejection sampling* (tanpa bias modulo); mode karakter & passphrase (wordlist EFF dibundel). **Meter kekuatan**: `@zxcvbn-ts/core` di-*lazy-load*.
- **Audit lokal** (di worker): password lemah, dipakai ulang (bandingkan hash SHA-256 di memori), umur > N hari, API key mendekati kedaluwarsa. Cek kebocoran HIBP **tidak** masuk v1 (butuh jaringan).

```ts
interface Reminder {
  id: string; title: string; note?: string;
  dueAt: string; tz: string;                        // IANA, mis. "Asia/Jakarta"
  recurrence?: { freq: "daily" | "weekly" | "monthly" | "yearly"; interval: number; byWeekday?: number[] };
  priority: "quiet" | "normal" | "important";
  state: "active" | "done" | "archived"; snoozedUntil?: string;
  source: "manual" | "vault"; linkedItemId?: string;
  private: boolean;                                 // true → title/note dienkripsi dengan VK
  lastNotifiedAt?: string;
}
```

Database `formaknot_reminders` terpisah. Pengingat dari brankas dibuat otomatis saat brankas dibuka (worker menghitung tanggal kedaluwarsa/rotasi) dengan judul generik + `linkedItemId` (UUID acak, tidak membocorkan nama).

---

## 8. Pengingat yang Tenang (tidak mengganggu, tetap mengingatkan)

**Tangga eskalasi** — naik hanya bila perlu:

| Level | Bentuk | Kapan | Interupsi |
| :-: | :--- | :--- | :--- |
| 0 | Titik pada ikon lonceng + baris "Perlu perhatian" di `/reminders` | Selalu, untuk yang jatuh tempo | Nol |
| 1 | `TodayStrip`: satu baris tipis di beranda ("2 hal perlu perhatian hari ini · Lihat"), bisa ditutup untuk hari ini | Saat app dibuka & ada yang jatuh tempo | Sangat rendah |
| 2 | Toast non-modal kanan-bawah, `aria-live="polite"`, tanpa suara, hilang sendiri 8 dtk, maks 1 sekaligus | Jatuh tempo saat app sedang dipakai | Rendah |
| 3 | Notifikasi OS **ringkasan** (digest) sekali sehari pada jam pilihan (default 09.00) | Ada pengingat `normal` yang belum ditangani | Sedang |
| 4 | Notifikasi OS individual | Hanya `important`, tepat waktu | Sesuai pilihan pengguna |

**Aturan penahan:**
- **Jam tenang** default 22.00–07.00: notifikasi ditunda ke akhir jam tenang (kecuali `important` jika pengguna mengizinkan).
- **Penggabungan**: pengingat dalam jendela 10 menit → satu notifikasi "3 pengingat".
- **Batas harian** notifikasi OS (default 3). Kelebihan hanya muncul di level 0–2.
- **Tunda** cerdas: "1 jam", "Nanti sore (16.00)", "Besok pagi (digest)", "Minggu depan". Tidak ada tombol "ingatkan lagi 5 menit" berulang.
- Android: dua *notification channel* — "Pengingat tenang" (`IMPORTANCE_LOW`, tanpa suara) dan "Pengingat penting" (`IMPORTANCE_DEFAULT`) → pengguna bisa mengatur di setelan OS.
- Izin notifikasi **tidak** diminta saat app dibuka; diminta saat pengguna pertama kali membuat pengingat `important` atau mengaktifkan digest.

**Privasi teks notifikasi:** pengingat dari brankas dan pengingat `private` → "FormaKnot · 1 kredensial perlu perhatian". Visibilitas layar kunci Android `VISIBILITY_PRIVATE`.

**Algoritma tick** (sama untuk semua adapter; berjalan tiap 60 dtk saat app terbuka, dan direplikasi oleh scheduler native untuk mode latar belakang):

```
due = reminders.filter(r => r.state === "active" && effectiveDue(r) <= now)
for r in due:
  if inQuietHours(now) && !(r.priority === "important" && prefs.importantBypassQuiet): defer(r, quietEnd)
  else if appVisible: toast(r)                       // level 2
  else if r.priority === "important" && underDailyCap(): osNotify(r)   // level 4
  else: queueForDigest(r)                            // level 3
coalesce(within = 10 min) → advance recurrence → persist lastNotifiedAt
```

---

## 9. UI & UX (selaras design system)

**Routes & navigasi**
- `/vault` (label "Brankas" / "Vault", ikon `KeyRound`) ditambahkan ke `navLinks` di `Navbar.tsx`.
- Lonceng `Bell` di *Right Utility Controls* (sebelah Ctrl+K), dengan **titik** kecil (bukan angka) bila ada yang jatuh tempo → membuka `ReminderDrawer` (slide-over kanan). `/reminders` untuk tampilan penuh.
- Beranda: section baru **"Ruang Pribadi"** di bawah *Most Popular*, dua kartu dengan gaya `ToolCategoryGrid` (`rounded-xl border p-5`) + badge `Lokal · Terenkripsi`. **Tidak** dimasukkan ke `TOOLS_REGISTRY` karena registry itu berasumsi tool berbasis file (`acceptedExtensions`, auto-detect dropzone).
- `CommandPalette`: entri "Buka Brankas", "Kunci Brankas", "Buat Pengingat", "Buat Password". **Judul item brankas tidak diindeks** di palette (mencegah intip layar).

**Warna aksen** (belum dipakai kategori lain): Brankas = **slate** netral gelap (`bg-slate-900 text-white` pada ikon, kesan "brankas"), Pengingat = **amber** (`bg-amber-50 text-amber-700` / dark `bg-amber-950/60 text-amber-300`). Environment API key: `prod` rose, `staging` amber, `dev` slate.

**Layout `/vault`**
- ≥1024px: dua panel — kiri daftar (search, chip filter *Semua · Login · API Key · Catatan · Favorit · Perlu perhatian*), kanan `ItemDetailPanel`. <1024px: daftar → detail layar penuh.
- Bilah status atas: `AutoLockBadge` ("Terkunci otomatis dalam 4:32", `font-mono`) + tombol `Lock`.
- `SecretField`: nilai `••••••••` default, tombol `Eye` & `Copy` 44×44; setelah copy tampil "Disalin · clipboard dihapus 30 dtk" dengan indikator hitung mundur; API key ditampilkan `font-mono` dengan 4 karakter terakhir terlihat.
- `UnlockCard`: kartu terpusat, ikon `Lock` dalam well slate, field master password dengan toggle tampil, tombol sekunder "Buka dengan Windows Hello / Biometrik" (jika tersedia), tautan "Pakai Recovery Key". Pesan salah password via `role="alert"`; jeda bertahap setelah 5 kali gagal (penghalang UX, bukan pertahanan kriptografis).
- `CreateVaultWizard`: 3 langkah (Password → Recovery Key → Backup), meter kekuatan, larangan lanjut sebelum Recovery Key dikonfirmasi.

**Aksesibilitas:** semua tombol ikon punya `aria-label`; hormati `prefers-reduced-motion` (sudah global di `globals.css`); toast tidak mencuri fokus; drawer menjebak fokus dan menutup dengan `Esc`.

**Pengaturan** di halaman `/privacy` (yang sudah memuat `WorkerConnectionCard`): kartu baru `VaultSettingsCard` — durasi auto-lock, waktu hapus clipboard, quick unlock, jam tenang, jam digest, batas notifikasi/hari, mode latar belakang desktop.

---

## 10. Titik Sentuh pada Kode yang Ada

| File | Perubahan |
| :--- | :--- |
| `apps/desktop/src-tauri/tauri.conf.json`, `capabilities/default.json`, `Cargo.toml`, `src/main.rs` | CSP; plugin `notification`, `clipboard-manager`, `autostart`; crate `keyring`; command `keystore_*`, `sync_reminder_schedule`; tray |
| `frontend/src/lib/client-engines/mediaClient.ts`, `ocrClient.ts` | Aset WASM lokal |
| `frontend/src/lib/platform/runtime.ts` | `isVaultSupported()`, ekspor sensitif tanpa riwayat, hapus file cache |
| `frontend/src/components/layout/Navbar.tsx`, `CommandPalette.tsx`, `app/layout.tsx`, `app/page.tsx`, `app/privacy/page.tsx` | Navigasi, provider `VaultSession`/`Reminders`, section Ruang Pribadi, pengaturan |
| `frontend/src/lib/i18n/dictionaries.ts` | String `id`/`en` |
| `apps/mobile/package.json`, `AndroidManifest.xml`, `MainActivity.java` | `@capacitor/local-notifications`, `POST_NOTIFICATIONS`, `allowBackup`, `FLAG_SECURE`, clipboard sensitif |
| `frontend/public/sw.js` | Tidak perlu diubah (tidak ada rahasia di respons GET); naikkan `CACHE_NAME` saat rilis |

Dependensi baru (pin versi tepat, dibundel lokal): `hash-wasm`, `@zxcvbn-ts/core`, `@zxcvbn-ts/language-common`, `@capacitor/local-notifications`; plugin biometrik/secure-storage Capacitor 7 (pilih & verifikasi saat Milestone 5).

---

## 11. Batasan yang Harus Disampaikan ke Pengguna

1. Lupa master password + kehilangan Recovery Key = data hilang permanen.
2. Brankas bukan pengganti password manager yang sudah diaudit (Bitwarden, KeePassXC) sampai ada audit independen.
3. Di web/PWA, pengingat hanya muncul saat FormaKnot terbuka.
4. Tidak ada sinkronisasi antar perangkat di v1; pindah perangkat via file `.fkvault`.
6. Menyimpan secret TOTP di brankas yang sama dengan password berarti 2FA tidak lagi menjadi "faktor kedua" terpisah bila brankas bocor. Untuk akun paling penting, sarankan authenticator terpisah.
5. Malware di perangkat yang sama tidak bisa dicegah.

## 12. Keputusan Cakupan v1 (2026-12-06)

| Pertanyaan | Keputusan |
| :--- | :--- |
| TOTP (kode 2FA) | **Masuk v1.** Dihitung di worker (HMAC WebCrypto, RFC 6238); secret bisa dari URI `otpauth://` atau Base32. |
| Impor CSV | **Masuk v1.** Format Chrome/Edge (`name,url,username,password,note`) dan Bitwarden (`folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp`). Parsing di worker; UI mengingatkan untuk menghapus file CSV setelah impor. |
| Platform | **Windows (Tauri) dan Android (Capacitor) dulu.** iOS menyusul; adapter iOS tidak dibuat di v1. |
| Brankas di web | **Mati total** (ADR-004). |
