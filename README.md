# FormaKnot by IWNOTS — Universal File Converter, Compressor & PDF Studio

> **Universal Privacy-First File Utility Platform** developed by **IWNOTS** *(Innovative Web and Network Oriented Technology Studio)* — built with **Next.js 16 (App Router, TypeScript, Tailwind CSS v4)** and **Python FastAPI**.

**FormaKnot** combines **40 modular tools**, a **curated Most Popular quick-access group**, an **Interactive PDF Studio** (`/studio`), a **23-step Workflow Pipeline Builder** (`/pipeline`), and a **Hybrid Browser / Ephemeral Worker architecture** — all without daily paywalls, accounts, or forced cloud uploads.

---

## Live Preview (`v0.3.0`)

> **[Open Complete All-Pages Visual Preview Gallery (`32` Live Screenshots) → `docs/PREVIEW.md`](./docs/PREVIEW.md)**

> **Brankas (password, API key, TOTP — Windows & Android) → [`docs/vault/README.md`](./docs/vault/README.md)**
> **Sinkronisasi antar perangkat (WiFi + QR, tanpa server) → [`docs/sync/README.md`](./docs/sync/README.md)**
> **Pembaruan (cek versi lewat GitHub, koneksi hanya saat diminta) → [`docs/updates/README.md`](./docs/updates/README.md)**
> Covers every route (`/`, `/studio`, `/pipeline`, `/history`, `/privacy`, `/compare/formaknot-vs-smallpdf`) and representative live tool runs across all **7** categories.

### 1. Launcher, Dark Mode & Most Popular Dashboard (`40` Tools in `Most Popular` + `7` Categories)

| Homepage — Light Mode (`ID`, `1440px`) | Homepage — Dark Mode (`EN`, `1440px`) |
| :---: | :---: |
| ![FormaKnot Homepage Light Mode](./docs/screenshots/home-light-1440.png) | ![FormaKnot Homepage Dark Mode](./docs/screenshots/home-dark-1440.png) |

**Curated `Paling Populer (8)` / `Most Popular (8)` Filter & Top Section** — instant 1-click access to the 8 most frequently used PDF, compression, conversion, and AI tools (`Kompres PDF`, `PDF Target Ukuran`, `Gabung PDF`, `PDF Studio`, `PDF ke Word`, `Gambar ke PDF`, `Hapus Background AI`, `Upscaler Universal`), placed above all 7 functional category sections (`Mode Khusus Browser` aware):

![Dashboard Popular and Grouped Sections](./docs/screenshots/dashboard-grouped-sections.png)

---

### 2. Interactive PDF Studio & Visual Repositioning

| Interactive PDF Studio (`/studio`) | Visual Reposition & Binding Margin (`/tools/reposition-pdf`) |
| :---: | :---: |
| ![Interactive PDF Studio Flexible Move Resize Rotate](./docs/screenshots/studio-interactive-edit.png) | ![PDF Reposition Canvas and Gutter Margin](./docs/screenshots/pdf-reposition-workspace.png) |

- **`/studio`**: Drag-and-drop page reordering, clone/reverse pages, upright viewport-level rotation, free move/resize/drag-to-rotate (`-180°..+180°`) text annotations & eSign stamps, inline double-click text editing, and permanent PyMuPDF redactions.
- **`/tools/reposition-pdf`**: Drag-to-shift sheet canvas with live X/Y offsets (`±600pt`), content scaling (`25%–200%`), paper target fitting (`A4`/`Letter`/`Legal`), alignment anchors, and duplex `Mirror Even Pages` binding gutter.

---

### 3. AI Background Remover, Magic Restore / Remove & Batch Progress

| Batch Queue Progress + AI BG Remover (`rembg`) | Inline Magic Restore & Magic Remove Studio |
| :---: | :---: |
| ![Batch Progress Bars and AI Background Remover](./docs/screenshots/batch-progress-bg-remover.png) | ![Remove BG Interactive Magic Restore and Remove Studio](./docs/screenshots/bg-magic-restore-erase.png) |

- **Per-File Progress Bars**: Every queued item displays its live adjacent upload & processing progress bar alongside the overall batch meter (`3/3 file 100%`) and 1-click `Unduh Semua (.zip)`.
- **Magic Restore / Remove Touch-Up**: Inline flood-fill `Magic Restore`, `Magic Remove`, manual `Brush Restore/Erase`, `Intip Asli (Ghost)` underlay (`0%/35%/65%`), `100%–500%` zoom & pan, 20-step Undo/Redo, and OpenCV `AI GrabCut Snap Tepi`.

---

### 4. Universal Format Upscaler & Smart Result Inspector

| Universal Upscaler (`2x–4x`, `2K/4K`, `48/96kHz`) | Multi-Slide PDF Review (`All Slides` + Grid) | Tight Aspect-Fitted Zoom & Drag-Pan |
| :---: | :---: | :---: |
| ![Universal Format Upscaler](./docs/screenshots/universal-upscaler.png) | ![Multi-Page Merged PDF All Slides Review](./docs/screenshots/merge-pdf-all-slides.png) | ![Aspect-Fitted Portrait Zoom and Drag-Pan](./docs/screenshots/portrait-zoom-pan-inspector.png) |

- **All-Format Upscaling**: Supports Image (`1.5x–4x` Lanczos Sharp, Detail+Denoise, Pixel Art), PDF HD Scans (`300/600 DPI` + CLAHE), Video (`2K 1440p` / `4K 2160p`), Audio (`48/96 kHz` Hi-Res + Loudness), and nested Archive packs.
- **Smart Result Review**: Multi-page PDFs render progressively across all slides (`Fokus` / `Semua Slide`), omit unnecessary before/after split sliders on merges & text transforms, and fit frames dynamically (`Portrait` / `Landscape` / `Square`) with `Zoom In/Out` and drag-to-pan.

---

### 5. 23-Step Workflow Pipeline, Visual PDF Compare & Command Palette (`Ctrl+K`)

| **23-Step Pipeline Builder (`/pipeline`)** | **Standalone Pages (`/history`, `/privacy`, `/compare/...`)** |
| :---: | :---: |
| ![Pipeline Builder 23-Step Catalog](./docs/screenshots/pipeline-builder-catalog.png) | ![Zero-Login Local History Page](./docs/screenshots/history-page.png) |

| **Executed Pipeline Run** | **Visual PDF Compare (`/tools/compare-pdf`)** | **Command Palette (`Ctrl+K`)** |
| :---: | :---: | :---: |
| ![Workflow Pipeline Execution and Report](./docs/screenshots/pipeline-executed.png) | ![Compare PDF Pixel and Text Diff](./docs/screenshots/compare-pdf-diff.png) | ![Global Command Palette Ctrl+K](./docs/screenshots/command-palette.png) |

> See [docs/PREVIEW.md](./docs/PREVIEW.md) for the complete gallery including `/privacy`, `/compare/formaknot-vs-smallpdf`, `/tools/watermark-pdf`, `/tools/pdf-layout`, `/tools/data-to-pdf`, `/tools/ebook-converter`, `/tools/favicon-generator`, `/tools/audio-converter`, `/tools/ocr-extract`, `/tools/protect-pdf`, and responsive breakpoints (`375px`–`1440px`).

---

## Tool Catalog Overview (`40` Registered Tools)

| Dashboard Group | Count | Highlights | Execution Modes |
| :--- | :---: | :--- | :--- |
| **Most Popular** *(Quick Access)* | **8** | `Compress PDF`, `Target-Size PDF`, `Merge PDF`, `PDF Studio`, `PDF to Word`, `Images to PDF`, `AI Background Remover`, `Universal Upscaler` | Browser / Hybrid / Worker |
| **1. Compress & Optimize** | **6** | `Compress PDF`, `Target-Size PDF (< X MB)`, `Compress Image`, `Compress Video`, `Compress Audio`, `ZIP / TAR Archive Optimizer` | Hybrid *(All on-device + Worker)* |
| **2. PDF Studio & Edit** | **9** | `PDF Studio` (`/studio`), `Merge PDF`, `Split PDF`, `Watermark PDF` *(interactive placement)*, `Page Numbers`, `Crop & 1/2/4-Up Layout`, `Reposition Content & Margin`, `PDF Form Filler`, `Upscale PDF Scan` | Browser / Hybrid *(All on-device + Worker)* |
| **3. Convert to PDF & Data** | **6** | `Images to PDF`, `Word -> PDF`, `Excel -> PDF`, `PowerPoint -> PDF`, `Markdown / HTML -> PDF`, `CSV / JSON -> PDF` | Browser / Hybrid / Worker |
| **4. Extract PDF & eBook** | **6** | `PDF -> Word`, `PDF -> Excel`, `PDF -> PowerPoint`, `PDF -> Images`, `PDF -> Text / Markdown`, `eBook Converter (EPUB <-> DOCX/MD/PDF)` | Hybrid / Worker |
| **5. Image, AI & Icons** | **4** | `AI Background Remover` + *Magic Restore/Remove*, `Universal Format Upscaler`, `Image Format Converter` (`JPG/PNG/WebP/AVIF/BMP/TIFF/ICO/HEIC`), `Favicon & PWA Pack` | Hybrid *(All on-device + Worker)* |
| **6. Video, GIF & Audio** | **4** | `Video Converter` (`MP4/WebM/MOV/MKV`), `Video to Animated GIF`, `Audio Converter` (`MP3/WAV/M4A/OGG/FLAC/OPUS`), `Extract Audio from Video` | Hybrid *(WASM + Worker)* |
| **7. OCR, Security & Compare** | **5** | `OCR Text & Searchable PDF`, `Protect PDF (AES-256)`, `Unlock PDF`, `Metadata / EXIF Stripper`, `Compare Two PDFs` | Hybrid / Worker |

Plus **`/pipeline`**: chains **23 modular operations** and **5 curated 1-click starter recipes** (`Dokumen Portal < 500KB`, `Scan -> OCR + HD + Kunci`, `Foto -> Hapus BG + 2x WebP`, `PDF -> Nomor + 2-Up + Kompres`, `Video -> Audio MP3 48kHz`) in one execution with zero repeated download-upload loops.

---

## Why FormaKnot?

| Advantage | How FormaKnot by IWNOTS Delivers It |
| :--- | :--- |
| **Zero Daily Paywalls** | Unlimited single and batch processing with 1-click `.zip` bundles (`formaknot_<tool>_batch.zip`). |
| **Browser-First Privacy Shield** | Client engines (`pdf-lib`, `pdfjs-dist`, Canvas, `JSZip`, `Tesseract.js`, UMD `@ffmpeg/ffmpeg`) run 100% locally in-browser when possible, paired with explicit execution badges (`Lokal` / `Hybrid` / `Worker`) and an instant **Browser-Only Mode** switch. |
| **Exact Target File Size** | Enter strict upload caps (`200 KB`, `500 KB`, `1 MB`, or custom KB) — binary-search compression (`target_size.py`) and 2-pass FFmpeg bitrate sizing hit the exact limit automatically. |
| **Ephemeral Worker Auto-Cleanup** | Backend `job_workspace()` creates isolated `uuid4` temp workspaces that wipe immediately inside `finally:` plus a 900s background TTL sweeper and manual `DELETE /api/v1/privacy/purge`. |
| **Full Custom Mode & Presets** | Independently tune DPI, quality, upscaling, bitrate/sample rate, trims, paper sizes, margins, angles, and save reusable presets locally or share via `?config=` links. |

---

## Quickstart

### Option A — Local Development (Windows / macOS / Linux)

**1. Backend (Python `>= 3.11`, FastAPI on `:8000`)**
```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\uvicorn.exe omniforge.main:app --host 0.0.0.0 --port 8000 --reload
```

**2. Frontend (Node `>= 20`, Next.js 16 on `:3000`)**
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` (Swagger API docs: `http://localhost:8000/docs`).

### Option B — Docker Compose Full Stack

Runs Next.js frontend + FastAPI backend bundled with `LibreOffice`, `Ghostscript`, `Tesseract OCR`, `Pandoc`, and `FFmpeg` in an isolated `/tmp/formaknot` RAM `tmpfs`:

```bash
cp .env.example .env
docker compose up --build
```

---

### Option C — Native Desktop (`.exe` / `.zip`), Tablet & Android Mobile (`.apk` / `.aab`)

> **[Download Prebuilt Releases (`v0.3.0`) on GitHub](https://github.com/Iwnots-Studio/FormaKnots/releases/tag/v0.3.0)** · **[Full End-User & Developer Installation Guide → `docs/INSTALL.md`](./docs/INSTALL.md)**

| Release Asset (`v0.3.0`) | Format | Notes |
| :--- | :--- | :--- |
| **`FormaKnot_0.3.0_x64-setup.exe`** | Windows x64 NSIS Installer | Full offline suite (Tauri v2 + bundled FastAPI & FFmpeg sidecar + OS file associations) |
| **`FormaKnot_0.3.0_aarch64.dmg`** | macOS (Apple Silicon) | Tauri v2 build from CI |
| **`FormaKnot_0.3.0_amd64.AppImage`** / **`.deb`** | Linux x64 | Tauri v2 build from CI |
| **`app-release.apk`** / **`app-release.aab`** | Android APK / App Bundle | **32/40 tools + Studio + Pipeline on-device**, Vault, Reminders, device sync; iOS/iPadOS Xcode project in `apps/mobile/ios/App/` |
| **`SHA256SUMS.txt`** | Checksums | SHA-256 digests for every asset (file names and sizes are listed on the release page) |

Build from source:
- **Windows Desktop Release (NSIS Setup)**:
  ```powershell
  cd backend && .\.venv\Scripts\python.exe scripts\build_sidecar.py
  cd ..\apps\desktop && npm install
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-release.ps1 -Version "0.3.0"
  ```
- **Android Signed Release APK/AAB & iOS/iPadOS (`apps/mobile/ios/`)**:
  ```powershell
  cd apps\mobile && npm install
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-release.ps1 -Version "0.3.0"
  ```

---

## Verification Status (`v0.2.9` baseline; v0.3.0 sync suite below)

| Layer | Command | Verified Result |
| :--- | :--- | :--- |
| **Backend Lint & Types** | `ruff check src tests` · `mypy src` | `All checks passed!` · `0` issues across `39` source files |
| **Backend Test Suite** | `pytest -v` | **`24 passed`** (`24.86s`) incl. desktop IPC token auth & sidecar bundle |
| **Frontend Unit & Lint** | `npm test` · `npm run lint` | **`22 passed`** (Vitest) · `0` ESLint errors/warnings |
| **Web & Native Builds** | `npm run build` · `npm run build:native` | **`49` web routes** + synced **`frontend/out/`** static export (`49` routes) |
| **Desktop & Android Releases** | `build-release.ps1` · `apksigner verify` | Windows NSIS (`291.21 MB`) · Portable ZIP (`294.53 MB`) · Signed APK (`5.47 MB`, v1+v2 verified) · AAB (`5.30 MB`) |
| **E2E & Visual Suite** | `npx playwright test` | **`15 passed`** (`22.1s`) + static `out/` export E2E (**`1 passed`**) & `32` screenshots |
| **Device Sync (v0.3.0)** | `npx vitest run` · `SYNC_E2E=1 npx playwright test e2e/sync.spec.ts` | **`175 passed`** (whole Vitest suite) · **`2 passed`** (real WebRTC between two Chrome contexts). *Not yet verified on real Windows/Android devices.* |

---

## Documentation Hub

| Document | Description |
| :--- | :--- |
| [docs/INSTALL.md](./docs/INSTALL.md) | **End-User & Developer Installation Guide** (`Windows`, `Android`, `iOS/iPadOS`, `macOS/Linux`, `SHA-256`, `LAN Worker`) |
| [docs/PREVIEW.md](./docs/PREVIEW.md) | **All-Pages Visual Preview Gallery** (`32` live screenshots across all routes & tools) |
| [docs/README.md](./docs/README.md) | Documentation hub index |
| [docs/SETUP.md](./docs/SETUP.md) | Environment setup, dual-mode host fallbacks & Docker instructions |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Deployment blueprints for **Vercel**, **Cloudflare Workers**, Fly.io & Cloud Run |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Hybrid Browser/Worker routing, capability auto-detection & ephemeral security model |
| [docs/API_REFERENCE.md](./docs/API_REFERENCE.md) | Complete FastAPI `/api/v1` endpoint catalog & schema specifications |
| [docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md) | Color tokens, typography (`Inter` + `JetBrains Mono`) & WCAG 2.2 AA rules |
| [docs/SEO_STRATEGY.md](./docs/SEO_STRATEGY.md) | URL structure, `generateMetadata`, `/compare/formaknot-vs-smallpdf` & JSON-LD schemas |
| [docs/VALIDATION_REPORT.md](./docs/VALIDATION_REPORT.md) | Responsive (`375px`–`1440px`) visual inspection audit & screenshot evidence |
| [docs/CHANGELOG.md](./docs/CHANGELOG.md) | Versioned release history (`v0.1.0` → `v0.3.0`) |
| [docs/WORKLOG.md](./docs/WORKLOG.md) | Chronological engineering decisions & verification logs |
