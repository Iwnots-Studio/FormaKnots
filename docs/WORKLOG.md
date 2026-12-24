# FormaKnot (by IWNOTS) Engineering Worklog

This file maintains a transparent, chronological record of all research, planning, architecture decisions, skills invoked, files generated, bugs caught, and verification outputs for **FormaKnot** by **IWNOTS** *(Innovative Web and Network Oriented Technology Studio)*.

---

## Phase 0 — Discovery, Competitor Research & Design Alignment
- **Competitor Benchmark (`https://smallpdf.com/`)**:
  - Audited Smallpdf core features (Compress Basic/Strong, two-way Office/Image <-> PDF conversion, Merge/Split/Rotate/Edit, Protect/Unlock/Redact, eSign, OCR, AI summary), UX strengths (zero-friction above-the-fold tool launcher, clean card grid), and weaknesses (daily free limits/paywalls, mandatory cloud upload, lack of exact target-size compression, tool-silo workflow, limited modern image & media support).
- **Environment Audit**:
  - Verified host tools: `Node v26.12.0`, `npm 11.6.2`, `Python 3.10.0` + `Python 3.12.10` (`py -3.12`), `FFmpeg`, `Pandoc`, `Google Chrome`, `Git`, `Docker v29.1.3` (daemon offline).
  - Noted missing host binaries: `LibreOffice (soffice)`, `Ghostscript`, `Tesseract CLI`, `uv`, `ruff`, `mypy`, `pytest`.
- **Plan Alignment (`/grill-me` + `/plan`)**:
  - Locked Universal Suite scope, Hybrid Client/Server processing, 6 signature improvisations + full Custom Mode & Saved Presets, Next.js + FastAPI stack, Modern Swiss Utility Light/Dark theme, Bilingual `ID / EN` UI, Interactive PDF Studio, Dual-Mode Docker + Local Fallback architecture, and Vercel/Cloudflare Workers deployment blueprint.

---

## Phase 1 — Design System & SEO Strategy Foundation
- **Skills Applied**: `ui-ux-pro-max`, `ui-ux-designer`, `seo-plan`
- **Actions**:
  - Executed `ui-ux-pro-max/scripts/search.py` via `py -3.12` (`--design-system`, `--domain ux`, `--stack nextjs`), selecting Minimal Single-Column + Flat Swiss Design (`#2563EB` primary, `#EA580C` CTA, `#F8FAFC` light canvas, `Inter` typography).
  - Created `.gitignore`, `.env.example`, `docs/DESIGN_SYSTEM.md`, `docs/SEO_STRATEGY.md`, and initialized `docs/WORKLOG.md`.

---

## Phase 2 & 3 — Python FastAPI Backend Scaffolding & Engines
- **Skills Applied**: `python-development-python-scaffold`, `python-pro`, `python-patterns`
- **Actions**:
  - Created `backend/pyproject.toml`, `backend/Dockerfile`, `backend/.env.example`, `backend/README.md`, and root `docker-compose.yml`.
  - Provisioned `backend/.venv` on Python 3.12.10 and installed FastAPI, PyMuPDF, pikepdf, pdf2docx, pdfplumber, ReportLab, Pillow, pillow-heif, python-docx, openpyxl, python-pptx, mammoth, markdown, beautifulsoup4, pytesseract, rapidocr-onnxruntime, pytest, pytest-cov, ruff, mypy, and httpx.
  - Built `src/omniforge/` modules: `config.py`, `exceptions.py`, `capabilities.py`, `schemas.py`, `utils/target_size.py`, `utils/subprocess_runner.py`, `services/{storage,pdf_service,office_service,image_service,media_service,ocr_service,privacy_service,pipeline_service}.py`, and `api/v1/endpoints/*`.
- **Issues Caught & Fixed During Backend Verification**:
  1. `hatchling` rejected relative `../README.md` in `pyproject.toml`; switched to `backend/README.md`.
  2. `ruff` flagged `B008` on `File(...)` / `Form(...)` defaults; refactored all endpoints to modern `Annotated[..., File(...)]` / `Annotated[..., Form(...)]`.
  3. `PyMuPDF` `doc.rewrite_images` threw `ValueError` when `dpi_target == dpi_threshold`; fixed to `dpi_threshold = target_dpi + 1`.
  4. Windows `mimetypes.guess_type` returned `application/octet-stream` for `.webp`; added deterministic `guess_mime()` lookup in `storage.py`.
  5. `FFmpeg` failed when converting `clip.mp4 -> mp4` in the same folder (`Output same as Input`); isolated endpoint outputs inside `ws / "out"` subdirectory.
  6. Wrapped corrupt image reads in `images_to_pdf` with `ValidationError` and added catch-all `Exception` JSON handler inside `main.py` so CORS headers always attach cleanly.
- **Verification**:
  - `ruff check src tests`: `All checks passed!`
  - `mypy src` (`strict = true`): `Success: no issues found in 30 source files`
  - `pytest -v --cov=omniforge`: `13 passed in 13.16s` (`77%` total coverage across services & endpoints; re-verified `13 passed in 12.06s` after final `main.py`/`image_service.py` edits).

---

## Phase 4 & 5 — Next.js App Router Frontend, Client Engines & SEO
- **Skills Applied**: `nextjs-developer`, `ui-ux-pro-max`, `ui-ux-designer`, `seo`, `seo-content`
- **Actions**:
  - Scaffolded `frontend/` (`package.json`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `vercel.json`, `wrangler.jsonc`, `open-next.config.ts`, `Dockerfile`) and copied `pdf.worker.min.mjs` into `public/` for offline PDF rendering.
  - Built zero-upload browser engines (`pdfClient.ts`, `imageClient.ts`, `dataClient.ts`, `ocrClient.ts`), local IndexedDB history (`historyDb.ts`), and `localStorage` custom presets (`customPresets.ts`).
  - Built 29-tool `TOOLS_REGISTRY`, `autoDetect.ts`, `StagedFilesContext.tsx`, bilingual `ID / EN` dictionary, Light/Dark theme switcher, `HeroSmartDropzone`, `ToolCategoryGrid`, `ToolWorkspace` (with Progressive Disclosure Custom Controls & Batch ZIP download), `BeforeAfterInspector` (split-slider visual compare), `PdfStudioWorkspace` (thumbnail grid, text/eSign stamps, redaction), and `PipelineBuilder`.
  - Implemented Technical & Content SEO: `robots.ts`, `sitemap.ts`, `generateMetadata`, `JsonLd` (`SoftwareApplication`, `BreadcrumbList`, `FAQPage`), `ToolSeoContent` guides, `/compare/omniforge-vs-smallpdf`, `/privacy`, and `noindex` `/history`.
- **Issues Caught & Fixed During Frontend Verification**:
  1. Upgraded `wrangler` peer range to `^4.148.0` for `@opennextjs/cloudflare`.
  2. Replaced deprecated `FlatCompat` with native Next.js 16 flat ESLint exports (`eslint-config-next/core-web-vitals`, `eslint-config-next/typescript`) and refactored synchronous `setState`-in-`useEffect` calls cleanly using lazy `useState` / `queueMicrotask` / async `.then()`.
  3. Made `getApiBaseUrl()` resolve `window.location.hostname:8000` dynamically in browser when `NEXT_PUBLIC_API_URL` is unset so `127.0.0.1` and `localhost` never clash on Windows.
- **Verification**:
  - `npm test` (Vitest): `6 passed`
  - `npm run lint`: `0 errors, 0 warnings`
  - `npm run build`: `38` static/SSG routes compiled with zero TypeScript errors.

---

## Phase 6 & 7 — Documentation, E2E & Visual Validation
- **Skills Applied**: `ui-visual-validator`
- **Actions**:
  - Validated `docker compose config -q` (`compose_ok=True`).
  - Executed Playwright Chromium E2E tests (`frontend/e2e/omniforge.spec.ts`) against live FastAPI + Next.js servers (`3 passed in 3.3s`).
  - Inspected captured screenshots (`home-light-1440.png`, `home-dark-1440.png`, `home-dark-1024.png`, `home-dark-768.png`, `home-dark-375.png`, `home-smart-detect.png`, `workspace-compress-inspector.png`, `studio-workspace.png`, `pipeline-executed.png`).
  - Fixed `1024px` navbar wrapping, container transition mid-gray flash on theme switch, and preset button wrapping, then rebuilt and re-verified (`6/6` Vitest, `0` lint issues, `38` build routes, `3/3` Playwright E2E passing).
  - Authored comprehensive documentation across `README.md` and `docs/{README,SETUP,DEPLOYMENT,ARCHITECTURE,DESIGN_SYSTEM,API_REFERENCE,SEO_STRATEGY,VALIDATION_REPORT,WORKLOG,CHANGELOG}.md`.

---

## Phase 8 — PDF Studio Rotation Fix, New Formats & Power Upgrades (`v0.2.0`)
- **PDF Studio Rotation Bugfix (`PdfStudioWorkspace.tsx`, `pdfClient.ts`, `pdf_service.py`)**:
  - Replaced CSS `transform: rotate(...)` clipping on thumbnails/active preview with true rotated `pdfjs-dist` viewport rendering (`getViewport({ scale, rotation })`), explicit `Rotate 90°` toolbar control, upright `pdf-lib` export placement via `embedPage` + `drawPage`, and `PyMuPDF` stream normalization (`wrap_contents()`).
- **New Formats & Generators (Priority 1)**:
  - `archive-optimizer`: Safe ZIP/TAR extraction (path-traversal guarded), nested image/PDF recompression, and multi-file packing (`archive_service.py`, `api/v1/endpoints/archive.py`).
  - `favicon-generator`: Multi-size `favicon.ico` + Apple Touch & PWA PNG bundle (`16/32/180/192/512`) + `site.webmanifest` + HTML snippet (`favicon_service.py`, `api/v1/endpoints/favicon.py`).
  - `ebook-converter`: Two-way `EPUB` <-> `PDF`/`MD`/`HTML`/`DOCX`/`TXT` via Pandoc + pure-Python EPUB reader/writer fallback (`office_service.py`, `backend/Dockerfile`).
- **PDF Power Tools**:
  - Added `page-numbers-pdf`, `pdf-layout` (margin trim + 1/2/4-up), `compare-pdf` (line text diff + red pixel diff PNGs), and `pdf-form-filler` (interactive AcroForm inspection + fill/flatten) in `pdf_service.py` & `api/v1/endpoints/pdf.py`.
- **UX, Streaming & Offline Upgrades**:
  - Added SSE real-time FFmpeg progress/ETA + Cancel controls (`job_manager.py`, `api/v1/endpoints/jobs.py`, `ToolSpecialResults.tsx`).
  - Added shareable `?config=` base64url URL presets (`shareConfig.ts`) across `ToolWorkspace.tsx` and `PipelineBuilder.tsx`.
  - Added global `Ctrl+K` / `Cmd+K` `CommandPalette.tsx` + Navbar trigger indexing all `36` tools.
  - Added PWA offline assets (`manifest.webmanifest`, `sw.js`, `PwaRegistrar.tsx`, generated `icon-192.png`, `icon-512.png`, `favicon.ico`).
  - Staged on-demand UMD `@ffmpeg/ffmpeg` (`public/vendor/ffmpeg/`) + `mediaClient.ts` for browser-local audio/video processing without Turbopack bundler errors or COOP/COEP headers.
- **Verification**:
  - Backend: `ruff check src tests` (`All checks passed!`), `mypy src` (`Success: no issues found in 36 source files`), `pytest -v` (`18 passed in 10.10s`, `78%` coverage measured on `--cov=omniforge`).
  - Frontend: `vitest run` (`8 passed`), `eslint` (`0 errors, 0 warnings`), `next build` (`45/45` static/SSG routes built on Next.js 16.4.6 Turbopack), and Playwright E2E (`5 passed in 4.9s` verifying rotated landscape preview uprightness, `Ctrl+K` palette, `?config=` hydration, Favicon generator, and Compare PDF diff highlights).

---

## Phase 9 — Cross-Format Upscaler Across All Formats (`v0.2.1`)
- **Backend Super-Resolution & Media/Audio Upsampling**:
  - Created shared `backend/src/omniforge/services/upscaler.py` (OpenCV `cv2.INTER_LANCZOS4`, `fastNlMeansDenoisingColored`, `createCLAHE` contrast boost, Gaussian unsharp sharpening, `NEAREST` pixel-art mode, and Pillow alpha preservation).
  - Updated `schemas.py` (`ImageProcessOptions`, `MediaProcessOptions`, `DocumentConvertOptions`, `PdfUpscaleOptions`, `PipelineStep`), `image_service.py`, `pdf_service.py` + `endpoints/pdf.py` (`POST /api/v1/pdf/upscale` and upscaled `pdf-to-images`), `media_service.py` + `job_manager.py` (refactored `build_video_filter_args`, `build_gif_filter`, `build_audio_codec_and_filter_args` supporting `1440p`/`2160p`, `upscale_factor`, `upscale_sharpen`, `audio_sample_rate` up to `96kHz`, and `audio_enhance`), `archive_service.py` + `endpoints/archive.py`, `favicon_service.py` + `endpoints/favicon.py`, `office_service.py`, and `pipeline_service.py` (`upscale_pdf`).
- **Frontend Universal Upscaler + Per-Tool Upscaler Controls**:
  - Updated `imageClient.ts` (high-quality Canvas upscale + 3x3 unsharp kernel) and `mediaClient.ts` (WASM FFmpeg video/GIF/audio upscaling).
  - Added `universal-upscaler` and `upscale-pdf` to `TOOLS_REGISTRY` (`38` tools total), `ToolIcon.tsx` (`Maximize2`, `ZoomIn`), `autoDetect.ts`, `seoContent.ts`, `PipelineBuilder.tsx`, and added Upscaler options directly inside Image, Video/GIF, Audio, PDF, Document, Favicon, and Archive tools in `ToolWorkspace.tsx`.
- **Verification**:
  - Backend: `ruff check src tests` (`All checks passed!`), `mypy src` (`Success: no issues found in 37 source files`), `pytest -v` (`19 passed in 17.95s`).
  - Frontend: `vitest run` (`9 passed`), `eslint` (`0 errors, 0 warnings`), `next build` (`47/47` static/SSG routes built on Next.js 16.4.6 Turbopack), and Playwright E2E (`5 passed in 7.3s` including live `/tools/universal-upscaler` `opencv-upscaler` and `/tools/upscale-pdf` `pymupdf-opencv-upscaler` checks).

---

## Phase 10 — Flexible Interactive Editing Across Studio, Watermark, Image & Pipeline (`v0.2.2`)
- **Interactive PDF Studio Overlays (`StudioCanvasOverlays.tsx`, `PdfStudioWorkspace.tsx`, `SignaturePadModal.tsx`)**:
  - Created `StudioCanvasOverlays.tsx` supporting pointer drag-to-move, arrow-key nudging, bottom-right handle resize (scaling text `fontSize` proportionally `8–96px` and `width` without visual text truncation), top circular drag-to-rotate knob (`-180°` to `180°` around element center), and double-click inline `<input>` text editing.
  - Added `"Select / Edit"` cursor mode (auto-selecting and switching to Select after placing Text, eSign Stamp, or Redaction so repeated clicks select instead of duplicating), Selected Element contextual bar (live text, size, hex color, `-15°`/`+15°`/`+90°`/`0°` + rotation slider, `W%`, `Duplicate`, `Swap Stamp`, `Delete`), and keyboard shortcuts (`Delete`/`Backspace`, `Escape`, Arrow nudge).
  - Upgraded `SignaturePadModal.tsx` with `2px/3px/5px/8px` pen brush width, `<input type="color">` custom ink color picker, and 25-step stroke Undo (`undoStackRef`).
- **Synchronized Browser & Backend Coordinate/Rotation Math (`pdfClient.ts`, `pdf_service.py`, `schemas.py`)**:
  - Updated `exportStudioPdfInBrowser` (`pdfClient.ts`) with `rotateDeg` and `centerRotatedOrigin` (`degrees(-rotateDeg)`) matching CSS clockwise screen rotation around element center.
  - Updated `watermarkPdfInBrowser` and backend `PdfWatermarkOptions` + `watermark_pdf` (`custom` position `(custom_x, custom_y)` and `fitz.Matrix(-options.angle)` morph pivot) plus `stamp_pdf` (`fitz.Matrix(-rotate_deg)` for text and Pillow `Image.rotate(-rotate_deg, expand=True)` preserving center).
- **Watermark, Image & Pipeline Flexibility (`WatermarkPlacementPreview.tsx`, `ToolWorkspace.tsx`, `PipelineBuilder.tsx`)**:
  - Built `WatermarkPlacementPreview.tsx` providing an interactive draggable/clickable A4 canvas that switches `Position` to `"custom"` with live `(X%, Y%)` placement, visible alongside full `-180..180°` angle slider, size, color, opacity, and pages controls.
  - Exposed arbitrary `rotateDeg` (`0–359°`) and `keepAspectRatio` toggle in Image custom controls, plus inline editable parameters on `watermark_pdf`, `upscale_pdf`, and `convert_image` cards inside `/pipeline`.
- **Verification**:
  - Backend: `ruff check src tests` (`All checks passed!`), `mypy src` (`Success: no issues found in 37 source files`), `pytest -v` (`19 passed, 2 warnings in 13.71s`, including custom-position rotated watermark & rotated Studio text/stamp backend assertions).
  - Frontend: `vitest run` (`9 passed`), `eslint` (`0 errors, 0 warnings`), `next build` (`47/47` static/SSG routes built cleanly on Next.js 16.4.6 Turbopack), and Playwright E2E (`6 passed in 6.6s` verifying Studio move, resize, rotate `+30°`, duplicate, live inline text edit, unclipped screenshot `studio-interactive-edit.png`, PDF export, and draggable Watermark `"custom"` placement + execution).

---

## Phase 11 — Operation & Per-File Batch Progress Bars + AI Background Remover (`v0.2.3`)
- **Real-Time Operation & Per-File Batch Progress System (`client.ts`, `OperationProgressBar.tsx`, `ToolWorkspace.tsx`, `PdfStudioWorkspace.tsx`, `PipelineBuilder.tsx`)**:
  - Upgraded `postWorkerForm` (`client.ts`) with `XMLHttpRequest` byte-upload progress (`5%–55%`), processing phase progress (`60%–93%`), and `100%` completion callback, backed by a shared `buildProcessedResult` header parser.
  - Created `OperationProgressBar.tsx` exporting `InlineFileProgress` (adjacent horizontal bar + icon + numeric `%` inside each queued batch row) and `OperationProgressBanner` (global batch counter `X/Y files` + progress bar).
  - Wired per-file & overall progress tracking across `ToolWorkspace.tsx` (worker XHR, SSE media streams, WASM FFmpeg, Browser Canvas/PDF/OCR), `PdfStudioWorkspace.tsx` (per-page PDF rendering & Studio export), and `PipelineBuilder.tsx` (sequential upload & multi-step execution progress).
- **AI Neural & Local Background Remover (`bg_remover.py`, `imageClient.ts`, `BeforeAfterInspector.tsx`, `ToolWorkspace.tsx`)**:
  - Added `rembg>=2.0.50` (`u2netp` ONNX pre-warmed + `u2net`, `isnet-anime`, `isnet-general-use`, `silueta`) paired with offline `opencv-grabcut-fast` / fallback in `bg_remover.py` and exposed `POST /api/v1/image/remove-bg`, `capabilities.rembg`, and Pipeline step `remove_background`.
  - Supported `transparent`, `solid` hex backdrop fill (passport/studio quick colors + color picker), and `blur` bokeh portrait replacement with `alpha_matting` and `feather_px` controls.
  - Added `removeBackgroundInBrowser` in `imageClient.ts` for Browser-Only edge chroma matte removal and added a CSS transparency checkerboard canvas to `BeforeAfterInspector.tsx`.
  - Registered `remove-background` (`39` tools total, `48` static/SSG routes) in `registry.ts`, `autoDetect.ts`, `seoContent.ts`, and `ToolIcon.tsx` (`Eraser`).
- **Verification**:
  - Backend: `ruff check src tests` (`All checks passed!`), `mypy src` (`Success: no issues found in 38 source files`), `pytest -v` (`20 passed, 2 warnings in 21.00s`, including `test_background_remover_transparent_solid_and_blur`).
  - Frontend: `vitest run` (`9 passed`), `eslint` (`0 errors, 0 warnings`), `next build` (`48` static/SSG routes built on Next.js 16.4.6 Turbopack), and Playwright E2E (`7 passed in 10.4s` verifying batch per-file `progressbar` completion + `rembg-u2netp` execution + visual confirmation of `batch-progress-bg-remover.png`).

---

## Phase 12 — Aspect-Fitted Result Previews + Interactive Zoom & Pan Across All Features (`v0.2.4`)
- **Shared Aspect-Fitted & Zoomable Preview Stage (`ZoomablePreviewFrame.tsx`, `previewMedia.ts`)**:
  - Extracted shared `resolveBlobPreview` (`previewMedia.ts`) supporting images, PDF page-1 rendering (`pdfjs-dist`), `<video>`, and `<audio>` outputs.
  - Built `ZoomablePreviewStage` + `computeFittedBox` (`ZoomablePreviewFrame.tsx`) computing natural dimensions (`naturalWidth × naturalHeight`), orientation (`Portrait` / `Landscape` / `Square`), and snug aspect-fitted bounding boxes (`maxBoxW`/`maxBoxH` + `minSide = 140`) with CSS `aspectRatio` so tall portraits or tiny square images eliminate wasted horizontal/vertical space.
  - Added interactive magnification (`100%`–`500%` zoom buttons, wheel zoom, double-click `100% <-> 200%`), Compact/Expand toggle, Reset, and clamped drag-to-pan (`cursor-grab` / `cursor-grabbing` when `zoom > 1`), plus image-width-matched Before/After split sliders.
- **Cross-Feature Preview Upgrades (`BeforeAfterInspector.tsx`, `ToolSpecialResults.tsx`, `PdfStudioWorkspace.tsx`, `StudioCanvasOverlays.tsx`, `PipelineBuilder.tsx`)**:
  - Upgraded `BeforeAfterInspector.tsx` to use `ZoomablePreviewStage` (with checkerboard background and native `<video controls>` / `<audio controls>` media players) across all converter/compressor/upscaler/background-remover outputs.
  - Upgraded `PdfCompareResultPanel` (`ToolSpecialResults.tsx`) visual diff cards with per-page aspect-fitted zoom/pan.
  - Upgraded `PdfStudioWorkspace.tsx` + `StudioCanvasOverlays.tsx` with Studio Canvas Zoom (`75%`–`250%`), scrollable pannable viewport (`previewScale` font scaling), and `ZoomablePreviewStage` inside the exported Studio PDF ready panel.
  - Added `ZoomablePreviewStage` + media player output preview directly inside `PipelineBuilder.tsx`, syncing preview resolution cleanly before clearing `running` state.
- **Verification**:
  - Backend: `ruff check src tests` (`All checks passed!`), `mypy src` (`Success: no issues found in 38 source files`), `pytest -v` (`20 passed, 2 warnings in 17.30s`).
  - Frontend: `vitest run` (`11 passed` including portrait/small box tests), `eslint` (`0 errors, 0 warnings`), `next build` (`48` static/SSG routes compiled cleanly), and Playwright E2E (`8 passed in 11.9s` verifying portrait tight ratio fit, `120×240 → 240×480 px Portrait`, `200%` zoom + drag-pan transform, Studio canvas zoom, PDF page-1 inspector `workspace-compress-inspector.png`, and Pipeline preview `pipeline-executed.png`).

---

## Phase 13 — Expanded 22-Operation Pipeline & Reorganized 7-Section Dashboard (v0.2.5)

- **User Feedback Addressed**: Expand the modular workflow capabilities in `/pipeline` and reorganize the dashboard tool listing with clearer thematic grouping and priority ordering.
- **Backend Pipeline Expansion (`schemas.py`, `pipeline_service.py`, `pdf_service.py`, `test_pipeline_api.py`)**:
  - Expanded `PipelineStep.operation` in `backend/src/omniforge/schemas.py` and step execution in `backend/src/omniforge/services/pipeline_service.py` from `11` to **22** composable operations: `merge_pdf`, `split_pdf`, `organize_pdf`, `compress_pdf`, `upscale_pdf`, `watermark_pdf`, `page_numbers_pdf`, `pdf_layout`, `protect_pdf`, `unlock_pdf`, `images_to_pdf`, `to_pdf`, `convert_document`, `pdf_to_images`, `ocr_extract`, `remove_background`, `convert_image`, `generate_favicon`, `process_media`, `strip_metadata`, `optimize_archive`, and `pack_archive`.
  - Fixed `crop_and_nup_pdf` in `backend/src/omniforge/services/pdf_service.py` to avoid `ValueError: CropBox not in MediaBox` when imposing/cropping rotated PDFs (for example after `organize_pdf`), by skipping zero-crop `set_cropbox` and transforming visible rects via `page.derotation_matrix` clamped inside `page.mediabox`.
  - Added `test_extended_pipeline_operations` in `backend/tests/test_pipeline_api.py` covering AI BG remove -> 2x upscale -> favicon bundle, PDF rotate -> page numbers -> 2-up layout -> protect -> unlock -> split -> ZIP pack, FFmpeg video-to-48kHz audio enhancement, and OCR searchable PDF -> DOCX conversion.
- **Pipeline Builder UI & Recipes (`pipelineCatalog.ts`, `PipelineStepParams.tsx`, `PipelineBuilder.tsx`)**:
  - Created `PIPELINE_STEP_CATALOG` (`22` operations) and `PIPELINE_RECIPES` (`5` 1-click starter recipes) with category filter tabs (`All (22)`, `PDF Tools (10)`, `Convert & OCR (5)`, `Image & AI (3)`, `Media & Archive (4)`), inline step parameter editors (`PipelineStepParamsEditor`), and `Clear` / `Clear All Steps` controls.
- **Dashboard Grouping & Ordering (`registry.ts`, `ToolCategoryGrid.tsx`)**:
  - Added `"video-audio"` to `ToolCategory`, introduced `CATEGORY_ORDER` and category `subtitle` descriptions in `frontend/src/lib/tools/registry.ts`, and organized all **39** tools into **7** workflow-priority groups: `compress` (6), `organize-edit` (8), `to-pdf` (6), `from-pdf` (6), `media-image` (4), `video-audio` (4), and `security-ocr` (5).
  - Updated `ToolCategoryGrid.tsx` to extract shared `ToolCard`, show per-category counts `(N)` on filter pills, and render titled grouped sections (`data-category-section`) with count badges and subtitles when `All Categories` is active.
- **Verification**:
  - Backend: `ruff check src tests` (`All checks passed!`), `mypy src` (`Success: no issues found in 38 source files`), `pytest -v` (`21 passed, 2 warnings in 26.46s`).
  - Frontend: `npm test` (Vitest `13 passed`), `npm run lint` (`0 errors, 0 warnings`), `npm run build` (`48` static/SSG routes built on Next.js 16.4.6 Turbopack), and Playwright E2E (`npx playwright test --reporter=list`: `9 passed (12.7s)`, including `dashboard-grouped-sections.png`).

---

## Phase 14 — Interactive Remove BG Magic Restore & Magic Remove Studio (v0.2.6)

- **User Feedback Addressed**: Add Magic Restore and Selective Remove options so users can point/brush directly on Background Remover result images to recover erased subject details or clean up leftover background artifacts.
- **Client Pixel Engine & Unit Tests (`bgMaskRefine.ts`, `imageClient.ts`, `omniforge.test.ts`)**:
  - Built pure client mask refinement algorithms in `frontend/src/lib/tools/bgMaskRefine.ts`: edge-aware bounded BFS `applyMagicRegionMask` (`magic-restore` and `magic-remove`) respecting seed color similarity + local neighbor contrast thresholds with optional boundary softness, smooth interpolated `paintBrushMaskStroke` (`brush-restore` / `brush-remove`), and `compositeAlphaMaskRgba` (`transparent` / `solid` / `blur`).
  - Exported `IMAGE_MIME_MAP` and `canvasToBlob` from `frontend/src/lib/client-engines/imageClient.ts` for zero-duplication canvas blob re-encoding, and added unit test assertions covering edge-wall preservation in `frontend/src/__tests__/omniforge.test.ts`.
- **Interactive Touch-Up Component & Workspace Wiring (`BgMaskEditor.tsx`, `BeforeAfterInspector.tsx`, `ToolWorkspace.tsx`)**:
  - Built `BgMaskEditor.tsx` with 5 interactive modes (`Magic Restore`, `Magic Remove`, `Kuas Pulihkan` / `Restore Brush`, `Kuas Hapus` / `Erase Brush`, `Geser` / `Pan`), live brush preview ring, `Brush Radius` (`4–80px`), `Magic Tolerance` (`8–85`), `Edge Softness` (`0–4px`), toggleable `Intip Asli (Ghost Orig 0%/35%/65%)` underlay canvas, Undo/Redo stack (`20` steps) + Reset, `100%–500%` Zoom/Pan stage, lazy transparent cutout resolution for `solid`/`blur`/`jpg` initial results, and 1-click `AI GrabCut Snap` button in Hybrid mode.
  - Integrated `Magic Restore / Hapus` toggle into `BeforeAfterInspector.tsx` and synced edited blobs + metrics + `maskAlphaSnapshot` back into `ToolWorkspace.tsx` (`results` state) so both individual downloads and batch `.zip` bundles include refined images.
- **Backend Refinement Endpoint (`schemas.py`, `bg_remover.py`, `image.py`, `test_image_service.py`)**:
  - Added `ImageBgRefineOptions`, `refine_background` (`apply_mask` & `grabcut_snap` modes reusing `_encode_bg_output` and `_apply_feather_and_bg`), and `POST /api/v1/image/refine-bg`, verified by `test_background_refine_restore_erase_and_grabcut_snap`.
- **Verification**:
  - Backend: `ruff check src tests` (`All checks passed!`), `mypy src` (`Success: no issues found in 38 source files`), `pytest -v` (`22 passed, 2 warnings in 28.56s`).
  - Frontend: `npm test` (Vitest `14 passed`), `npm run lint` (`0 errors, 0 warnings`), `npm run build` (`48` static/SSG routes built cleanly), and Playwright E2E (`npx playwright test --reporter=list`: `10 passed (11.3s)`, visually verified in `bg-magic-restore-erase.png`).

---

## Phase 15 — Full Multi-Slide PDF Viewer, Context-Aware Compare Slider & Tall Preview Proportions (v0.2.7)

- **User Feedback Addressed**: Show all PDF pages/slides in result review tabs rather than only page 1, remove the `"Asli -> Hasil"` split comparison slider on PDF merges or workflows without visible visual difference, and enlarge preview containers proportionally in height as well as width so outputs never look squashed (`gepeng`).
- **Multi-Slide PDF Viewer & Context-Aware Slider Logic (`previewMedia.ts`, `PdfSlidesPreviewStage.tsx`)**:
  - Updated `resolveBlobPreview` in `frontend/src/lib/tools/previewMedia.ts` to detect `kind: "pdf"`, exported `renderPdfPageFromDoc` (`scale = 1.6`), and added `supportsVisualCompareSlider(toolSlug)` returning `true` solely for 1:1 visual-diff workflows (`compress-image`, `image-converter`, `universal-upscaler`, `remove-background`, `upscale-pdf`, `watermark-pdf`), hiding the slider cleanly on `merge-pdf`, `compress-pdf`, `target-size-pdf`, `images-to-pdf`, `split-pdf`, `organize-pdf`, `protect-pdf`, `unlock-pdf`, `doc-to-pdf`, and `pipeline`.
  - Built `frontend/src/components/shared/PdfSlidesPreviewStage.tsx` supporting progressive rendering of all PDF slides (`1..N` up to 48 pages with password-protected lock fallback), Prev/Next controls, clickable `Semua Slide` thumbnail sidebar + full responsive multi-column Grid View, Zoom/Pan per slide, and optional `Bandingkan Asli vs Hasil` toggle only on visual-diff PDF workflows.
- **Tall Aspect-Fitted Review Sections Across App (`ZoomablePreviewFrame.tsx`, `BeforeAfterInspector.tsx`, `ToolWorkspace.tsx`, `PipelineBuilder.tsx`, `PdfStudioWorkspace.tsx`, `BgMaskEditor.tsx`, `ToolSpecialResults.tsx`)**:
  - Raised preview ceilings from flat `340–420px` heights up to **`maxBoxW = 920` / `maxBoxH = 740`** (`860px` on Expand; `840×700` in Pipeline Builder; `880×720` in exported Studio PDFs; `880×700` in `BgMaskEditor`; `560×660` in PDF Compare diffs) so portrait A4 documents and photos render tall, legible, and proportional without empty ribbon proportions.
  - Replaced single-page PDF previews in `BeforeAfterInspector`, `PipelineBuilder`, and `PdfStudioWorkspace` with `PdfSlidesPreviewStage`.
- **Verification**:
  - Frontend: `npm test` (`15 passed`), `npm run lint` (`0 errors, 0 warnings`), `npm run build` (`48` static/SSG routes built cleanly), and Playwright E2E (`npx playwright test --reporter=list`: `10 passed (12.4s)` verifying multi-page `merge-pdf` shows all slides + omits `"Asli -> Hasil"` slider, and `compress-pdf` renders tall `>= 520px` A4 preview without slider, visually confirmed in `merge-pdf-all-slides.png` and `workspace-compress-inspector.png`).
  - Backend (unchanged in v0.2.7): previously verified in v0.2.6 (`ruff`, `mypy`, `pytest -v` -> `22 passed in 28.56s`).

---

## Phase 16 — PDF Reposition & Alignment Tool, Binding Mirror, Pipeline Step & Studio Drag-Drop Ordering (v0.2.8)

- **User Feedback Addressed**: Add a dedicated feature to reposition PDF pages/content (`Tambahkan fitur untuk mereposisi PDF`), supporting both visual content shifting/alignment/scaling and fluid page sequence reordering.
- **Backend PDF Repositioning (`schemas.py`, `pdf_service.py`, `pdf.py`, `pipeline_service.py`, `test_pdf_service.py`)**:
  - Added `PdfRepositionOptions` (`offset_x_pt`, `offset_y_pt`, `scale_percent`, `rotate_deg`, `target_page_size`, `orientation`, `align`, `mirror_even_pages`, `page_range`) and expanded `PipelineStep.operation` to **23** operations (`reposition_pdf` added).
  - Implemented `reposition_pdf` in `backend/src/omniforge/services/pdf_service.py` using PyMuPDF `show_pdf_page` with `-rotate_deg` clockwise alignment, paper target re-fitting (`A4`/`Letter`/`Legal`), and duplex binding mirror offsets for even pages; exposed via `POST /api/v1/pdf/reposition` and verified in `test_pdf_reposition_shift_scale_mirror_and_rotate`.
- **Browser Engine & Visual Drag-to-Reposition Canvas (`pdfClient.ts`, `PdfRepositionPreview.tsx`, `ToolWorkspace.tsx`, `registry.ts`)**:
  - Added `repositionPdfInBrowser` (`pdf-lib` with empty-contents page guard), registered `/tools/reposition-pdf` (**40** tools across `7` categories, **49** static/SSG Next.js routes, `Move` icon in `ToolIcon.tsx`, `autoDetect.ts`, `seoContent.ts`, `pipelineCatalog.ts`, `PipelineStepParams.tsx`), and built interactive drag-to-shift `PdfRepositionPreview.tsx` with page switcher, X/Y sliders, 25–200% scale, 90° clockwise/CCW rotation, alignment anchors, and `Preset Margin Jilid (+36pt)` binding gutter preset.
- **PDF Studio Drag-and-Drop Page Reordering (`PdfStudioWorkspace.tsx`)**:
  - Enabled HTML5 drag-and-drop card reordering (`reorderThumbDrop`), `Reverse Order` (`Balik Urutan`), and `Clone page` buttons right inside the `/studio` thumbnail sidebar.
- **Verification**:
  - Backend: `ruff check src tests` (`All checks passed!`), `mypy src` (`Success: no issues found in 38 source files`), `pytest -v` (`23 passed, 2 warnings in 29.63s`).
  - Frontend: `npm test` (`16 passed`), `npm run lint` (`0 errors, 0 warnings`), `npm run build` (`49` static/SSG routes built cleanly on Next.js 16.4.6 Turbopack), and Playwright E2E (`npx playwright test --reporter=list`: `11 passed (15.0s)` including Test 11 `/tools/reposition-pdf`, visually confirmed in `pdf-reposition-workspace.png`).

---

## Phase 17 — Project Rebrand: OmniForge -> FormaKnot by IWNOTS (v0.2.9)

- **User Feedback Addressed**: Rename the project exclusively without changing features or UX, linking its identity to the user's studio **IWNOTS (Innovative Web and Network Oriented Technology Studio)**.
- **Rebrand Execution (`FormaKnot by IWNOTS`)**:
  - Rebranded UI header/footer/SEO metadata (`Navbar.tsx`, `Footer.tsx`, `layout.tsx`, `page.tsx`, `privacy/page.tsx`, `studio/page.tsx`, `pipeline/page.tsx`, `tools/[slug]/page.tsx`, `ToolSeoContent.tsx`, `seoContent.ts`), replaced `/compare/omniforge-vs-smallpdf` with `/compare/formaknot-vs-smallpdf` (`sitemap.ts`, `CommandPalette.tsx`), updated PWA `manifest.webmanifest`, `sw.js`, `wrangler.jsonc`, client storage/event keys (`I18nProvider.tsx`, `historyDb.ts`, `customPresets.ts`, `PipelineBuilder.tsx`), PDF Producer tags (`pdfClient.ts`), and downloadable filenames (`ToolWorkspace.tsx`, `archive.py`, `favicon.py`, `pipeline_service.py`, `office_service.py`).
  - Updated `backend/pyproject.toml` (`formaknot-backend`), `config.py` (`FORMAKNOT_*`, `FormaKnot API by IWNOTS`), `backend/Dockerfile`, `docker-compose.yml`, `.env.example`, `backend/.env.example`, and project documentation while preserving `backend/src/omniforge/` Python import paths intact.
- **Most Popular / Frequently Used Group (`registry.ts`, `ToolCategoryGrid.tsx`)**:
  - Added `POPULAR_TOOL_SLUGS`, `POPULAR_GROUP_META`, and `getPopularTools()` in `frontend/src/lib/tools/registry.ts` curating 8 daily core tools (`compress-pdf`, `target-size-pdf`, `merge-pdf`, `organize-pdf`, `pdf-to-word`, `images-to-pdf`, `remove-background`, `universal-upscaler`), wired into `ToolCategoryGrid.tsx` with a **`Paling Populer (8)` / `Most Popular (8)`** filter pill, a top 2×4 quick-access section (`data-category-section="popular"`), `strictBrowserOnly` filtering parity, and `Populer`/`Popular` badges inside functional category & search views.
- **Dedicated All-Pages Visual Preview & Live Screenshot Refresh (`docs/PREVIEW.md`, `README.md`, `PipelineBuilder.tsx`, `e2e/omniforge.spec.ts`)**:
  - Replaced plain/minimal fixtures with multi-color gradient emblem PNGs (`buildSubjectPngBuffer`) and pure-JS WAV tone fixtures (`buildWavBuffer`), removed unused helpers, fixed dynamic `23` count interpolation in `PipelineBuilder.tsx`, and added full-page live Playwright visual captures for all routes (`/history`, `/privacy`, `/compare/formaknot-vs-smallpdf`, `/pipeline` catalog view, and `/tools/{watermark-pdf,pdf-layout,data-to-pdf,ebook-converter,favicon-generator,audio-converter,ocr-extract,protect-pdf}`) — totaling **32 live screenshots** in `docs/screenshots/`.
  - Authored [docs/PREVIEW.md](./PREVIEW.md) covering every route & category and linked it prominently in root `README.md` and `docs/README.md`.
- **Native Multi-Platform Executables & Release Packaging (`apps/desktop/` & `apps/mobile/`, `docs/INSTALL.md`, `.github/workflows/release.yml`)**:
  - Updated `frontend/next.config.ts` (`FORMAKNOT_BUILD_TARGET=native`, isolated `.next-native` + `output: "export"` into `out/`), `robots.ts` / `sitemap.ts` (`force-static`), `runtime.ts` (`Tauri` IPC + `Capacitor` Filesystem/Share + Android `FormaKnotAndroid` bridge), `client.ts` (`X-FormaKnot-Token` + `?token=` SSE), unified download actions across `ToolWorkspace`, `BeforeAfterInspector`, `PdfStudioWorkspace`, `PipelineBuilder`, and `history/page.tsx`, and added `<WorkerConnectionCard />` to `/privacy` plus `share_target` & `file_handlers` in `manifest.webmanifest`.
  - Updated backend (`config.py`, `main.py`, `capabilities.py`, `sidecar_entry.py`, `scripts/build_sidecar.py`) for bundled PyInstaller sidecar execution (`291.35 MB`) with embedded `ffmpeg`/`ffprobe`, ephemeral port negotiation, and `FORMAKNOT_IPC_TOKEN` middleware.
  - Added Android release signing config (`apps/mobile/android/app/build.gradle`) and automated release staging scripts (`apps/desktop/scripts/build-release.ps1`, `apps/mobile/scripts/build-release.ps1`) + `.github/workflows/release.yml`, producing signed `FormaKnot-v0.2.9-android-release.apk` (`5.43 MB`, `apksigner` v1+v2 verified) & `.aab` (`5.26 MB`), `FormaKnot-v0.2.9-windows-x64-setup.exe` (`291.19 MB`), `FormaKnot-v0.2.9-windows-x64-portable.zip` (`294.18 MB`), and `SHA256SUMS.txt`.
  - Authored [docs/INSTALL.md](./INSTALL.md), updated [docs/ARCHITECTURE.md](./ARCHITECTURE.md), [docs/SETUP.md](./SETUP.md), [docs/DEPLOYMENT.md](./DEPLOYMENT.md), [docs/README.md](./README.md), [docs/CHANGELOG.md](./CHANGELOG.md), and root [README.md](../README.md).
- **Verification**:
  - Backend: `ruff check src tests` (`All checks passed!`), `mypy src` (`Success: no issues found in 39 source files`), `pytest -v` (`24 passed, 2 warnings in 29.29s`).
- **Android Worker Auto-Detection, Client Engines & Automatic On-Device Fallback (v0.2.9 Patch)**:
  - Fixed Android Capacitor hybrid tool failures caused by resolving default API URL to `https://localhost:8000` with no Python backend on phone/tablet and only falling back when `strictBrowserOnly === true`.
  - Added SSR-safe `workerAvailable` / `preferLocalEngine` (`probeWorkerAvailability()`, `hasConfiguredWorkerEndpoint()`) inside `runtime.ts` and `I18nProvider.tsx`, preventing React `#418` hydration mismatch on Capacitor static exports while skipping dead `localhost` network probes.
  - Added `pdfExtendedClient.ts`, `archiveClient.ts`, `pipelineClient.ts`, EPUB/text-to-PDF support in `dataClient.ts`, multi-page PDF OCR in `ocrClient.ts`, favicon/EXIF strip in `imageClient.ts`, and upgraded 12 tools from `server` to `hybrid` in `registry.ts` (**32/40 on-device** + `/studio` + `/pipeline`).
  - Wired automatic `network_unreachable` fallback + friendly `workerMissingForServerTool` `/privacy` guidance across `ToolWorkspace.tsx`, `PdfStudioWorkspace.tsx`, `PipelineBuilder.tsx`, and `BgMaskEditor.tsx`.
  - Verified with `npm test` (`21 passed`), `npm run lint` (`0 errors, 0 warnings`), `npm run build` + `npm run build:native` (`49` routes), Playwright E2E (`15 passed (28.0s)` + static `frontend/out/` export `mobile-fallback.spec.ts` `1 passed (1.7s)`), and rebuilt signed Android `APK` (`5.46 MB`, `apksigner` v1+v2 verified & `25qnqyjny6ea6.js` pipeline chunk verified inside APK zip) / `AAB` (`5.29 MB`) plus Windows `NSIS` (`291.20 MB`) / `Portable ZIP` (`294.52 MB`) & regenerated PyInstaller sidecar.
- **Native Static Export Sync & Pipeline Edge Cases (`package.json`, `pipelineClient.ts`, `pdfExtendedClient.ts`, `PipelineBuilder.tsx`, `pipeline_service.py`)**:
  - Updated `build:native` in `frontend/package.json` to clean `out/` & `.next-native/` before building and copy `.next-native` -> `out/`, fixing the Next.js 16 `distDir` export path mismatch where Capacitor Android and Tauri Desktop packaged an older `frontend/out/` snapshot.
  - Added `organize_pdf` client execution & automatic `.pdf` pass-through in `images_to_pdf` across both client and backend pipelines, stream-first check for `target_size` PDF compression, and upfront amber `/privacy` Worker banner in `PipelineBuilder` when a Worker-exclusive step (`protect_pdf`, `unlock_pdf`, or Office export) is selected offline.
- **Android Split Save-to-Folder (SAF) & Direct Share Actions (`MainActivity.java`, `runtime.ts`, `ExportActions.tsx`, `WorkerConnectionCard.tsx`)**:
  - Replaced single-action Capacitor Share export on Android with two separate actions across `BeforeAfterInspector`, `ToolWorkspace` batch ZIP, `PdfStudioWorkspace`, `PipelineBuilder`, and `/history` via shared `<ExportActions />`: **Download / Unduh** saves to the user's Android Storage Access Framework destination (`ACTION_CREATE_DOCUMENT` picker per download or persistent `ACTION_OPEN_DOCUMENT_TREE` default folder configurable inline and in `/privacy`), while **Share / Bagikan** invokes the native Share Sheet directly (`@capacitor/share` / Web Share API).
  - Verified with `npm test` (`22 passed`), `npm run lint` (`0 errors, 0 warnings`), `npm run build` + `npm run build:native`, Playwright E2E (`15 passed (22.1s)` + static `frontend/out/` `mobile-fallback.spec.ts` `1 passed (2.1s)`), `apksigner verify` (v1+v2 `true`), APK chunk verification (`saveFileToUserLocation`), and rebuilt signed `APK` (`5.47 MB`), `AAB` (`5.30 MB`), Windows `NSIS` (`291.21 MB`), and `Portable ZIP` (`294.53 MB`).

---

## Phase — M4 Reminders + live browser QA (2026-12-07)
- **Built**: reminders domain, IDB repository, provider/drawer/editor/bell/strip/toast, vault reminder sync, platform notifications bridge, `focusables` a11y helper, `noNetwork` scan test.
- **Skills**: browser-qa, testing-qa, ui-review (reports in [`reminders/LAPORAN_QA.md`](./reminders/LAPORAN_QA.md)).
- **Bugs caught by live QA & fixed**: focus-trap escape; OS-notification checkbox silent; missing year on overdue; Back button left page; Navbar hamburger off-screen; CSV re-import duplicated logins; raw English validation errors; file-picker focus invisible; new Recovery Key unsaveable/uncopyable; stale-tab raw error; landmark/ARIA/contrast issues; orange CTA contrast.
- **Verification**: Vitest 145/145 (4 time zones), tsc + eslint clean, Playwright suites qa2–qa11 pass, axe: 0 violations in new areas.
- **Not verified**: native Windows/Android runs, Capacitor LocalNotifications, Core Web Vitals, pixel baselines.

## 2026-12-07 — Vault quick unlock
- Worker: optional `header.quick` (VK wrapped under a random quick key, 7-day expiry, revoked on password change, stripped from backups). 6 new tests.
- Platform adapter `lib/platform/quickUnlock.ts` (Android native biometric, Windows WebAuthn PRF). Not yet verified on real devices; Windows depends on PRF support of the installed Windows Hello/WebView2.

## 2026-12-07 — Device sync (WebRTC + QR)
- **Design first**: [`sync/ARCHITECTURE_SYNC.md`](./sync/ARCHITECTURE_SYNC.md) (transport options, pairing, secure channel, protocol, per-domain rules, threat model, ADR-005).
- **Built**: pure-TS protocol over a `Transport` (manifest → want → items, sha256-checked, size-capped, unrequested items refused), `secureChannel` (HKDF + AES-GCM, counters, 16 KiB fragmentation), serverless signaling codes, WebRTC adapter (`iceServers: []`), tombstone store, adapters for vault/reminders/settings/history, `/sync` UI with QR display/scan (qrcode + jsQR/BarcodeDetector), paste fallback, confirmation code, report.
- **Bugs caught by tests**: frames > 16 KiB would have failed for long manifests (added fragmentation); quick-unlock enroll bumped `header.updatedAt`, letting a local-only change overwrite another device's password change (no longer bumps).
- **Verified**: Vitest 175/175, tsc + eslint clean, Playwright `e2e/sync.spec.ts` 2/2 against a production build (real DataChannel between two Chrome contexts, fake camera), QR decodes back to the exact code.
- **Not verified**: real Windows/Android devices, real Wi-Fi (client isolation, mDNS), camera permission flow in WebView2/Capacitor, history sync with large blobs, settings adapter (no unit test; covered only by the preset path in e2e).
- Local builds in this sandbox need Google Fonts stubbed (no network); `layout.tsx` is unchanged in git.

## 2026-12-07 — Release 0.3.0 (versions + sync documentation)
- **Context**: tag `v0.2.10` already published at `7349f27` (Vault, Reminders, quick unlock; no sync). Device sync landed afterwards in `d2a6d31`. A first `v0.3.0` tag pushed at `d2a6d31` built all platforms but `publish-release` failed: `docs/releases/v0.3.0.md` did not exist (the workflow requires `docs/releases/<tag>.md`).
- **Versions aligned to 0.3.0**: `frontend/package.json` (+lock; was 0.1.0), `apps/desktop` (`package.json`, lock, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `build-release.ps1`), `apps/mobile` (`package.json`, lock, `build-release.ps1`, Android `versionName 0.3.0` / `versionCode 3`), `backend` (`pyproject.toml`, `config.py`, `__init__.py`; were 0.2.9/0.1.0), release workflow defaults, service-worker cache `formaknot-shell-v3`.
- **Docs written**: [`sync/`](./sync/README.md) split into index, user guide, security, developer guide, FAQ/troubleshooting and a real-device test checklist; ADR corrected to match the implementation (`~header`, `preset:<id>`, `prefs:reminders`, no `app` in HELLO); `releases/v0.3.0.md`; CHANGELOG split (quick unlock + editor/notification fixes moved to 0.2.10 where they actually shipped); `releases/v0.2.10.md` no longer claims sync; README/INSTALL/SETUP/DEPLOYMENT/PREVIEW version references refreshed.
- **Not verified**: the release workflow itself (needs the tag to be moved to the new commit and re-run); sync on real devices.

## 2026-12-07 — v0.3.0 rebuild: Android job failed with Maven 429
- Run for `v0.3.0` @ `c7ddd3c`: desktop jobs succeeded, `build-android` failed resolving the Gradle `classpath` (every artifact `HTTP 429 Too Many Requests` from `repo.maven.apache.org`), so `publish-release` was skipped. Same dependencies built fine for `v0.2.10` earlier the same day, so this is a transient rate limit on shared runner IPs, not a code regression.
- Hardening: Google CDN mirror of Maven Central ahead of `mavenCentral()` in `apps/mobile/android/build.gradle`; `cache: gradle` in `setup-java`; `gradlew` retried up to 3 times (60 s apart). **Not verified**: sandbox cannot reach the mirror; effect only visible in the next CI run.

## 2026-12-07 — Update compatibility + in-app update check (ADR-006)
- **Investigated first**: repo is public; APKs v0.2.9/v0.2.10/v0.3.0 share one signing certificate (`keytool -printcert`), `versionCode` 1→2→3; all IndexedDB schemas still at v1; vault format and sync protocol already refuse newer/different versions; Tauri CSP closed to external hosts; v0.3.0 has no checker.
- **Design**: [`updates/ARCHITECTURE_UPDATES.md`](./updates/ARCHITECTURE_UPDATES.md). Decisions: manual check only (network only on request), check + hand-off to browser (no in-app installer, no Tauri updater, no in-app APK install), one CSP host, double-validated URL allow-list, single version source.
- **Built**: `lib/updates/*`, `lib/platform/{openExternal,nativeOs}.ts`, `components/updates/UpdateApp.tsx`, `/updates` route, privacy note, footer + palette entries; Rust `open_release_url`; Java `openExternalUrl`; CSP `https://api.github.com`.
- **Bugs caught while building**: already-aborted signal hung until timeout (now rejects immediately); `react-hooks/set-state-in-effect` lint error (switched to `useSyncExternalStore`); e2e alert locator clashed with Next's route announcer.
- **Verified**: Vitest 225/225, tsc + eslint clean, production build OK (`/updates` prerendered), Playwright `e2e/updates.spec.ts` 6/6 (GitHub mocked), Rust URL tests 2/2 (extracted), mutation checks (each guard fails when its rule is broken), screenshots reviewed (desktop light, 375 px dark).
- **Not verified**: full Rust/Java compile, real devices, CSP inside a real Tauri WebView, behaviour against real GitHub from a packaged app. Playwright needed a temporary config pointing at the preinstalled Chromium (not committed).

## 2026-12-07 — Sync pairing UX (shorter codes, 10-min window, optional camera)
- **User feedback**: code too long; pairing window too short; no camera picker on desktop; wanted a WhatsApp-Web-like single scan, with two-way scanning kept for phone-to-phone.
- **Findings** (read the code, measured in Chromium): SDP is ~590 chars, mostly random, so deflate saved little; the 30 s `CONNECT_TIMEOUT` started when the first QR was created and had to cover both scans; the camera always requested `facingMode: environment` for both roles.
- **Decision** (asked the user): stay serverless. A true one-scan flow needs a return path (relay server or local LAN listener); both rejected. Instead: compact codes + paste-the-short-reply on desktop, camera optional.
- **Built**: `compactSdp.ts`, FK3/FK4 in `signaling.ts` (FK1/FK2 still readable), `PAIRING_WINDOW_MS` + `expired`, `camera.ts` on demand + `listCameras`, `CameraPicker`, SyncApp flow/copy (id/en), docs/sync updated.
- **Verified**: Vitest 33 sync tests (mutation check on the credential charset filter fails as it should), tsc + lint clean, Playwright `e2e/sync.spec.ts` 3/3 against a production build (real DataChannel between two Chrome contexts; getUserMedia count is 0 until the button is pressed; picker switches between two fake cameras).
- **Not verified**: real LAN with an Android phone and a Windows PC (mDNS name from a camera-less host), two camera-less laptops, Firefox/Safari SDP reconstruction, WebView2/Android camera picker labels.

## 2026-12-07 — Confirm-and-install updates at launch (ADR-007) + docs for 0.3.1
- **User request**: when an update exists, show a confirmation right away; on accept, download and install it. Documentation for version 0.3.1. Decisions asked: Windows via Tauri updater with a signing key; check when the app opens.
- **Design**: [`updates/ARCHITECTURE_UPDATER.md`](./updates/ARCHITECTURE_UPDATER.md) (ADR-007) supersedes ADR-006 D2/D3 (manual check only, no in-app installer). Launch check on native only, <= 1 per 24 h, off switch, decision before any request, timestamp only after a successful response, dialog only for a strictly newer version.
- **Built**: `lib/updates/{autoCheck,prefs}.ts`, `lib/platform/appInstaller.ts`, `components/updates/{UpdatePrompt,InstallControls,AutoCheckToggle,useUpdateInstaller}`; Rust `app_update.rs` + updater plugin; Java `ApkUpdater`/`ApkUpdateLogic`; CI signing overlay, `enable-updater.mjs`, `make-updater-manifest.mjs`; versions to 0.3.1, Android `versionCode` 4.
- **Bugs caught by tests**: old hygiene tests assumed no automatic check and one storage user (rewritten for the new design); an e2e case for 23 h/25 h shared localStorage across two pages (split in two tests); three manifest-test assumptions were wrong (secret name echoed in a warning, pre-existing storage permissions, URL regex split across lines).
- **Verified**: Vitest 298/298, tsc and eslint clean, production build OK, Playwright `e2e/updates.spec.ts` 23/23, Rust `app_update.rs` 5/5 (isolated crate), JUnit 8/8, seven deliberate mutations caught, `tauri signer generate --help` checked for the flags used in the guide.
- **Not verified**: compilation of `main.rs` and `ApkUpdater.java` (CI), installs on real devices, a real signed chain, `version:` in the signature comment, `app.restart()`, macOS updates, SmartScreen/Gatekeeper. Full list in the ADR and [`updates/PANDUAN_PENGUJIAN.md`](./updates/PANDUAN_PENGUJIAN.md).
- **Open for the maintainer**: generate the signing key and add secrets/public key before building 0.3.1; v0.3.0 users install 0.3.1 manually once; confirm the Android keystore secrets are unchanged; `gh release edit v0.2.10 --notes-file docs/releases/v0.2.10.md` still unconfirmed.
- **Docs**: [`updates/`](./updates/README.md) rewritten (README, user/developer/test guides), `releases/v0.3.1.md`, CHANGELOG `[0.3.1]` (not yet released), this entry. Root `README.md` and `INSTALL.md` still list v0.3.0 assets; update after the release exists.
- Local builds in this sandbox need Google Fonts stubbed (no network); `layout.tsx` carries only the intended two-line change.
- **Public key added** (same day): minisign public key `613A3C150E75F657` placed in `tauri.updater.conf.json` (structure checked: `Ed` + key ID matches the comment, 42 bytes; `enable-updater.mjs --check` passes). Not verified: that the GitHub secrets `TAURI_SIGNING_PRIVATE_KEY`(+`_PASSWORD`) hold the matching private key; a mismatch makes release signatures fail verification on user devices.

## 2026-12-07 — v0.4 redesign + feature packs (branch `claude/elegant-newton-1fpnaz`)
- **Request**: a major redesign that looks better and is easier to use, plus many more features: Adobe-style PDF plugins, print production, daily-life printables, and scan helpers. The earlier redesign bundle had not been applied, so it was merged onto the latest main (vault, reminders, sync, updates kept).
- **Skills used**:
  - `impeccable` (shape and craft floor). Its launcher was unavailable, so its reference files were read directly.
  - `frontend-design`, `better-typography`, `emil-design-eng`, `ponytail` (reuse existing engines, no new dependencies).
- **Built, by phase**:
  - Merge.
  - Paper-desk redesign: intents, hubs, step trail, Simple/Advanced.
  - Kit framework and the Acrobat pack.
  - Prepress pack: worker `prepress_service.py`, CutContour.
  - Make pack: `lib/make/{codes,sheets}.ts`, `lib/kit/make.ts`, and an empty state for tools that need no upload (`GeneratorReady`).
- **Bugs caught**:
  - Planner overflow check ignored rotated cells.
  - `encodable()` turned line breaks into "?" on labels.
  - Generator jobs showed 0 % progress and a meaningless "0 B saved" bar.
  - The generic SEO copy told people to drop files into tools that take no upload.
- **Verified (Make pack)**:
  - Vitest 348 tests, including QR geometry decoded back with `jsqr`, Code 128 and EAN-13 check symbols, leap-year month grids, label slot geometry and mail-merge naming.
  - tsc and eslint are clean.
  - Browser runs of QR, ID photo (red background, nine 3×4 on 4R), photo prints (two 4R on A4), labels, year calendar and handwriting paper. The output PDFs were rendered and checked by eye.
- **Not verified**: printing on real printers or label stock; background swap on real portraits (it is a heuristic matte); Tauri and Android builds.
- **Scan pack** (`lib/scan/image.ts`, `lib/kit/scan.ts`):
  - Plain RGBA image code with no new dependencies. Page detection uses an Otsu mask, then the largest region, then its extreme corners. It is followed by a homography warp (bilinear), shadow removal by dividing by a box-blurred background, and an adaptive black-and-white threshold.
  - Ink extraction for signatures.
  - Smart page cuts, measured against the edge background colour.
  - Four tools are registered under existing categories (to-pdf, media-image). There are now 75 tools.
- **Bug caught (scan)**: long screenshots were cut inside light chat bubbles, because the bubble fill counted as empty. Cuts are now measured against the background taken from the left and right edges. A regression test covers it.
- **Verified (scan)**:
  - 8 unit tests: homography corners, page detection on a tilted page, warp orientation, black-and-white under a shadow, cuts between lines and bubbles, trim and crop, ink alpha and colour.
  - Browser runs on generated photos: a tilted page on a wooden table with a shadow, ID card front and back with a note, a signature under a gradient shadow, and a 7200 px chat capture. The outputs were rendered and checked by eye.
- **A3+ 32×48 cm** added on request (separate commit).
- **Not verified (scan)**: real phone photos with cluttered backgrounds. Detection there falls back to the whole frame, and the result says how many pages were found. The warp runs on the main thread, not in a Web Worker. Manual corner dragging and OCR in the scan flow are not built.

## 2026-12-08 — Release v0.4.0
- **Request**: after PR Iwnots-Studio/FormaKnots#3 was merged, bump the version, write the release notes and push the `v0.4.0` tag.
- **Versions aligned to 0.4.0**:
  - Frontend, desktop and mobile: `package.json` and lockfiles.
  - Tauri: `tauri.conf.json`, `Cargo.toml` and `Cargo.lock`.
  - Backend: `pyproject.toml`, `config.py` and `__init__.py`.
  - Android: `versionName 0.4.0`, `versionCode 5`.
  - Defaults in `build-release.ps1` and the release workflow.
  - Service-worker cache bumped to `formaknot-shell-v4`, because the redesign changed the app shell.
- **Docs**:
  - New `releases/v0.4.0.md` (Indonesian with an English summary).
  - CHANGELOG `[0.4.0]`. The `[0.3.1]` entry, which still said "not yet released", now has its release date, 2026-12-07.
- **Verified**:
  - Vitest 356/356.
  - Backend pytest 34 passed. The same 4 environment-limited failures remain: ffmpeg, LibreOffice and tesseract.
- **Not verified**: the CI release build itself; real devices and printers.

## 2026-12-08 — Vault images (attachments + Image item type)
- **User request**: add images to every vault entry, or as a separate menu. Decisions asked: both (attachments on all items + an "Image" item type), and keep originals (no downscaling).
- **Design**: images as separate encrypted records (`att_` id prefix) in the existing `items` store, referenced by `AttachmentRef` metadata on the item. Chosen over embedding bytes in the item record so unlock does not decrypt megabytes of images, while backup (`listRecords`) and sync (vault adapter) need no change. `listItemRecords()` skips the `att_` key range; `getRecord()` fetches one image on demand.
- **Built**: `lib/vault/domain/attachments.ts` (magic-byte sniffing, limits, ref merge that never accepts refs the item did not already have), service `upsert(draft, added)` / `getAttachment` / cascade on `remove` and `importBackup`, `components/vault/attachments/{AttachmentPicker,AttachmentGallery,AttachmentViewer,useAttachmentUrl}`, editor/detail/list/menu wiring, id/en strings. `toB64` now encodes in 32 KB chunks.
- **Verified**: Vitest `attachments.test.ts` 13/13 plus existing vault + sync suites (no regressions); eslint and tsc clean for the changed code; manual run in `next dev` with `NEXT_PUBLIC_VAULT_DEV=1`: add image item (PNG + JPEG, SVG refused), viewer with arrow keys, lock/unlock, remove one image (record gone, tombstone written), login with an attached WebP; IndexedDB holds no image bytes or file names in plaintext.
- **Not verified**: Tauri WebView2 and Android WebView (file picker/camera, `saveExportedBlob` for images), real device-to-device sync of image records, performance with many 5 MB images, vault e2e spec (not extended).
- **Pre-existing, unrelated**: `updaterScripts.test.ts` fails 10 tests (`SyntaxError` loading the .mjs scripts) and tsc reports missing `qrcode`/`jsqr` modules in this checkout; both fail the same way without these changes.

## 2026-12-13 — Vault documents (encrypted file attachments + Document item type)
- **User request**: also upload files/documents, encrypted. Defaults taken from the earlier image decision (no new question): attachments on every item plus a separate "Document" item type; 25 MB per file, images stay at 5 MB; 20 attachments per item.
- **Design**: reuse the image attachment records unchanged (`att_` records, metadata on the item). Renderability is decided once, at storage time, from magic bytes; everything else is an opaque file that can only be saved back out. Browser-reported types are sanitised (`sanitizeFileMime`), and a claimed renderable image type without matching bytes becomes `application/octet-stream`. `getAttachment` now returns the type from the item's ref.
- **Built**: `attachments.ts` (file limits, `isImageAttachment`, `sanitizeFileMime`, `imagesOnly` for Image items, `empty_file` reason), `FileItem` kind `"file"`, `AttachmentPicker` modes (`images` / `any`) with file tiles, `AttachmentFileList` (save-only rows), gallery split into images + files, list/menu/tab wiring, id/en strings.
- **Verified**: Vitest vault + sync suites 138/138 (new cases: document item, opaque PDF/CSV/SVG, disguised PNG, 25 MB and empty-file limits, images-only Image items, files on a login); eslint clean; tsc clean for source (only stale `.next/dev` generated types complain). Manual run in `next dev` with `NEXT_PUBLIC_VAULT_DEV=1`: Document item with PDF + CSV + PNG (empty file refused), detail shows image gallery + file list, "Save a copy" returned the original PDF bytes (download intercepted in the page, not written to disk), IndexedDB holds no file names or contents in plaintext.
- **Not verified**: saving files through the Tauri save dialog and the Android share/save bridge, 25 MB files on low-memory phones, real device sync of document records.

## 2026-12-13 — Release prep v0.4.1 (vault images + documents)
- **Request**: write the docs for the newest version, build it, and merge into `main`.
- **Found first**: local `main` was 16 commits behind `origin/main`, which already had the v0.4.0 release (tag + GitHub release). `main` was fast-forwarded to `origin/main` and `feat/vault-images` rebased onto it; only `CHANGELOG.md`/`WORKLOG.md` conflicted (both sides kept). Next version chosen as **0.4.1**, following the project's habit of patch releases for feature additions (0.3.0 → 0.3.1).
- **Versions aligned to 0.4.1**: frontend/desktop/mobile `package.json` + lockfiles, Tauri `tauri.conf.json`/`Cargo.toml`/`Cargo.lock`, backend `pyproject.toml`/`config.py`/`__init__.py`, Android `versionName 0.4.1` / `versionCode 6`, defaults in both `build-release.ps1` and the release workflow. Service-worker cache left at `formaknot-shell-v4` (navigation is network-first and the shell did not change).
- **Docs**: new [`releases/v0.4.1.md`](./releases/v0.4.1.md) (Indonesian + English summary); CHANGELOG `[0.4.1] - not yet released` (also removed a stray `[0.3.1] - not yet released` heading left by the rebase); vault docs updated for attachments: [`vault/README.md`](./vault/README.md), [`PANDUAN_PENGGUNA.md`](./vault/PANDUAN_PENGGUNA.md), [`KEAMANAN.md`](./vault/KEAMANAN.md), [`PANDUAN_PENGEMBANG.md`](./vault/PANDUAN_PENGEMBANG.md), [`FAQ_TROUBLESHOOTING.md`](./vault/FAQ_TROUBLESHOOTING.md). Stale lines there corrected: device sync exists since 0.3.1, quick unlock exists (7-day limit).
- **Verified**:
  - `npm ci` (local `node_modules` lacked `qrcode`/`jsqr` added in 0.4.0), then tsc clean, eslint clean.
  - Vitest 361/371. The 10 failures are all `updaterScripts.test.ts` ("Invalid or unexpected token" importing the shebang `.mjs` scripts through Vite on this Windows checkout); they fail the same way before these changes and passed in the Linux release run of 0.4.0.
  - Backend pytest 38 passed.
  - `npm run build` (web) OK.
  - Windows desktop: `apps/desktop/scripts/build-release.ps1 -Version 0.4.1 -RebuildSidecar` OK. The sidecar was rebuilt because the old binary dated from 2026-12-01, before the 0.4.0 worker endpoints. Output in `releases/v0.4.1/` (git-ignored): `FormaKnot-v0.4.1-windows-x64-setup.exe` (SHA-256 `22a11bf3…abc50`) and `FormaKnot-v0.4.1-windows-x64-portable.zip` (`78534180…a6abc`), with `SHA256SUMS.txt`. Tauri regenerated `gen/schemas/*` from local crate versions; those changes were reverted, not committed.
- **Not built / not verified**: Android APK/AAB (no Android SDK on this machine; CI builds it), macOS/Linux (CI only), signed updater artifacts (signing key lives in CI secrets), launching the built installer, real devices. Not pushed and no tag created: the GitHub release for v0.4.1 only appears once `v0.4.1` is pushed and the release workflow runs.

## 2026-12-17 — PDF Studio: edit existing PDF text
- **User request**: add PDF content editing to PDF Studio, at least editing the text already in the PDF.
- **Design**: "cover and rewrite" in the browser. pdf.js `getTextContent()` items are merged into line runs kept in PDF user space (points, before `/Rotate`), so the overlay maps them through the pdf.js viewport for any page rotation, and export applies them with pdf-lib straight onto the source page. Edits are baked into a copy of the source file before the existing Studio export, so page order, rotation, annotations and redactions (local or worker) need no change. The page's existing content is wrapped in `q`/`Q` first so a leftover graphics state in the original cannot shift the new drawing. True removal of the old glyphs (rewriting content streams with arbitrary embedded fonts) was left out; PyMuPDF on the worker could do it later.
- **Built**: `lib/pdf-edit/textRuns.ts` (pure: run building, font classification, WinAnsi check, colour sampling), `lib/pdf-edit/applyTextEdits.ts` (pdf-lib), `lib/pdf-edit/pageText.ts` (pdf.js glue: extraction, overlay geometry, colour sampling from a 2x render), `components/studio/{usePdfTextEdits,StudioTextEditLayer,StudioTextEditPanel}`, and the "Edit Teks / Edit Text" tool in `PdfStudioWorkspace.tsx`. id/en strings inline.
- **Verified**: Vitest `pdf-text-edit.test.ts` 13/13; eslint clean on `src`; tsc clean for source (only stale `out/` build artifacts complain). Manual run in `next dev`: a generated 2-page PDF showed both lines outlined; editing "Invoice total: Rp 100.000" sampled the blue ink and cream background and detected the bold serif line; the exported PDF rendered by pdf.js showed the new text in place with the old one hidden; overlay positions stayed correct after rotating the page 90 degrees.
- **Not verified**: real-world PDFs with unusual fonts, CID/Type3 text or text in Form XObjects; Tauri WebView2 and Android WebView; the worker redaction path combined with text edits (the edited file is sent as the source, untested end to end).
- **Pre-existing, unrelated**: `updaterScripts.test.ts` still fails 10 tests; `kit-acrobat.test.ts` failed once in the full run and passes alone (timing under load).

## 2026-12-17 — PDF to Word: layout of form-like pages (rapor signature page)
- **Report**: a school report-card (rapor) signature page converted to a DOCX whose layout did not match the PDF: label/colon/value columns drifted, the year of the date line jumped into the left column, NIP numbers split across columns, underlined names overlapped the NIP lines, stray `|` characters appeared, and the "Kepala Sekolah" block moved off centre.
- **Cause**: `pdf-to-word` is a worker tool (`executionMode: "server"`, no in-browser engine) and used pdf2docx only. On a synthetic copy of the page pdf2docx guessed a stream table (duplicating a row), split the rest into a two-column Word section and dropped the right-column text ("Wali Kelas", the teacher's name, the NIP and the date) entirely. Its settings do not fix this: it reflows by design.
- **Fix**: new `backend/src/omniforge/services/pdf_form_layout.py`. `analyze_form_page()` reads glyphs with PyMuPDF `rawdict`, groups them into visual lines by baseline and splits lines into segments at wide gaps; a page counts as form-like when it has several column lines, little prose, horizontal text only, no table grid or boxes and no large or inline images. `write_form_page()` writes one paragraph per line with exact line height and `space_before`, the first segment at the left indent and each later one on a left tab stop at its PDF x; thin rules under text become underlines, other horizontal rules become bordered paragraphs, small images (stamps, signature scans) become anchored pictures behind the text. `_pdf_to_docx_sync` sends form-like pages to this writer and parses only the remaining pages with pdf2docx, writing both into one DOCX in page order. Engine label: `form_layout`, `pdf2docx+form_layout` or `pdf2docx`.
- **Verified**:
  - `backend/tests/test_pdf_to_docx_layout.py` 9/9 on a synthetic rapor page (no real personal data): header columns at their PDF x, no right-column text in left-column segments, date line whole, each name directly above its NIP and aligned with it, names bold + underlined, no `|`, centred "Kepala Sekolah", stamp kept as a floating picture, prose PDFs still use pdf2docx, mixed prose + form PDF uses both, bordered table page not treated as a form. With the new writer switched off, 7 of the 9 fail.
  - The fixture DOCX rendered through Microsoft Word (COM, export to PDF) matches the source page visually; the stamp and mixed-page variants open in Word without repair prompts.
  - Full backend pytest: 47 passed.
  - `ruff check` and `mypy src` are clean for the changed files.
- **Not verified**: the user's real rapor PDF (not available here; its fonts, underline drawing and spans may differ), LibreOffice and Google Docs rendering, pages with rotated text or inline images (these stay on pdf2docx).
- **Pre-existing, unrelated**: `ruff check src tests` reports 38 errors in `api/v1/endpoints/pdf.py`, `schemas.py`, `prepress_service.py`, `print_service.py` and their tests (line length, import order); `mypy src` reports 5 errors in `prepress_service.py`.

## 2026-12-17 — Release v0.4.2 (PDF Studio Edit Text + PDF to Word layout fix)
- **Request**: write the release docs, then release.
- **Version**: v0.4.1 was already tagged and published (GitHub release 2026-12-13), so the next one is **0.4.2** (patch, as for 0.4.1). It ships everything that was under Unreleased: PDF Studio Edit Text and the PDF to Word fix for form-like pages.
- **Versions aligned to 0.4.2**: frontend/desktop/mobile `package.json` + lockfiles, Tauri `tauri.conf.json`/`Cargo.toml`/`Cargo.lock`, backend `pyproject.toml`/`config.py`/`__init__.py`, Android `versionName 0.4.2` / `versionCode 7`, defaults in both `build-release.ps1` and the release workflow.
- **Docs**: new [`releases/v0.4.2.md`](./releases/v0.4.2.md) (Indonesian + English summary, read by the release workflow); CHANGELOG `[0.4.2] - 2026-12-17` with an empty Unreleased above it; the stale `[0.4.1] - not yet released` heading now carries its release date.
- **Verified**:
  - Backend pytest 47 passed; backend reports version 0.4.2.
  - Frontend eslint clean, tsc clean, `npm run build` (web) OK.
  - Vitest 373/384. The 11 failures are the known 10 in `updaterScripts.test.ts` and one `kit-acrobat.test.ts` timing failure in the full run; `kit-acrobat` and `pdf-text-edit` pass when run alone (28/28).
  - The first web build failed type-checking a stale `frontend/out/` native export from 2026-12-13 (a `vault.worker.*.ts` copy). That git-ignored folder was moved out of the repo, not deleted; `npm run build:native` recreates it.
- **Not built locally**: desktop installers, Android, macOS and Linux; the release workflow builds them all from the tag.
