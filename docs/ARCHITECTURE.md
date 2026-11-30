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
