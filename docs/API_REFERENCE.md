# FormaKnot Backend API Reference

Base prefix: `/api/v1` (Swagger UI available at `/docs` when backend is running on port `8000`).

---

## System & Diagnostics

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Returns `{"status": "healthy", "version": "0.1.0"}`. |
| `GET` | `/api/v1/capabilities` | Returns detected paths (`ffmpeg`, `libreoffice`, `ghostscript`, `tesseract`, `pandoc`, `headless_browser`), installed Python engines, and active mode resolutions. |

---

## PDF Endpoints (`/api/v1/pdf`)

All endpoints accept `multipart/form-data` and stream binary file/ZIP responses with telemetry headers (`X-Original-Bytes`, `X-Output-Bytes`, `X-Saved-Percent`, `X-Target-Reached`, `X-Engine-Used`).

| Method | Endpoint | Form Fields | Notes |
| :--- | :--- | :--- | :--- |
| `POST` | `/pdf/compress` | `file`, `options_json` | Modes: `basic`, `strong`, `target_size` (`target_bytes`), `custom` (`dpi`, `image_quality`, `grayscale`, `strip_metadata`, `flatten`). |
| `POST` | `/pdf/merge` | `files` (2+ PDFs) | Merges PDFs in exact uploaded order. |
| `POST` | `/pdf/split` | `file`, `page_range?`, `every_n?` | Returns extracted PDF or `.zip` archive of split chunks. |
| `POST` | `/pdf/organize` | `file`, `page_order_json`, `rotations_json` | Reorders, filters, and rotates pages (`1`-based indices). |
| `POST` | `/pdf/watermark` | `file`, `options_json` | Applies `text`, `opacity`, `angle`, `font_size`, `color_hex`, `position` (`center`, `tiled`, `top-right`, `bottom-right`, `custom` with `custom_x` / `custom_y`), `pages`. |
| `POST` | `/pdf/studio-export` | `file`, `annotations_json`, `redactions_json`, `page_order_json?`, `rotations_json`, `stamp_files[]` | Applies page reordering, rotatable text/eSign image stamps (`rotateDeg`), and permanent `PyMuPDF` redactions. |
| `POST` | `/pdf/protect` | `file`, `options_json` | AES-256 encryption with `user_password`, `allow_print`, `allow_copy`, `allow_modify`. |
| `POST` | `/pdf/unlock` | `file`, `password` | Removes PDF encryption given valid password. |
| `POST` | `/pdf/to-images` | `file`, `fmt`, `dpi`, `page_range`, `upscale_factor?`, `upscale_mode?` | Exports `png`/`jpg`/`webp` image(s) or `.zip` with optional `1.5x–4x` upscaling. |
| `POST` | `/pdf/upscale` | `file`, `options_json` | High-res PDF scan upscaler (`scale_factor`, `upscale_mode`, `target_dpi`, `enhance_contrast`, `sharpen_amount`). |
| `POST` | `/pdf/page-numbers` | `file`, `options_json` | Adds formatted page numbers (`position`, `template`, `start_num`, `font_size`, `color_hex`, `margin_pt`). |
| `POST` | `/pdf/layout` | `file`, `options_json` | Crops PDF margins (`crop_*_pt`) and imposes `1`/`2`/`4`-up sheets (`page_size`). |
| `POST` | `/pdf/reposition` | `file`, `options_json` | Shifts X/Y content (`offset_x_pt`, `offset_y_pt`), rescales (`scale_percent`), rotates (`rotate_deg`), aligns, re-fits (`target_page_size`, `orientation`), and mirrors even pages for duplex binding. |
| `POST` | `/pdf/compare` | `file_a`, `file_b` | Returns `similarity_percent`, `changed_pages`, line-level `text_diffs`, and pixel-highlighted `visual_diffs` (`image_b64`). |
| `POST` | `/pdf/forms/inspect` | `file` | Lists interactive AcroForm fields (`page`, `name`, `field_type`, `value`, `options`). |
| `POST` | `/pdf/forms/fill` | `file`, `values_json`, `flatten` | Populates AcroForm fields and optionally flattens interactive widgets. |

---

## Archive, Favicon, eBook, Image, Document, Media Jobs, OCR & Privacy

| Method | Endpoint | Form Fields | Notes |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/archive/inspect` | `file` | Lists entries and byte sizes inside a `.zip`/`.tar`/`.tgz`/`.gz` archive safely. |
| `POST` | `/api/v1/archive/pack` | `files[]` | Bundles multiple uploaded files cleanly into `formaknot_bundle.zip`. |
| `POST` | `/api/v1/archive/optimize` | `file`, `options_json` | Extracts archive, optimizes or upscales (`upscale_factor`, `upscale_mode`) nested images & PDFs (`pdf_mode: basic \| strong \| upscale \| none`), and repacks ZIP. |
| `POST` | `/api/v1/favicon/generate` | `file`, `options_json` | Generates multi-size `favicon.ico`, PNG icons (`16`, `32`, `180`, `192`, `512`), `site.webmanifest`, and `head-tags.html` ZIP pack (auto-upscales tiny sources via `upscale_mode`). |
| `POST` | `/api/v1/image/process` | `file`, `options_json` | `output_format` (`jpg`, `png`, `webp`, `avif`, `gif`, `bmp`, `tiff`, `ico`), `mode`, `width`, `height`, `rotate_deg`, `strip_exif`, plus `upscale_factor` (`1.0–4.0`), `upscale_mode` (`lanczos_sharp`, `detail_denoise`, `pixel_art`), `sharpen_amount`. |
| `POST` | `/api/v1/image/remove-bg` | `file`, `options_json` | AI background removal (`rembg`: `auto`, `u2netp`, `u2net`, `isnet-general-use`, `isnet-anime`, `silueta`, or offline `grabcut_fast`), `alpha_matting`, `feather_px`, `bg_mode` (`transparent`, `solid`, `blur`), `bg_color_hex`, `bg_blur_radius`, `output_format` (`png`, `webp`, `jpg`). |
| `POST` | `/api/v1/image/refine-bg` | `file`, `mask_file`, `keep_mask_file?`, `erase_mask_file?`, `options_json` | Applies user interactive Magic Restore / Remove alpha edits (`apply_mask`) or OpenCV `grabcut_snap` boundary snapping (`feather_px`, `bg_mode`, `bg_color_hex`, `bg_blur_radius`, `output_format`). |
| `POST` | `/api/v1/image/to-pdf` | `files[]`, `page_size`, `margin_mm` | Compiles batch images into paginated PDF. |
| `POST` | `/api/v1/convert/document` | `file`, `options_json` | Two-way conversions across `pdf`, `docx`, `xlsx`, `pptx`, `epub`, `txt`, `md`, `html`, `csv`, `json` with `dpi` (`72–600`), `upscale_factor`, `page_size`, `orientation`. |
| `POST` | `/api/v1/media/inspect` | `file` | Returns `ffprobe` format & stream metadata JSON. |
| `POST` | `/api/v1/media/process` | `file`, `options_json` | Synchronous FFmpeg video/audio compression, video upscaling (`1440p`, `2160p`, `upscale_factor`, `upscale_sharpen`), audio upsampling (`44100`/`48000`/`96000` Hz + `audio_enhance`), 2-pass `target_bytes`, trim, and GIF generation. |
| `POST` | `/api/v1/jobs/media` | `file`, `options_json` | Spawns background FFmpeg transcode job and returns `{"job_id": "..."}`. |
| `GET` | `/api/v1/jobs/{job_id}/events` | — | Streams Server-Sent Events (`status`, `progress`, `eta_sec`, `output_bytes`, `error`). |
| `POST` | `/api/v1/jobs/{job_id}/cancel` | — | Requests cooperative termination of a running FFmpeg job. |
| `GET` | `/api/v1/jobs/{job_id}/download` | — | Downloads completed media artifact with telemetry headers and cleans workspace. |
| `POST` | `/api/v1/ocr/extract` | `file`, `options_json` | Extracts `txt`, `md`, `docx`, or `searchable_pdf` (`eng`, `ind`, `eng+ind`). |
| `POST` | `/api/v1/privacy/inspect` | `file` | Inspects embedded PDF/EXIF/media metadata tags. |
| `POST` | `/api/v1/privacy/strip` | `file` | Strips metadata and returns `X-Removed-Fields`. |
| `DELETE` | `/api/v1/privacy/purge` | — | Immediately removes all temp workspaces on disk. |
| `POST` | `/api/v1/pipeline/execute` | `files[]`, `steps_json` | Executes ordered `PipelineStep[]` across **23** supported operations (`merge_pdf`, `split_pdf`, `organize_pdf`, `reposition_pdf`, `compress_pdf`, `upscale_pdf`, `watermark_pdf`, `page_numbers_pdf`, `pdf_layout`, `protect_pdf`, `unlock_pdf`, `images_to_pdf`, `to_pdf`, `convert_document`, `pdf_to_images`, `ocr_extract`, `remove_background`, `convert_image`, `generate_favicon`, `process_media`, `strip_metadata`, `optimize_archive`, `pack_archive`) and returns output + `X-Pipeline-Report` JSON header. |

---

## Standard Error Payload

```json
{
  "error": "validation_error",
  "message": "Page range '99' out of bounds for 2-page document.",
  "details": {}
}
```
