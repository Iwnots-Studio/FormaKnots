# FormaKnot System Architecture

## 1. Architectural Goals

**FormaKnot** *(by IWNOTS — Innovative Web and Network Oriented Technology Studio)* addresses five core friction points identified in cloud-only PDF tools like Smallpdf:
1. **Zero Forced Cloud Uploads for Standard Tasks**: Sensitive PDF manipulations and image optimizations stay inside the user's browser whenever possible.
2. **Exact Target File-Size Compliance**: Binary-search quality/DPI optimization (`target_size.py`) and 2-pass FFmpeg bitrate calculations replace trial-and-error preset guessing.
3. **Zero Tool-Silo Friction**: Homepage Smart Auto-Detect Dropzone inspects dropped files and stages them directly into matching tools or chained pipelines.
4. **Full Manual Customization + Saved Presets**: Progressive disclosure keeps quick presets visible while unlocking granular technical controls and `localStorage` custom presets.
5. **Dual-Mode Portability**: Identical FastAPI service contracts run inside Docker (`LibreOffice + Ghostscript + Tesseract + FFmpeg`) or locally on Windows/macOS/Linux with automatic capability fallbacks.

---

## 2. Hybrid Execution Flow

```mermaid
flowchart TD
    B["Browser Dropzone & Tool Registry"] --> P{"Strict Browser-Only Toggle?"}
    P -->|"Yes"| CE["Client Engines (pdf-lib, pdfjs-dist, Canvas, JSZip, Tesseract.js)"]
    P -->|"No (Hybrid)"| ROUTE{"Tool Capability Check"}
    ROUTE -->|"Browser Native"| CE
    ROUTE -->|"Heavy / Multi-Format"| API["FastAPI v1 Worker"]
    API --> CAP["Capability Detector (capabilities.py)"]
    CAP -->|"Docker Primary"| BIN["LibreOffice / Ghostscript / Tesseract / FFmpeg"]
    CAP -->|"Local Host Fallback"| FB["Pandoc+Chrome / PyMuPDF / RapidOCR / FFmpeg"]
    BIN --> CLEAN["Context-Managed Workspace Cleanup"]
    FB --> CLEAN
    CE --> HIST["Before/After Inspector & IndexedDB History"]
    CLEAN --> HIST
```

---

## 3. Ephemeral Security & Privacy Design

- **Scoped Temp Workspaces**: `job_workspace()` (`backend/src/omniforge/services/storage.py`) creates an isolated `uuid4` temp directory per request and deletes it inside `finally:` immediately after reading the response bytes.
- **Background TTL Sweeper**: FastAPI lifespan runs an async background sweeper (`interval=300s`, `TTL=900s`) plus `DELETE /api/v1/privacy/purge` for instant user-initiated cleanup.
- **EXIF / XMP Inspection & Removal**: `privacy_service.py` parses PDF `Info`/XMP, Pillow EXIF/GPS tags, and FFprobe container tags before stripping them cleanly.
- **Zero-Login Persistence**: Processed history (`historyDb.ts` via IndexedDB) and custom presets/pipelines (`localStorage`) remain 100% client-side.

---

## 4. Multi-Platform Native Application Architecture (`Desktop`, `Tablet`, `Mobile`)

FormaKnot uses a **Dual-Target Frontend + Runtime Adapter** (`frontend/src/lib/platform/runtime.ts`) so a single Next.js 16 codebase powers the live web platform, native Desktop executables, and Android/iOS mobile & tablet apps without maintaining forked UI codebases.

```mermaid
flowchart LR
    UI["Shared Next.js 16 App Router UI + 40 Tools + PDF Studio + 23-Step Pipeline"]
    UI -->|"next build (.next)"| WEB["Web / SSR / PWA (Vercel / Cloudflare / Docker)"]
    UI -->|"FORMAKNOT_BUILD_TARGET=native (.next-native -> out/)"| STATIC["Static Bundle (frontend/out/)"]
    STATIC --> TAURI["apps/desktop/ (Tauri v2 Native Shell + OS Save Dialog + Launch Args)"]
    TAURI -->|"127.0.0.1 ephemeral --port 0 + X-FormaKnot-Token"| SIDECAR["Bundled PyInstaller FastAPI + FFmpeg Sidecar"]
    STATIC --> CAP["apps/mobile/ (Capacitor 7 Android APK/AAB & iOS/iPadOS Xcode)"]
    CAP -->|"Files & Share Bridge (FormaKnotAndroid + Filesystem/Share)"| ONDEV["On-Device WASM / PDF / Canvas + Optional LAN/Cloud Worker (/privacy)"]
```

### Key Native Components
1. **Isolated Dual-Target Next Build (`frontend/next.config.ts`)**:
   - Web mode (`npm run build`) compiles standard SSR/Standalone bundles into `frontend/.next/`.
   - Native mode (`npm run build:native` with `FORMAKNOT_BUILD_TARGET=native`) compiles static HTML/JS/CSS into isolated `frontend/.next-native/` and exports `frontend/out/` (`trailingSlash: true`, `images.unoptimized: true`), preventing native builds from overwriting server artifacts.
2. **Runtime Platform Adapter (`frontend/src/lib/platform/runtime.ts`)**:
   - Detects `"web"`, `"tauri"`, or `"capacitor"` at runtime.
   - Routes API requests through `resolveRuntimeApiBaseUrl()` and automatically injects `X-FormaKnot-Token` headers (`workerFetch`, `xhrUpload`, `?token=` for SSE `EventSource`).
   - Unifies file exports (`saveExportedBlob()`) across Web `<a download>`, Tauri native OS Save Dialog (`save_exported_file`), and Capacitor Android/iOS (`@capacitor/filesystem` cache write + `@capacitor/share` native sheet).
3. **Desktop Sidecar IPC Security (`apps/desktop/src-tauri/src/main.rs`, `backend/src/omniforge/sidecar_entry.py`)**:
   - Launches `formaknot-worker` hidden with `--port 0 --port-file --ipc-token <uuid>` so multiple instances never collide and external browser tabs cannot access the local loopback worker without `X-FormaKnot-Token`.
   - `build_sidecar.py` bundles `ffmpeg` and `ffprobe` inside frozen PyInstaller `_MEIPASS` and purges `%LOCALAPPDATA%\id.iwnots.formaknot\tmp` on exit.
4. **Mobile & Tablet Intents + Optional Worker Pairing (`apps/mobile/`, `WorkerConnectionCard.tsx`)**:
   - Android (`MainActivity.java` + `AndroidManifest.xml`) intercepts `ACTION_SEND`, `ACTION_SEND_MULTIPLE`, and `ACTION_VIEW` intents and streams incoming content URIs via `FormaKnotAndroid.takePendingSharedFiles()` into `StagedFilesContext`.
   - Users can keep execution 100% on-device or pair their tablet/phone to a LAN/Docker/Cloud worker on `/privacy`.
