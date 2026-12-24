# Changelog

## [Unreleased]

## [0.4.2] - 2026-12-17

Release notes: [`releases/v0.4.2.md`](./releases/v0.4.2.md). All package versions aligned at 0.4.2 (web, desktop, mobile, backend); Android `versionCode` 7.

### Added
- **PDF Studio: edit existing text.** A new **Edit Text** tool outlines every line of original text on the page; click one to change its words, size, text colour or background colour, then export as usual.
  - Runs in the browser. pdf.js reads the text lines (upright text only; rotated text is skipped), and pdf-lib bakes the edits into the source PDF before reorder, rotation, annotations and redactions are applied, so every Studio export path (local and worker) gets them.
  - Text and background colours are sampled from the rendered page; the font is matched to the closest standard PDF font (Helvetica, Times or Courier, with bold/italic).
  - The old text is covered, not removed from the file. The panel says so and points to Permanent Redact for removal. Characters the standard fonts cannot draw (outside WinAnsi) are listed before export and dropped.
  - Scanned PDFs without a text layer show a hint to run OCR first.

### Fixed
- **PDF to Word keeps the layout of form-like pages.** Pages such as a report-card (rapor) signature page, with a two-column "label : value" header, a date line and signature blocks, no longer come out scrambled: right-column text stays in the right column, a date line stays whole, each underlined name stays above its NIP line, and no stray `|` characters appear.
  - The worker now checks each page. Sparse pages built from positioned text (several lines split into columns, little running prose, no table grid, no large or inline images) are written by a new layout writer: one paragraph per visual line, each text piece on a tab stop at its exact position, exact line heights, underlines and horizontal rules kept, and small images such as stamps or signature scans placed behind the text at their position. The result is still plain, editable Word text.
  - Other pages (prose, bordered tables, scans) still go through pdf2docx, and a PDF that mixes both kinds gets both in one DOCX.

## [0.4.1] - 2026-12-13

Release notes: [`releases/v0.4.1.md`](./releases/v0.4.1.md). All package versions aligned at 0.4.1 (web, desktop, mobile, backend); Android `versionCode` 6. Vault docs updated ([`vault/`](./vault/README.md)).

### Added
- **Vault images**: every vault item (login, API key, secure note) can carry up to 20 images, and a new **Image** item type (with its own "Images" filter tab and "New image" menu entry) holds ID-card scans, backup QR codes and the like.
  - Originals are kept as-is (no re-encoding), up to 5 MB each. PNG, JPEG, GIF, WebP, AVIF and BMP, detected from the file's magic bytes; SVG and HEIC are refused.
  - Each image is its own AES-256-GCM record (`att_<uuid>`, per-record HKDF key, AAD bound to id + rev) in the existing `items` store, so `.fkvault` backups and device sync carry it without any format change. Unlock skips image records by key range; an image is decrypted only when its item is opened, shown through a `blob:` URL that is revoked on close or lock.
  - Removing an image from an item, or deleting the item, tombstones the image records in the same transaction. Importing a backup re-encrypts referenced images under this vault's key.
  - "Save a copy" in the image viewer writes the plaintext image through `saveExportedBlob()` (never `addHistoryEntry`) and says that the copy is unencrypted.
- **Vault documents and files**: attachments are no longer limited to images. Any file (PDF, Office, CSV, archives…) up to 25 MB can be attached to any item, and a new **Document** item type has its own "Documents" tab and "New document" menu entry. Up to 20 attachments per item in total.
  - Same storage as images: one AES-256-GCM `att_` record per file, decrypted only when the user saves a copy, carried by backups and sync unchanged.
  - Files are opaque: the app never opens, previews or executes them; the only action is "Save a copy" (through `saveExportedBlob()`, with the unencrypted-copy note). Only bytes sniffed as PNG/JPEG/GIF/WebP/AVIF/BMP are ever rendered; a non-image that claims an image type is stored as `application/octet-stream`. Image items still accept images only.
  - Empty files are refused.

### Notes
- Update every synced device before syncing a vault that has images or documents: an older app version cannot read attachment records, Image items or Document items and fails to open such a vault.

## [0.4.0] - 2026-12-08

Release notes: [`releases/v0.4.0.md`](./releases/v0.4.0.md). All package versions aligned at 0.4.0 (web, desktop, mobile, backend); Android `versionCode` 5; service-worker cache `formaknot-shell-v4`.

### Added
- **Redesign**: a warm "paper desk" look with light and dark themes and Plus Jakarta Sans. The home page now asks "What do you want to do?" with plain-language intents. New hubs at `/print`, `/make` and `/scan`, and a bottom tab bar on phones. The tool workspace has three panes, Add, Adjust and Save steps, and a Simple/Advanced inspector.
- **Print Studio** (from the earlier redesign branch, merged onto main):
  - Layouts: n-up, step & repeat, cut & stack, booklets with creep, poster tiling and folds.
  - Print marks and bleed: crop and registration marks, colour bars, mirror or stretch bleed.
  - Die-cut CutContour lines, contact sheets, and an output folder picker for web and desktop.
  - The worker has a fallback renderer.
- **Kit framework** (`lib/kit/`): declarative tools that plug into the shared workspace.
  - **Acrobat-style pack (14 tools)**: Headers & Footers, Bates numbering, Bookmarks, Insert/Replace and Extract pages, Crop, Rotate, Background, Stamps, Flatten, Sanitize, Attachments, Remove blank pages, and Redact by Search. Redact by Search runs on the worker and removes the text itself.
  - **Prepress pack (4 tools)**: separations and ink-coverage proof, a preflight report, fixing hairlines, and grayscale conversion. The preflight report, hairline fix and grayscale conversion use the worker.
  - **Make pack (7 tools)**, all running in the browser:
    - ID and passport photos: background swap, filling a 4R or A4 sheet.
    - Photo prints: 3R, 4R, 5R and wallet sizes on A4.
    - Labels and envelopes: Avery/L-series templates, CSV import, a start-at position.
    - Certificates and badges by mail merge.
    - QR codes (Wi-Fi, contact card, WhatsApp) and barcodes (Code 128, EAN-13) as PDF, SVG or PNG.
    - Printable paper in nine rulings, including Indonesian handwriting practice.
    - Calendars, weekly planners, habit trackers and checklists, in Indonesian or English.
  - **Scan pack (4 tools)**, all running in the browser:
    - Photo to clean scan: finds the page edges in a phone photo, straightens the perspective, removes shadows (Clean, Black & white, Gray, Vivid) and saves a multi-page PDF or JPGs.
    - ID card copy: front and back at real ID-1 size (85.6×54 mm) on one A4 or F4 page, with an optional diagonal "only for …" note.
    - Signature extractor: a photo of a signature becomes a transparent PNG in black, blue or the original ink.
    - Long screenshot to pages: trims margins and cuts receipts, chats and web captures into A4 pages between lines and bubbles.
- Paper sizes 3R, 4R and 5R, plus **A3+ (32×48 cm)**, the sheet digital print shops commonly use. It is in Print Studio, the pipeline print step and every Make tool that picks a sheet.

### Fixed
- Planner reported a false "overflow" when it rotated cells to fit more on a sheet (for example 4R prints on A4).
- Text drawn with the standard fonts no longer turns line breaks into "?".

## [0.3.1] - 2026-12-07

Release notes: [`releases/v0.3.1.md`](./releases/v0.3.1.md). Docs: [`updates/`](./updates/README.md). All package versions aligned at 0.3.1 (web, desktop, mobile, backend); Android `versionCode` 4.

### Added
- **Confirm-and-install updates at launch (ADR-007, supersedes ADR-006 decisions D2/D3)**: when the native app (Tauri desktop, Android) starts and GitHub `releases/latest` is strictly newer than the installed version, a confirmation dialog appears; accepting downloads, verifies and installs it. Web never checks; iOS unsupported.
  - Check policy: one read-only `GET` to `api.github.com` per launch, at most once per 24 h (`fk.updates.lastCheck`, stamped only after a successful response), off switch on the Updates page (`fk.updates.auto` = `"0"` means no request at all). No cookies, identifiers, token or installed version sent. The decision is made before any request; an unreadable installed version never opens the dialog.
  - Desktop (Windows, macOS, Linux AppImage): Tauri updater plugin 2.14.1 behind custom commands `app_update_support`, `app_update_progress`, `install_app_update(expected_version)`; no `updater:*` capability for the WebView. Minisign signature is verified before install; `requireSignedVersion` in the CI overlay; the sidecar `formaknot-worker` is stopped before install and respawned if install fails. Linux `.deb` and builds without a signing key fall back to "Open release page".
  - Android: `ApkUpdater`/`ApkUpdateLogic`. Only `https://github.com/Iwnots-Studio/FormaKnots/releases/download/vX.Y.Z/app-release.apk` is accepted; `SHA256SUMS.txt` (<= 64 KB) is parsed and the APK (<= 300 MB) is hashed while streaming; package name and strictly greater `versionCode` are checked; installer opened via `FileProvider` + `ACTION_VIEW`. New permission `REQUEST_INSTALL_PACKAGES` (one-time "install unknown apps" prompt).
  - Shared error codes across Rust, Java and TypeScript (`busy`, `not_configured`, `unsupported_install`, `unsupported`, `no_update`, `version_mismatch`, `network`, `signature`, `checksum`, `checksum_missing`, `too_large`, `invalid_apk`, `wrong_package`, `not_newer`, `rejected`, `failed`); unknown codes become `failed` and raw native messages are never shown.
  - UI: `UpdatePrompt` (modal, focus trap, `Escape` unless busy, plain-text notes), `InstallControls`, `AutoCheckToggle`, `useUpdateInstaller`; strings in Indonesian and English; `UpdateNetworkNote` and `/privacy` rewritten for the launch-time check.
  - CI: optional signing step and `make-updater-manifest.mjs` (builds `latest.json`, fails if the signed `version:` differs from the tag; no signed artifacts means a warning and no file); `enable-updater.mjs` fails on the placeholder public key when the secret is set. Base `tauri.conf.json` keeps `plugins.updater` with an empty `pubkey` (the plugin config must exist or the app does not start); the overlay `tauri.updater.conf.json` is merged only when `TAURI_SIGNING_PRIVATE_KEY` is set.
  - Tests: 298 Vitest in total (110 under `__tests__/updates`), `e2e/updates.spec.ts` rewritten (23 tests), 5 Rust unit tests (`app_update.rs`), 8 JUnit tests (`ApkUpdateLogicTest`), 7 deliberate mutations of the guards all caught.
- **In-app update check (`/updates`, ADR-006)**: manual **Check for updates** button, installed vs latest version, plain-text release notes, installer matching the OS and `SHA256SUMS.txt` link opened in the system browser. Still the fallback when in-app install is unavailable. Platform: Tauri command `open_release_url` and Android `FormaKnotAndroid.openExternalUrl`, both restricted to `https://github.com/Iwnots-Studio/FormaKnots/releases[/...]`; Tauri CSP `connect-src` gains exactly one host, `https://api.github.com`. `NEXT_PUBLIC_APP_VERSION` is injected from `frontend/package.json`.
- **Update-compatibility guards (tests)**: all manifests share one version; Android `versionCode` >= 4; `id.iwnots.formaknot` identity unchanged; Tauri CSP allows only `api.github.com` externally; golden schema-v1 IndexedDB fixtures (history, reminders, vault, sync) must still open; vault/sync/reminders must not import the update feature or the installer; only `githubReleases.ts` may call `fetch`; only `prefs.ts` may touch storage (two keys).
- Documentation: [`updates/`](./updates/README.md) rewritten for 0.3.1 (user guide, developer guide including signing-key creation, test guide, ADR-007).

- **Sync pairing, easier on the user** (ADR-005 addendum, [`sync/ARCHITECTURE_SYNC.md`](./sync/ARCHITECTURE_SYNC.md) section 5):
  - Pairing codes are ~6x shorter: new compact `FK5.` (offer, 95 chars measured) and `FK6.` (reply, 84 chars) replace the ~600-char deflated-SDP codes (ICE credentials are derived from the one-time secret instead of being sent; secret 16 bytes, reply tag 64 bit, candidates pruned to IPv4, else mDNS, else IPv6). A 6-8 digit OTP-style code is not possible without a relay server (the DTLS fingerprint alone is 256 bits), so it was not built. Old `FK1.`/`FK2.` codes can still be read; a v0.3.0 device cannot read `FK5.`/`FK6.` and must be updated.
  - The pairing window is 30 minutes (was 30 seconds counted from the first QR, which also had to cover both scans; a first 10-minute window still expired on phones because switching apps counts). A separate "code expired" message; real network failures still fail fast.
  - The camera is on demand: the device that shows the QR never opens it; phones scan with it automatically, laptops start it with a button and get a camera picker when several exist. Permission wait raised from 10 to 60 s and no longer blocks pasting.
  - Laptop/PC flow no longer needs scanning back: paste the short reply code (webcam scan stays optional). Still serverless; a true single-scan flow would need a relay or a local listener and was rejected (ADR-005 addendum).
  - Tests: compact-code round trips with real Chromium SDP, tamper/injection/mutation checks, pairing-window fake-timer tests, real two-context WebRTC e2e (3 tests incl. camera-on-demand + picker).

### Changed
- Updates page: manual install steps are now an alternative ("Manual install (alternative)"), not the main path.

### Notes
- v0.3.0 has no updater; users on v0.3.0 install v0.3.1 manually once.
- Desktop self-update needs the maintainer to run `npx tauri signer generate`, store the private key as GitHub secret `TAURI_SIGNING_PRIVATE_KEY` (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`), and put the **public** key into `apps/desktop/src-tauri/tauri.updater.conf.json` **before building 0.3.1** (done: key ID `613A3C150E75F657`; the matching private key and its CI secrets are the maintainer's to keep, and the secrets are not confirmed here). A lost private key means users must reinstall manually. See [`updates/PANDUAN_PENGEMBANG.md`](./updates/PANDUAN_PENGEMBANG.md).
- Android `SHA256SUMS.txt` comes from the same release: it protects against corruption and CDN faults, not against a compromised GitHub account; the real protection is Android's signature continuity (APKs of v0.2.9, v0.2.10 and v0.3.0 share certificate SHA-256 `52:FA:0F:A7:...:EE:05:13`; keystore secrets must stay unchanged).
- Not verified: compilation of `main.rs` (needs GTK/WebKit; CI) and `ApkUpdater.java`, installs on real devices, a real signed update chain, whether Tauri CLI 2.13 writes `version:` into the signature's trusted comment (guarded by the manifest generator), `app.restart()` behaviour, macOS `.app.tar.gz` updates, SmartScreen/Gatekeeper behaviour, Tauri CSP in a real WebView.
- No Windows Authenticode or macOS notarization.

## [0.3.0] - 2026-12-07

Release notes: [`releases/v0.3.0.md`](./releases/v0.3.0.md). Docs: [`sync/`](./sync/README.md). All package versions aligned at 0.3.0 (web, desktop, mobile, backend); Android `versionCode` 3; service-worker cache `formaknot-shell-v3`.

### Added
- **Device sync (`/sync`)**: direct device-to-device synchronisation over Wi-Fi, paired by QR (or pasted text code), no server or cloud. WebRTC DataChannel with serverless signaling (`FK1.`/`FK2.` codes, HMAC-authenticated reply), an extra AES-256-GCM layer keyed from the one-time pairing secret, anti-replay counters, 6-digit confirmation code. Syncs Vault (ciphertext only; a new device adopts the existing vault), Reminders, Presets/settings and (opt-in, ≤25 MB per item) conversion history, using last-writer-wins + tombstones. Docs: [`sync/`](./sync/README.md), ADR-005 (vault ciphertext may travel over the paired channel; plaintext/keys never).
  - Android: `CAMERA` permission (QR scanning). New deps: `qrcode`, `jsqr` (bundled, no CDN).
  - Tests: 24 new Vitest cases (merge, secure channel, signaling, protocol, reminders + vault adapters) and `e2e/sync.spec.ts` (real WebRTC between two Chrome contexts).
- Documentation set in [`sync/`](./sync/README.md): user guide, security, developer guide, FAQ/troubleshooting, real-device test checklist; design in [`sync/ARCHITECTURE_SYNC.md`](./sync/ARCHITECTURE_SYNC.md).

### Fixed
- Vault: enrolling/revoking quick unlock no longer bumps `header.updatedAt` (it is the sync timestamp of the shared header).

### CI
- Android release build: Maven Central mirror (Google CDN) added ahead of `mavenCentral()`, Gradle cache enabled, and `gradlew` retried up to 3 times. The first `v0.3.0` rebuild failed in `build-android` with HTTP 429 from `repo.maven.apache.org` (rate limit on shared runner IPs), not a code error. Mirror not testable outside GitHub runners.

### Known limits
- Sync is not yet verified on real Windows/Android devices (camera permission in WebView2/Capacitor, real Wi-Fi, large history items); see [`sync/CHECKLIST_UJI_PERANGKAT.md`](./sync/CHECKLIST_UJI_PERANGKAT.md). Needs a Wi-Fi network that lets devices reach each other (no TURN fallback). Reminders and history are not encrypted at rest.

## [0.2.10] - 2026-12-07

Release notes: [`releases/v0.2.10.md`](./releases/v0.2.10.md). Release workflow now publishes the GitHub Release (notes + `SHA256SUMS.txt`); Android `versionCode` bumped to 2; service-worker cache bumped to `formaknot-shell-v2`.

### Added
- Vault: quick unlock with fingerprint / face (Android, Keystore-backed via `@capgo/capacitor-native-biometric`) and Windows Hello (WebAuthn passkey + PRF, Tauri). Opt-in from Vault settings; master password required again after 7 days, on password change, or after 5 failed attempts. The quick wrap is device-bound and never included in `.fkvault` backups.
- Vault documentation set in [`vault/`](./vault/README.md): user guide, security model, developer guide, build & release, FAQ.
- **Vault (`/vault`) — local, zero-knowledge credential & API key manager (Windows & Android only; disabled on web, ADR-004)**. Design: [`ARCHITECTURE_VAULT_REMINDERS.md`](./ARCHITECTURE_VAULT_REMINDERS.md).
  - Crypto core in `frontend/src/lib/vault/`: Argon2id (`hash-wasm`, device-calibrated, PBKDF2-SHA256 600k fallback) → KEK → random 256-bit Vault Key → HKDF per item → AES-256-GCM with `fkv1|id|rev` AAD; Recovery Key (160-bit, Crockford Base32); TOTP (RFC 6238); offline provider detection; password generator with rejection sampling; local audit (weak / reused / old passwords, expiring / rotation-due API keys); CSV import (Chrome/Edge, Firefox, Bitwarden); encrypted `.fkvault` backup + merge; re-authenticated CSV/`.env` export that bypasses `/history`.
  - The Vault Key lives only in a dedicated Web Worker (`vault.worker.ts`), terminated on lock (idle timeout, 60 s in background, leaving `/vault`, or the Lock button). Titles, usernames, URLs and providers are encrypted too.
  - UI (`components/vault/`): create wizard, unlock / forgot-password (atomic Recovery Key reset), two-pane list/detail, editors for logins (+TOTP), API keys and secure notes, clipboard auto-clear, tools dialog. Navbar link, "Ruang Pribadi" home section, Command Palette entry (item titles are not indexed).
  - Tests: 68 Vitest cases incl. Argon2id / PBKDF2 / RFC 6238 vectors, tamper/AAD-swap, and a storage canary; `e2e/vault.spec.ts` (run with `NEXT_PUBLIC_VAULT_DEV=1`).

- **Reminders (M4)** — bell + drawer, local-only, unencrypted IDB `formaknot_reminders`. Docs: [`reminders/`](./reminders/README.md).
  - Domain (`lib/reminders/domain/`): recurrence with anchor-day clamping, quiet hours (cross-midnight), escalation ladder (bell dot → today strip → one calm toast → daily digest → OS notice for *important* only), daily cap + coalescing, snooze presets, `planScheduleAhead`.
  - Vault-derived reminders (expired/expiring API keys, rotation due, weak passwords) use generic wording only; no names/secrets reach the reminders DB.
  - UI: ReminderBell, TodayStrip, drawer + editor with focus traps, Back button closes the drawer, cross-tab sync, command-palette actions, home card. Android background alarms via an injected Capacitor `LocalNotifications` bridge (plugin and manifest permissions were added later in this release, see Fixed; **unverified on a device**).
  - Tests: `noNetwork.test.ts` scans vault sources for network APIs; 145 Vitest cases total.
- Vault: CSV import now skips logins that already exist (same site + username + password); validation errors are structured (`reason`/`limit`) and localised; keyboard focus ring on file pickers; a newly issued Recovery Key has Copy + "I have saved it" and is cleared when the dialog closes; a stale tab flips to the unlock screen.
- Live browser QA report: [`reminders/LAPORAN_QA.md`](./reminders/LAPORAN_QA.md).

### Fixed
- Vault: editing an item no longer resets the form every few seconds. Session actions (`getItem`, `getSecret`, `totp`, `quickStatus`) now keep a stable identity; before, each activity tick re-ran the editor's load effect and overwrote typed input with the saved item.
- Android: bundle `@capacitor/local-notifications` and declare `POST_NOTIFICATIONS` / `SCHEDULE_EXACT_ALARM` so reminders can notify at the OS level while the app is closed (previously only in-app).
- Navbar: the reminder bell no longer pushes the hamburger off-screen below ~423 px.
- Contrast: white-on-`orange-600` CTAs raised to `orange-700` (WCAG AA).

### Security
- Tauri: Content-Security-Policy enabled (was `null`).
- FFmpeg core and Tesseract worker/core/language data are now self-hosted (`scripts/sync-vendor-assets.mjs`, runs on `postinstall`/`predev`/`prebuild`) — no runtime CDN loads. `NEXT_PUBLIC_FFMPEG_CORE_URL` can override for hosts with a < 32 MB per-file limit.
- Android: `allowBackup="false"` + `data_extraction_rules.xml` (no cloud backup or device-to-device transfer of app storage).

## [0.2.9] - 2026-11-30

### Added & Changed
- **Project Rebrand (`OmniForge` → `FormaKnot by IWNOTS`)**:
  - Renamed the project across the entire codebase to **FormaKnot** with attribution to **IWNOTS** *(Innovative Web and Network Oriented Technology Studio)* while preserving all 40 tools, hybrid browser/worker processing pipelines, and internal Python module import paths (`src/omniforge/`).
  - Updated Navbar, Footer, SEO metadata/JSON-LD, `/compare/formaknot-vs-smallpdf` route (removing legacy `/compare/omniforge-vs-smallpdf`), `sitemap.ts`, `manifest.webmanifest`, `sw.js`, `CommandPalette.tsx` (`formaknot:open-command-palette`), IndexedDB/localStorage keys (`formaknot_*`), downloadable archive/PDF filenames (`formaknot_merged.pdf`, `formaknot_bundle.zip`, `formaknot_favicon_pack.zip`), PDF producer metadata (`FormaKnot by IWNOTS`), FastAPI settings (`FORMAKNOT_*`, `FormaKnot API by IWNOTS`), Docker/env templates, tests, and documentation.
- **Most Popular / Frequently Used Dashboard Group (`registry.ts`, `ToolCategoryGrid.tsx`)**:
  - Added `POPULAR_TOOL_SLUGS`, `POPULAR_GROUP_META`, and `getPopularTools()` in `frontend/src/lib/tools/registry.ts` curating 8 daily core tools (`compress-pdf`, `target-size-pdf`, `merge-pdf`, `organize-pdf`, `pdf-to-word`, `images-to-pdf`, `remove-background`, `universal-upscaler`).
  - Added the interactive **`Most Popular (8)` / `Paling Populer (8)`** filter pill next to `All Categories`, rendered the top `data-category-section="popular"` 2×4 quick-access section ahead of the 7 functional categories (`8` sections total), respected `strictBrowserOnly` filtering automatically, and added `Populer / Popular` badges on popular cards in category/search views.

- **Dedicated All-Pages Visual Preview & Live Screenshot Refresh (`docs/PREVIEW.md`, `README.md`, `e2e/omniforge.spec.ts`)**:
  - Upgraded E2E synthetic PNG/WAV fixtures (`buildSubjectPngBuffer` multi-color emblem, `buildWavBuffer`) and switched workspace/studio/pipeline captures to crisp full-page renders (`fullPage: true`) after confirming final canvas/text/lock states (fixing incomplete/cropped and spinner states, and aligning `PipelineBuilder.tsx` subtitle count dynamically with `${PIPELINE_STEP_CATALOG.length}`).
  - Added E2E visual captures for all previously missing routes & tool categories (`/history`, `/privacy`, `/compare/formaknot-vs-smallpdf`, `/pipeline` catalog view, `/tools/watermark-pdf`, `/tools/pdf-layout`, `/tools/data-to-pdf`, `/tools/ebook-converter`, `/tools/favicon-generator`, `/tools/audio-converter`, `/tools/ocr-extract`, `/tools/protect-pdf`) — totaling **32 live screenshots** in `docs/screenshots/`.
  - Created standalone [docs/PREVIEW.md](./PREVIEW.md) organizing all 32 live screenshots across every route and category, and added a highlighted showcase overview inside root `README.md`.

- **Multi-Platform Native Executables (`apps/desktop/` Tauri v2 + PyInstaller Sidecar, `apps/mobile/` Capacitor 7 Android + iOS/iPadOS)**:
  - **Static Export & Platform Adapter (`frontend/src/lib/platform/runtime.ts`, `next.config.ts`, `client.ts`)**: Added dual-target `build:native` (`FORMAKNOT_BUILD_TARGET=native`, isolated `distDir: ".next-native"`, `output: "export"` into `frontend/out/`), `force-static` on `robots.ts` & `sitemap.ts`, unified `saveExportedBlob()` (native OS Save Dialog on Desktop, Capacitor Filesystem + OS Share Sheet on Android/iOS), `share_target` & `file_handlers` in `manifest.webmanifest`, `StagedFilesContext` `"formaknot:native-files"` listener, and `<WorkerConnectionCard />` on `/privacy` for LAN/Docker remote pairing.
  - **Bundled Python FastAPI + FFmpeg Sidecar (`sidecar_entry.py`, `build_sidecar.py`, `config.py`, `main.py`, `capabilities.py`)**: Added ephemeral `--port 0` / `--port-file` socket binding, `X-FormaKnot-Token` / `?token=` IPC auth guard, PyInstaller single-file sidecar packaging (`formaknot-worker-x86_64-pc-windows-msvc.exe`, `291.35 MB`) with bundled `ffmpeg.exe` & `ffprobe.exe` resolved inside frozen `_MEIPASS`.
  - **Desktop Executable (`apps/desktop/`) & Mobile/Tablet App (`apps/mobile/`)**:
    - Built Tauri v2 Desktop Windows installer **`FormaKnot-v0.2.9-windows-x64-setup.exe`** (`291.21 MB`) and Portable Windows bundle **`FormaKnot-v0.2.9-windows-x64-portable.zip`** (`294.53 MB`, pairing `FormaKnot.exe` + `formaknot-worker.exe`) with OS file associations, `25s` cold-start sidecar readiness retry, and full Windows process-tree shutdown cleanup (`taskkill /T /F`).
    - Scaffolded Capacitor 7 `android` & `ios` apps with `ACTION_SEND`/`ACTION_SEND_MULTIPLE`/`ACTION_VIEW` intents, `MainActivity` ContentResolver + Android Storage Access Framework (`ACTION_CREATE_DOCUMENT` & `ACTION_OPEN_DOCUMENT_TREE` configurable download folder), split **Download** + **Share** buttons (`ExportActions.tsx`), PKCS12 release signing (`apps/mobile/android/app/build.gradle`), signed **`FormaKnot-v0.2.9-android-release.apk`** (`5.47 MB`, v1+v2 verified by `apksigner` & verified APK asset chunks), **`FormaKnot-v0.2.9-android-release.aab`** (`5.30 MB`), and `SHA256SUMS.txt`.
  - **Native Static Export Sync Fix (`frontend/package.json`), Android Worker Auto-Detection & Expanded Pipeline (`runtime.ts`, `I18nProvider.tsx`, `pdfExtendedClient.ts`, `archiveClient.ts`, `pipelineClient.ts`, `pipeline_service.py`)**:
    - Fixed `build:native` in `frontend/package.json` where Next.js 16 `distDir: ".next-native"` with `output: "export"` emitted fresh static exports into `.next-native/` instead of `frontend/out/`, ensuring Capacitor Android and Tauri Desktop bundles always ship the latest static export (`out/`).
    - Resolved Capacitor WebView failures where Hybrid tools defaulted to `https://localhost:8000` despite no local Python server on Android: added SSR-safe `workerAvailable` / `preferLocalEngine` state (`probeWorkerAvailability()`, skipping `localhost` probe on Capacitor unless a LAN/Cloud worker is saved in `/privacy`) plus automatic mid-session `network_unreachable` fallback across `ToolWorkspace`, `PdfStudioWorkspace`, `PipelineBuilder`, and `BgMaskEditor`.
    - Upgraded 12 additional tools from `server` to `hybrid` on-device engines (`compress-pdf`, `target-size-pdf`, `archive-optimizer`, `page-numbers-pdf`, `pdf-layout`, `pdf-form-filler`, `upscale-pdf`, `markdown-to-pdf`, `pdf-to-text`, `ebook-converter`, `favicon-generator`, `compare-pdf`) plus multi-page PDF OCR, image EXIF stripping, Studio redactions, `organize_pdf` client pipeline rotation, automatic `.pdf` pass-through in `images_to_pdf` (`pipelineClient.ts` & `pipeline_service.py`), fast stream-first `target_size` PDF checks, and inline Worker-step guidance in `PipelineBuilder` — letting **32/40 tools + `/studio` + `21/23` pipeline steps** run directly on Android while guiding users cleanly to `/privacy` for the remaining 8 Office/AES-256 tools.
  - **Layperson-Friendly Error Handling, Single Alert UX & Protected PDF CORS Fix (`humanizeError.ts`, `main.py`, `pdf_service.py`)**:
    - Added centralized plain-language translator [`frontend/src/lib/errors/humanizeError.ts`](../frontend/src/lib/errors/humanizeError.ts) across `ToolWorkspace`, `PipelineBuilder`, `PdfStudioWorkspace`, and `BgMaskEditor` (removing jargon like `"Network request to local worker failed."` / HTTP codes and guiding non-technical users clearly in ID/EN).
    - Deduplicated failed progress cards in `ToolWorkspace` & `PipelineBuilder` (hiding fake `99%` bars and duplicate error banners so errors display once cleanly).
    - Fixed FastAPI inner middleware (`main.py`) so CORS headers remain intact on `400`/`422`/`500` responses for Tauri WebView2 origins, and added `open_fitz_pdf()` + `pikepdf.PasswordError` handling across PDF/OCR/Office/Privacy services so password-locked PDFs return clean `400 pdf_password_required` guidance instead of raw `500 ValueError` CORS drops.
  - **Release Documentation & CI Automation (`docs/INSTALL.md`, `.github/workflows/release.yml`)**:
    - Authored complete multi-platform end-user & developer installation manual [docs/INSTALL.md](./INSTALL.md) (Windows Installer & Portable ZIP, Android `.apk`, iOS/iPadOS Xcode, macOS/Linux, SHA-256 verification, and LAN Worker pairing via `/privacy`), expanded [docs/ARCHITECTURE.md](./ARCHITECTURE.md) with the multi-platform native architecture diagram, and added [`.github/workflows/release.yml`](../.github/workflows/release.yml) for automated multi-OS tag builds (`windows-latest`, `macos-latest`, `ubuntu-24.04`, Android).

### Verified
- `ruff check src tests`: `All checks passed!`
- `mypy src`: `Success: no issues found in 39 source files`
- `pytest -v`: `24 passed` (incl. `test_desktop_ipc_token_enforcement` and locked PDF CORS 400 validation)
- `npm test` (Vitest): `22 passed` (incl. Android SAF folder picker vs Share isolation, Capacitor auto-detection, 32 hybrid / 8 server registry audit, `humanizeError.ts`, extended client engines & pipeline tests)
- `npm run lint` (ESLint): `0 errors, 0 warnings`
- `npm run build` & `npm run build:native`: `49` web routes + `49` static export routes (`frontend/out/`)
- Release binaries verified & checksummed (`releases/v0.2.9/SHA256SUMS.txt`):
  - `FormaKnot-v0.2.9-windows-x64-setup.exe` (`291.21 MB`)
  - `FormaKnot-v0.2.9-windows-x64-portable.zip` (`294.53 MB`)
  - `FormaKnot-v0.2.9-android-release.apk` (`5.47 MB`, `apksigner verify` v1+v2 `true`, verified `saveFileToUserLocation` chunk inside APK)
  - `FormaKnot-v0.2.9-android-release.aab` (`5.30 MB`)
- `npx playwright test --workers=1 --reporter=list`: `15 passed (22.1s)` + direct static export `frontend/out/` `mobile-fallback.spec.ts` `1 passed (2.1s)`

## [0.2.8] - 2026-11-30

### Added & Changed
- **PDF Reposition & Margin Alignment Tool (`/tools/reposition-pdf`, `PdfRepositionPreview.tsx`, `pdfClient.ts`, `pdf_service.py`)**:
  - Added `/tools/reposition-pdf` (**40** tools in registry, **49** static/SSG routes) with hybrid Browser (`repositionPdfInBrowser`) + FastAPI Worker (`POST /api/v1/pdf/reposition`) execution and composable `reposition_pdf` pipeline step (**23** pipeline operations).
  - Interactive drag-to-shift sheet canvas displaying real rendered PDF pages over paper grids with live X/Y offsets (`-600..+600 pt`), scaling (`25%–200%`), clockwise rotation (`0°/90°/180°/270°`), target paper fitting (`Original`/`A4`/`Letter`/`Legal`), portrait/landscape orientation, alignment anchors (`Center`, `Top-Left`, `Top-Right`, `Bottom-Left`, `Bottom-Right`), `Mirror Even Pages` duplex binding gutter, `Preset Margin Jilid (+36pt)`, and page-range filtering.
- **PDF Studio Drag-and-Drop Page Reordering (`PdfStudioWorkspace.tsx`)**:
  - Added HTML5 drag-and-drop page card reordering, `Reverse Order` (`Balik Urutan`), and `Clone page` buttons in `/studio`.

### Verified
- `ruff check src tests`: `All checks passed!`
- `mypy src`: `Success: no issues found in 38 source files`
- `pytest -v`: `23 passed, 2 warnings in 29.63s`
- `npm test` (Vitest): `16 passed`
- `npm run lint` (ESLint): `0 errors, 0 warnings`
- `npm run build` (Next.js 16.4.6 Turbopack): `49` routes compiled cleanly
- `npx playwright test --reporter=list`: `11 passed (15.0s)`

## [0.2.7] - 2026-11-30

### Added & Changed
- **All-Slides Multi-Page PDF Reviewer (`PdfSlidesPreviewStage.tsx`, `previewMedia.ts`, `BeforeAfterInspector.tsx`, `PipelineBuilder.tsx`, `PdfStudioWorkspace.tsx`)**:
  - Replaced single-page PDF preview rendering with progressive all-slide PDF viewing across Tool Result Review, Workflow Pipeline output, and Exported Studio PDFs (`Slide #1..#N` navigation, clickable right-hand slide selector strip, and `Semua Slide (N)` grid toggle).
- **Context-Aware Before/After Slider Gating (`supportsVisualCompareSlider`, `BeforeAfterInspector.tsx`, `ToolWorkspace.tsx`)**:
  - Automatically hides the `"Asli -> Hasil"` split comparison slider on PDF merges and workflows without meaningful pixel-for-pixel diffs (`merge-pdf`, `compress-pdf`, `target-size-pdf`, `split-pdf`, `organize-pdf`, `images-to-pdf`, `protect-pdf`, `unlock-pdf`, `doc-to-pdf`, `pipeline`), showing clean `Pratinjau Hasil` review instead while preserving split comparison on visual workflows (`compress-image`, `universal-upscaler`, `remove-background`, `upscale-pdf`, `watermark-pdf`).
- **Proportional Tall Preview Sections (`ZoomablePreviewFrame.tsx`, `BeforeAfterInspector.tsx`, `PipelineBuilder.tsx`, `PdfStudioWorkspace.tsx`, `BgMaskEditor.tsx`, `ToolSpecialResults.tsx`)**:
  - Enlarged stage bounds up to `920×740 px` (`1100×860` on Expand) so portrait A4 documents and tall images render full-height without vertical flattening (`gepeng`) inside wide cards.

### Verified
- `npm test` (Vitest): `15 passed`
- `npm run lint` (ESLint): `0 errors, 0 warnings`
- `npm run build` (Next.js 16.4.6 Turbopack): `48` routes compiled cleanly
- `npx playwright test --reporter=list`: `10 passed (12.4s)`

## [0.2.6] - 2026-11-30

### Added & Changed
- **Remove BG Interactive Magic Restore & Magic Remove Studio (`bgMaskRefine.ts`, `BgMaskEditor.tsx`, `BeforeAfterInspector.tsx`, `ToolWorkspace.tsx`)**:
  - Added `Magic Restore / Hapus` editor directly inside Background Remover result cards (`BeforeAfterInspector`), preserving aspect-fitted framing, `100%–500%` zoom, drag-pan, and live `Intip Asli (Ghost)` original overlay (`0%/35%/65%`) so users can accurately point/brush onto erased or missed areas on the output image.
  - Added 5 interactive tools (`Magic Restore`, `Magic Remove`, `Brush Restore`, `Brush Remove`, `Pan`) with adjustable `Brush Radius` (`4–80px`), `Magic Tolerance` (`8–85`), `Edge Softness` (`0–4px`), floating scaled cursor ring, `20`-step Undo/Redo + Reset, lazy transparent cutout extraction for `solid`/`blur`/`jpg` results, and instant result sync (`Unduh` & `Unduh Semua (.zip)`).
- **Backend Mask & GrabCut Edge Snap (`POST /api/v1/image/refine-bg`, `schemas.py`, `bg_remover.py`, `image.py`)**:
  - Added `ImageBgRefineOptions` and `refine_background` supporting `apply_mask` compositing and `grabcut_snap` OpenCV GrabCut contour snapping guided by user restore (`keep_mask_file`) and erase (`erase_mask_file`) hints.

### Verified
- `ruff check src tests`: `All checks passed!`
- `mypy src`: `Success: no issues found in 38 source files`
- `pytest -v`: `22 passed, 2 warnings in 28.56s`
- `npm test` (Vitest): `14 passed`
- `npm run lint` (ESLint): `0 errors, 0 warnings`
- `npm run build` (Next.js 16.4.6 Turbopack): `48` routes compiled cleanly
- `npx playwright test --reporter=list`: `10 passed (11.3s)`

## [0.2.5] - 2026-11-29

### Added & Changed
- **Expanded 22-Operation Workflow Pipeline (`schemas.py`, `pipeline_service.py`, `pipelineCatalog.ts`, `PipelineStepParams.tsx`, `PipelineBuilder.tsx`)**:
  - Doubled pipeline capabilities from `11` to **22** composable steps (`merge_pdf`, `split_pdf`, `organize_pdf`, `compress_pdf`, `upscale_pdf`, `watermark_pdf`, `page_numbers_pdf`, `pdf_layout`, `protect_pdf`, `unlock_pdf`, `images_to_pdf`, `to_pdf`, `convert_document`, `pdf_to_images`, `ocr_extract`, `remove_background`, `convert_image`, `generate_favicon`, `process_media`, `strip_metadata`, `optimize_archive`, `pack_archive`).
  - Added `All (22)`, `PDF Tools (10)`, `Convert & OCR (5)`, `Image & AI (3)`, and `Media & Archive (4)` category filter tabs, **5 curated 1-click starter recipes**, inline per-step parameter editors, and file/step Clear controls.
- **Reorganized 7-Section Dashboard (`registry.ts`, `ToolCategoryGrid.tsx`)**:
  - Split `video-audio` out from `media-image`, defined explicit `CATEGORY_ORDER` and localized category subtitles, and sorted all **39** tools across **7** workflow-priority groups: `compress` (6), `organize-edit` (8), `to-pdf` (6), `from-pdf` (6), `media-image` (4), `video-audio` (4), and `security-ocr` (5).
  - Rendered titled grouped sections (`data-category-section`) with count badges in the default `All Categories` view and `(N)` counts on filter pills.

### Fixed
- **Rotated PDF Crop/N-Up Imposition (`pdf_service.py`)**: Updated `crop_and_nup_pdf` to skip `set_cropbox` when margins are zero and map visible coordinates via `page.derotation_matrix` clamped inside `page.mediabox`, eliminating `ValueError: CropBox not in MediaBox` after `organize_pdf` rotation steps.

### Verified
- `ruff check src tests`: `All checks passed!`
- `mypy src`: `Success: no issues found in 38 source files`
- `pytest -v`: `21 passed, 2 warnings in 26.46s`
- `npm test` (Vitest): `13 passed`
- `npm run lint` (ESLint): `0 errors, 0 warnings`
- `npm run build` (Next.js 16.4.6 Turbopack): `48` routes compiled cleanly
- `npx playwright test --reporter=list`: `9 passed (12.7s)`

## [0.2.4] - 2026-11-29

### Added & Changed
- **Aspect-Fitted Result Previews + Interactive Zoom & Pan (`ZoomablePreviewFrame.tsx`, `previewMedia.ts`, `BeforeAfterInspector.tsx`, `ToolSpecialResults.tsx`, `PdfStudioWorkspace.tsx`, `PipelineBuilder.tsx`)**:
  - Replaced full-width fixed-height (`h-64 w-full`) preview boxes in `BeforeAfterInspector` and visual diff cards with `ZoomablePreviewStage` + `computeFittedBox`, sizing every preview frame tightly to its output orientation and natural aspect ratio (`Portrait`, `Landscape`, `Square`) without wasted margins or letterbox voids, while showing exact dimension badges (`e.g. 120×240 → 240×480 px`).
  - Added `100%–500%` Zoom In/Out buttons, double-click zoom toggle, wheel zoom, Expand/Compact toggle, Reset, and boundary-clamped pointer drag-to-pan across Before/After image/PDF comparisons, Compare Two PDFs diff panels, Pipeline outputs, and exported Studio PDFs, plus compact `<video>` / `<audio>` players for media results.
  - Added `75%–250%` Canvas Zoom & scrollable pan viewport to Interactive PDF Studio (`/studio`) with zoom-scaled overlay font sizes (`previewScale`).

## [0.2.3] - 2026-11-29

### Added & Changed
- **Per-File Batch & Global Operation Progress Bars (`OperationProgressBar.tsx`, `client.ts`, `ToolWorkspace.tsx`, `PdfStudioWorkspace.tsx`, `PipelineBuilder.tsx`)**:
  - Added `InlineFileProgress` right beside each queued batch file row (`Antrean / Unggah % / Proses % / Selesai 100%`) and `OperationProgressBanner` across Tool Workspaces, PDF Studio loading/export, and Workflow Pipeline execution, backed by XHR upload/processing progress callbacks and SSE/Canvas/WASM progress listeners.
- **AI Background Remover (`bg_remover.py`, `imageClient.ts`, `BeforeAfterInspector.tsx`, `/tools/remove-background`)**:
  - Added `/tools/remove-background` (`39` registered tools, `48` Next.js routes), `POST /api/v1/image/remove-bg`, and Pipeline step `remove_background` using `rembg` ONNX models (`u2netp`, `u2net`, `isnet-anime`, `isnet-general-use`, `silueta`) with offline OpenCV GrabCut fallback plus Browser-Only Canvas chroma matte (`removeBackgroundInBrowser`).
  - Supports transparent PNG/WebP cutouts, solid backdrop fills (including passport presets & color picker), portrait bokeh blur replacement, edge feathering, alpha matting polish, and CSS checkerboard previews in `BeforeAfterInspector.tsx`.

## [0.2.2] - 2026-11-29

### Added & Changed
- **Interactive PDF Studio Editing (`StudioCanvasOverlays.tsx`, `PdfStudioWorkspace.tsx`, `SignaturePadModal.tsx`)**:
  - Added free drag-to-move (plus Arrow-key nudge), corner resize (proportionally scaling text font size and frame width without clipping), top circular drag-to-rotate knob (`-180°` to `180°`), double-click inline text editing, and a persistent **Select / Edit** inspector bar with live text/size/color controls, `-15°/+15°/+90°/0°` quick rotation buttons, slider, `W%`, `Duplicate`, `Swap Stamp`, and `Delete`.
  - Upgraded `SignaturePadModal.tsx` with selectable pen stroke width (`2/3/5/8px`), custom `<input type="color">` ink picker, and multi-stroke Undo history.
- **Interactive Watermark Canvas & Synchronized Export (`WatermarkPlacementPreview.tsx`, `pdfClient.ts`, `pdf_service.py`, `schemas.py`)**:
  - Added draggable A4 placement preview (`WatermarkPlacementPreview.tsx`) for `/tools/watermark-pdf` mapping directly to `"custom"` `(customX, customY)` coordinates with live `-180..180°` rotation, size, opacity, color, and page range controls always expanded.
  - Synchronized clockwise screen rotation math across Browser `pdf-lib` (`centerRotatedOrigin`, `degrees(-rotateDeg)`) and Backend `PyMuPDF` (`fitz.Matrix(-angle)`) + Pillow (`Image.rotate(-deg, expand=True)`).
- **Image Custom Rotate & Pipeline Step Editors (`ToolWorkspace.tsx`, `PipelineBuilder.tsx`)**:
  - Exposed arbitrary `rotateDeg` (`0–359°`) and `keepAspectRatio` controls on image processing workspaces and inline editable controls on `watermark_pdf`, `upscale_pdf`, and `convert_image` steps in `/pipeline`.

## [0.2.1] - 2026-11-29

### Added
- **Cross-Format Upscaler Suite (`upscaler.py`, `imageClient.ts`, `mediaClient.ts`, `ToolWorkspace.tsx`)**:
  - Added dedicated `/tools/universal-upscaler` and `/tools/upscale-pdf` (`POST /api/v1/pdf/upscale`, `38` total registered tools, `47` compiled Next.js static/SSG routes).
  - Images (`JPG`/`PNG`/`WebP`/`AVIF`/`TIFF`/`BMP`): OpenCV 5.1 (`cv2.INTER_LANCZOS4` + unsharp sharpening, `fastNlMeansDenoisingColored` denoise mode, or `NEAREST` pixel-art mode) on backend and multi-pass high-quality Canvas + 3x3 unsharp kernel in Browser-Only Mode.
  - Video & GIF (`MP4`/`WebM`/`MOV`/`MKV`/`GIF`): `1.5x–3x` factor scaling + `1440p` (2K) / `2160p` (4K) upscaling via FFmpeg `flags=lanczos` + `unsharp=5:5:0.75:3:3:0.35` across sync worker, SSE background streaming, and Browser FFmpeg WASM.
  - Audio (`MP3`/`WAV`/`FLAC`/`M4A`/`OGG`/`Opus`): `44.1 / 48 / 96 kHz` Hi-Res sample-rate upsampling (`-ar`) and FFmpeg clarity/loudness boost (`highpass`, `treble`, `-14 LUFS loudnorm`).
  - PDF, Docs, Favicons & Archives: OpenCV CLAHE contrast + super-resolution PDF scan upscaler (`/pdf/upscale` + `upscale_pdf` pipeline step), `pdf-to-images` `1.5x–4x` upscaling, PDF->PPTX upscaled DPI, tiny-logo Favicon upscaling, and ZIP/TAR nested image/PDF upscaling.

## [0.2.0] - 2026-11-29

### Fixed
- **PDF Studio Rotation Rendering & Coordinates**: Replaced cropped CSS `transform: rotate(...)` thumbnails/previews in `PdfStudioWorkspace.tsx` with true `pdfjs-dist` rotated viewport rendering (`getViewport({ scale, rotation })`), sized thumbnails cleanly (`h-36 object-contain`), added an explicit `Rotate 90°` editor toolbar button, aligned `pdf-lib` export placement via `embedPage` + `drawPage`, and normalized PyMuPDF streams (`wrap_contents()`) on rotated backend pages.

### Added
- **New Formats & Generators**:
  - `archive-optimizer` (`/api/v1/archive/inspect`, `/pack`, `/optimize`) for path-traversal-safe ZIP/TAR optimization & bundling.
  - `favicon-generator` (`/api/v1/favicon/generate`) generating multi-size `.ico`, Apple Touch & PWA 192/512 PNGs, `site.webmanifest`, and HTML snippet pack.
  - `ebook-converter` (`/api/v1/convert/document` `.epub` two-way support with Pandoc + pure-Python fallback).
- **PDF Power Tools**:
  - `page-numbers-pdf` (`/api/v1/pdf/page-numbers`), `pdf-layout` (`/api/v1/pdf/layout` margin crop + 1/2/4-up), `compare-pdf` (`/api/v1/pdf/compare` text & visual pixel diff), and `pdf-form-filler` (`/api/v1/pdf/forms/inspect` & `/fill`).
- **UX & Offline Upgrades**:
  - Real-time SSE progress bar + ETA + Cancel controls (`/api/v1/jobs/media`, `/events`, `/cancel`, `/download`).
  - Shareable URL `?config=` preset encoding/decoding across tools & `/pipeline` (`shareConfig.ts`).
  - Global `Ctrl+K` / `Cmd+K` Command Palette indexing all 36 tools, routes, and quick theme/language/privacy toggles.
  - Progressive Web App (`manifest.webmanifest`, `sw.js`, `PwaRegistrar.tsx`, generated `icon-192.png` / `icon-512.png` / `favicon.ico`).
  - On-demand browser-side `@ffmpeg/ffmpeg` WASM runtime (`mediaClient.ts` + vendored `/vendor/ffmpeg/` UMD worker) for hybrid local audio/video processing without COOP/COEP headers.

## [0.1.0] - 2026-11-29

### Added
- **Python FastAPI Backend (`backend/src/omniforge`)**:
  - Capability auto-detection (`Docker` LibreOffice/Ghostscript/Tesseract/FFmpeg + Local host fallbacks).
  - Binary-search target file-size optimization engine (`target_size.py`) for PDF and images + 2-pass FFmpeg bitrate sizing for video/audio.
  - Full endpoints for PDF compress/merge/split/organize/watermark/studio-export/protect/unlock/to-images, Image processing, Two-way Document/Data conversion, FFmpeg Media/GIF/Audio extraction, OCR (`Tesseract` / `RapidOCR`), Privacy metadata inspect/strip/purge, and Multi-step Workflow Pipeline execution.
  - Ephemeral context-managed temp workspaces with background TTL sweeper.
- **Next.js App Router Frontend (`frontend/`)**:
  - Swiss Flat Utility UI (`ui-ux-pro-max` + `ui-ux-designer`) with Light/Dark theme switcher and Bilingual `ID / EN` switcher.
  - Zero-upload browser client engines (`pdf-lib`, `pdfjs-dist`, Canvas, `JSZip`, `Tesseract.js`, tabular CSV/JSON/MD).
  - Smart Auto-Detect Homepage Dropzone, 28+ Tool Registry pages (`/tools/[slug]`), Progressive Disclosure Custom Controls + Saved Custom Presets, Before/After visual split-slider Inspector, Interactive PDF Studio (`/studio`), Workflow Pipeline Builder (`/pipeline`), and IndexedDB Local History (`/history`).
  - Technical & Content SEO (`robots.ts`, `sitemap.ts`, `generateMetadata`, `SoftwareApplication`/`BreadcrumbList`/`FAQPage` JSON-LD, `/compare/omniforge-vs-smallpdf`, `/privacy`).
- **Deployment & Documentation**:
  - `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/vercel.json`, `frontend/wrangler.jsonc`, `frontend/open-next.config.ts`.
  - Complete `docs/` suite (`SETUP.md`, `DEPLOYMENT.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `API_REFERENCE.md`, `SEO_STRATEGY.md`, `VALIDATION_REPORT.md`, `WORKLOG.md`).
