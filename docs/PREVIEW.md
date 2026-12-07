# FormaKnot by IWNOTS — All-Pages Visual Preview Gallery (`v0.3.0`)

Complete visual preview of **every page and representative tool workspace** in **FormaKnot by IWNOTS** *(Innovative Web and Network Oriented Technology Studio)*, freshly captured live from the built Next.js 16 + FastAPI stack (`./screenshots/`).

> Looking for the project overview? See [README.md](../README.md) · Documentation index: [docs/README.md](./README.md) · QA Audit: [VALIDATION_REPORT.md](./VALIDATION_REPORT.md)

---

## Table of Contents

1. [Homepage (`/`), Themes, Responsive Breakpoints & Smart Auto-Detect](#1-homepage--themes-responsive-breakpoints--smart-auto-detect)
2. [Interactive PDF Studio (`/studio`)](#2-interactive-pdf-studio-studio)
3. [Workflow Pipeline Builder (`/pipeline`)](#3-workflow-pipeline-builder-pipeline)
4. [Zero-Login Local History (`/history`), Privacy (`/privacy`) & Comparison (`/compare/formaknot-vs-smallpdf`)](#4-zero-login-local-history-history-privacy-privacy--comparison-compareformaknot-vs-smallpdf)
5. [Tool Workspaces (`/tools/[slug]`) Across All 7 Categories](#5-tool-workspaces-toolsslug-across-all-7-categories)

---

## 1. Homepage (`/`), Themes, Responsive Breakpoints & Smart Auto-Detect

### Desktop Light & Dark Modes (`1440px`)

| Homepage Light (`ID`, `1440×900`) | Homepage Dark (`EN`, `1440×900`) |
| :---: | :---: |
| ![Homepage Light Mode 1440px](./screenshots/home-light-1440.png) | ![Homepage Dark Mode 1440px](./screenshots/home-dark-1440.png) |

### Curated `Paling Populer (8)` & Functional Groups + Global `Ctrl+K` Command Palette

| `Paling Populer (8)` + 7 Grouped Dashboard Sections | Global `Ctrl+K` Command Palette (`40 Tools Indexed`) |
| :---: | :---: |
| ![Dashboard Popular and Category Sections](./screenshots/dashboard-grouped-sections.png) | ![Global Command Palette](./screenshots/command-palette.png) |

### Smart Auto-Detect Dropzone & Responsive Breakpoints (`1024px`, `768px`, `375px`)

| Smart Auto-Detect Dropzone (`contract.pdf`) | Laptop Dark (`1024px`) |
| :---: | :---: |
| ![Smart Auto-Detect Dropzone](./screenshots/home-smart-detect.png) | ![Laptop Dark 1024px](./screenshots/home-dark-1024.png) |

| Tablet Dark (`768px`) | Mobile Dark (`375px`) |
| :---: | :---: |
| ![Tablet Dark 768px](./screenshots/home-dark-768.png) | ![Mobile Dark 375px](./screenshots/home-dark-375.png) |

---

## 2. Interactive PDF Studio (`/studio`)

- Reorder/clone/reverse pages via drag-and-drop, rotate landscape pages cleanly to upright portraits (`getViewport`), place rotatable text/eSign/redaction overlays, resize corners with live property inspection, and export 100% locally in browser.

| Studio Workspace (`/studio`) | Rotated Landscape -> Upright Portrait | Live Move, Resize & `+30°` Rotate Overlay |
| :---: | :---: | :---: |
| ![Interactive PDF Studio Workspace](./screenshots/studio-workspace.png) | ![Studio Upright Rotated Landscape](./screenshots/studio-rotated-portrait.png) | ![Studio Live Interactive Edit](./screenshots/studio-interactive-edit.png) |

---

## 3. Workflow Pipeline Builder (`/pipeline`)

- Chains **23 modular operations** and **5 curated 1-click starter recipes** without repeated upload/download steps, displaying per-step telemetry and multi-slide PDF previews directly inside the result card.

| 23-Step Catalog & 5 Starter Recipes | Full Sequential Pipeline Execution & Report |
| :---: | :---: |
| ![Pipeline Builder 23-Step Catalog](./screenshots/pipeline-builder-catalog.png) | ![Executed Pipeline Output and Preview](./screenshots/pipeline-executed.png) |

---

## 4. Zero-Login Local History (`/history`), Privacy (`/privacy`) & Comparison (`/compare/formaknot-vs-smallpdf`)

| Local IndexedDB History (`/history`) | Privacy Shield Disclosure (`/privacy`) | FormaKnot vs Smallpdf (`/compare/formaknot-vs-smallpdf`) |
| :---: | :---: | :---: |
| ![Zero-Login Local History Page](./screenshots/history-page.png) | ![Privacy Shield Architecture Page](./screenshots/privacy-page.png) | ![FormaKnot vs Smallpdf Comparison Page](./screenshots/compare-smallpdf-page.png) |

---

## 5. Tool Workspaces (`/tools/[slug]`) Across All 7 Categories

### Compress & Optimize

- **`/tools/compress-pdf`**: Custom DPI/quality sliders, saved user presets (`Portal < 250KB`), and proportional tall A4 result review.

![Compress PDF Workspace and Custom Presets](./screenshots/workspace-compress-inspector.png)

---

### PDF Studio & Edit

| Merge PDF All-Slides Review (`/tools/merge-pdf`) | Reposition Content & Binding Mirror (`/tools/reposition-pdf`) |
| :---: | :---: |
| ![Merge PDF All Slides Preview](./screenshots/merge-pdf-all-slides.png) | ![Reposition PDF Drag Grid and Output](./screenshots/pdf-reposition-workspace.png) |

| Interactive Watermark Canvas (`/tools/watermark-pdf`) | Margin Crop & 2-Up Imposition (`/tools/pdf-layout`) |
| :---: | :---: |
| ![Interactive Watermark Placement Canvas](./screenshots/tool-watermark-canvas.png) | ![Crop Margin and 2-Up PDF Layout](./screenshots/tool-pdf-layout.png) |

---

### Convert to PDF & Data · Extract PDF & eBook

| CSV -> Structured PDF (`/tools/data-to-pdf`) | Markdown -> eBook EPUB (`/tools/ebook-converter`) |
| :---: | :---: |
| ![CSV to Structured PDF Conversion](./screenshots/tool-data-to-pdf.png) | ![Markdown to EPUB eBook Conversion](./screenshots/tool-ebook-converter.png) |

---

### Image, AI & Icons

| Batch Per-File Progress + `rembg-u2netp` (`/tools/remove-background`) | Inline `Magic Restore & Hapus Area` Touch-Up Studio |
| :---: | :---: |
| ![Batch Per-File Progress and AI Background Remover](./screenshots/batch-progress-bg-remover.png) | ![Magic Restore and Remove Touch-Up Studio](./screenshots/bg-magic-restore-erase.png) |

| Universal Format Upscaler (`2x–4x`, `2K/4K`, `48/96kHz`) | Tight Portrait Frame + `200%` Zoom & Pan | Favicon & PWA Generator (`/tools/favicon-generator`) |
| :---: | :---: | :---: |
| ![Universal Format Upscaler](./screenshots/universal-upscaler.png) | ![Portrait Aspect Ratio Zoom and Drag Pan](./screenshots/portrait-zoom-pan-inspector.png) | ![Favicon and PWA Bundle Generator](./screenshots/tool-favicon-pack.png) |

---

### Video, GIF & Audio · OCR, Security & Compare

| Audio Converter (`WAV -> MP3`, SSE Progress) | Dual-Engine OCR Extract (`rapidocr_onnx`) |
| :---: | :---: |
| ![Audio Converter with FFmpeg SSE Progress](./screenshots/tool-audio-converter.png) | ![OCR Text Extraction Preview](./screenshots/tool-ocr-extract.png) |

| Protect PDF (`AES-256` `pikepdf`) | Compare Two PDFs Visual Diff (`/tools/compare-pdf`) |
| :---: | :---: |
| ![AES-256 Protected PDF Preview](./screenshots/tool-protect-pdf.png) | ![Compare PDF Visual Pixel Diff](./screenshots/compare-pdf-diff.png) |
