# Project Setup Guide

FormaKnot (by IWNOTS) supports two seamless ways to run locally:
1. **Local Host Development (Dual-Mode Auto-Fallback)** — Ideal for active coding or when Docker Desktop is stopped.
2. **Docker Compose Full Stack** — Runs `backend` with full `LibreOffice`, `Ghostscript`, `Tesseract OCR`, and `FFmpeg` alongside `frontend`.

---

## 1. Prerequisites

| Requirement | Minimum Version | Notes |
| :--- | :--- | :--- |
| **Node.js & npm** | `Node >= 20`, `npm >= 10` | Tested on `Node v26.12.0` / `npm 11.6.2`. |
| **Python** | `Python >= 3.11` | Tested on `Python 3.12.10` (`py -3.12` on Windows). |
| **FFmpeg & FFprobe** | `6.0+` | Required for worker video/audio compression, SSE streaming jobs, GIFs, and audio extraction. |
| **Pandoc** *(optional)* | `3.0+` | Preinstalled in Docker image; accelerates `EPUB <-> DOCX/MD/HTML` formatting alongside pure-Python EPUB fallback. |
| **Docker & Compose** *(optional)* | `Docker 24+` | Needed only for containerized `LibreOffice` / `Ghostscript` / `Tesseract`. |

---

## 2. Option A — Local Development Setup

### Step 1: Configure Environment Files
Copy the root environment template if customizing ports or upload limits:
```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
```

Default values:
- `FORMAKNOT_MAX_UPLOAD_MB=500`
- `FORMAKNOT_TEMP_TTL_SECONDS=900`
- `FORMAKNOT_CORS_ORIGINS=["http://localhost:3000","http://127.0.0.1:3000"]`
- `NEXT_PUBLIC_API_URL=http://localhost:8000`
- `NEXT_PUBLIC_SITE_URL=http://localhost:3000`

### Step 2: Setup Python FastAPI Backend
```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

Verify backend code quality and tests:
```powershell
.\.venv\Scripts\ruff.exe check src tests
.\.venv\Scripts\mypy.exe src
.\.venv\Scripts\pytest.exe -v --cov=omniforge
```

Start the FastAPI backend server (`http://localhost:8000`):
```powershell
.\.venv\Scripts\uvicorn.exe omniforge.main:app --host 0.0.0.0 --port 8000 --reload
```

> **Local Fallback Engine Behavior**: When `LibreOffice`, `Ghostscript`, or `Tesseract` are not installed on Windows/macOS, `capabilities.py` automatically routes Office-to-PDF through `mammoth`/`openpyxl`/`python-pptx`/`Pandoc` + headless `Chrome`/`Edge` (or `ReportLab`), PDF compression through `PyMuPDF` (`rewrite_images` + raster fallback), and OCR through `RapidOCR ONNX`.

### Step 3: Setup Next.js Frontend
Open a second terminal:
```powershell
cd frontend
npm install
```

Ensure static worker assets (`pdf.worker.min.mjs` and browser-side UMD `@ffmpeg/ffmpeg` wrapper files) are present in `frontend/public/` (already staged during setup; re-copy after upgrading packages):
```powershell
Copy-Item node_modules\pdfjs-dist\build\pdf.worker.min.mjs public\pdf.worker.min.mjs -Force
Copy-Item node_modules\@ffmpeg\ffmpeg\dist\umd\ffmpeg.js, node_modules\@ffmpeg\ffmpeg\dist\umd\814.ffmpeg.js public\vendor\ffmpeg\ -Force
```

Run frontend checks and start dev server (`http://localhost:3000`):
```powershell
npm test
npm run lint
npm run build
npm run dev
```

---

## 3. Option B — Docker Compose Full Stack

Make sure **Docker Desktop** (or Docker Engine daemon) is running, then from the repository root:

```bash
docker compose up --build
```

Services launched:
- **Frontend**: `http://localhost:3000`
- **Backend API & Swagger Docs**: `http://localhost:8000/docs`
- **Capability Diagnostics**: `http://localhost:8000/api/v1/capabilities`

The backend container mounts an isolated `/tmp/formaknot` `tmpfs` (RAM-backed) volume and bundles `ffmpeg`, `libreoffice`, `ghostscript`, `tesseract-ocr` (`eng` + `ind`), and `poppler-utils`.

---

## 4. Option C — Native Desktop (.exe) & Mobile/Tablet (.apk / iOS)

### Desktop Executable (`apps/desktop/` — Tauri v2 + FastAPI Sidecar)
1. Build the standalone FastAPI + FFmpeg sidecar binary:
```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -e ".[dev,desktop]"
.\.venv\Scripts\python.exe scripts/build_sidecar.py
```
2. Build the Tauri v2 Desktop app & NSIS Windows installer + Portable ZIP (`releases/v0.2.9/`):
```powershell
cd apps\desktop
npm install
.\scripts\build-windows.ps1
# Or stage both NSIS Setup + Portable ZIP into releases/v0.2.9/:
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-release.ps1 -Version "0.2.9"
```

### Android Phone/Tablet APK & iOS/iPadOS (`apps/mobile/` — Capacitor 7)
```powershell
cd apps\mobile
npm install
# Debug APK:
.\scripts\build-android.ps1
# Signed Release APK + Play Store AAB (staged to releases/v0.2.9/):
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-release.ps1 -Version "0.2.9"
```
Output APK: `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` (debug) or `releases/v0.2.9/FormaKnot-v0.2.9-android-release.apk` (`5.43 MB` signed release) & `.aab` (`5.26 MB`).
For end-user installation instructions, SHA-256 checksum checks, and **iOS / iPadOS (`.ipa`)** Xcode build steps, see [`docs/INSTALL.md`](./INSTALL.md).

---

## 5. Troubleshooting

| Symptom | Cause & Resolution |
| :--- | :--- |
| `failed to connect to dockerDesktopLinuxEngine` | Start Docker Desktop before running `docker compose up`, or use Option A local mode. |
| Worker tools fail with network error in browser | Confirm FastAPI is listening on port `8000` and `NEXT_PUBLIC_API_URL` matches. Note that **Browser-Only Mode** tools (`Merge PDF`, `Split PDF`, `Compress Image`, `CSV/JSON`, `Client OCR`) work even if the backend is offline. |
| PDF thumbnails fail to render offline | Verify `frontend/public/pdf.worker.min.mjs` exists and matches `pdfjs-dist` version. |
