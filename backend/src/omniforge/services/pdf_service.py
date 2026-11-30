"""PDF compression, organization, watermarking, redaction, and security service."""

from __future__ import annotations

import asyncio
import base64
import contextlib
import difflib
import io
from pathlib import Path
from typing import Any

import pikepdf
import pymupdf as fitz

from omniforge.capabilities import detect_capabilities
from omniforge.exceptions import ProcessingError, ValidationError
from omniforge.schemas import (
    CompressionResultMeta,
    PdfCompressOptions,
    PdfLayoutOptions,
    PdfPageNumberOptions,
    PdfProtectOptions,
    PdfRedactionBox,
    PdfRepositionOptions,
    PdfUpscaleOptions,
    PdfWatermarkOptions,
)
from omniforge.services.upscaler import upscale_pil_image
from omniforge.utils.subprocess_runner import run_command
from omniforge.utils.target_size import find_best_under_target


def parse_page_ranges(range_str: str, total_pages: int) -> list[int]:
    """Parse 1-based page specification like ``'1-3, 5'`` or ``'all'`` into 0-based indices.

    Args:
        range_str: User-provided page range expression.
        total_pages: Total page count in the PDF document.

    Returns:
        Ordered list of 0-based page indices.

    Raises:
        ValidationError: If any page index or range is malformed or out of bounds.
    """
    cleaned = range_str.strip().lower()
    if not cleaned or cleaned == "all":
        return list(range(total_pages))

    indices: list[int] = []
    for part in cleaned.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            pieces = token.split("-", maxsplit=1)
            try:
                start = int(pieces[0].strip())
                end = int(pieces[1].strip())
            except ValueError as exc:
                raise ValidationError(f"Invalid page range segment: {token!r}") from exc
            if start < 1 or end > total_pages or start > end:
                raise ValidationError(
                    f"Page range {token!r} out of bounds for {total_pages}-page document."
                )
            indices.extend(range(start - 1, end))
        else:
            try:
                page_num = int(token)
            except ValueError as exc:
                raise ValidationError(f"Invalid page number: {token!r}") from exc
            if page_num < 1 or page_num > total_pages:
                raise ValidationError(
                    f"Page {page_num} out of bounds for {total_pages}-page document."
                )
            indices.append(page_num - 1)

    if not indices:
        raise ValidationError("No valid pages selected.")
    return indices


def _hex_to_rgb_unit(hex_color: str) -> tuple[float, float, float]:
    raw = hex_color.lstrip("#")
    r = int(raw[0:2], 16) / 255.0
    g = int(raw[2:4], 16) / 255.0
    b = int(raw[4:6], 16) / 255.0
    return (r, g, b)


def open_fitz_pdf(input_path: Path) -> fitz.Document:
    """Open a PDF with PyMuPDF and reject password-locked or unreadable files cleanly."""
    try:
        doc = fitz.open(input_path)
    except Exception as exc:
        raise ProcessingError(f"Unable to open PDF: {exc}") from exc

    if getattr(doc, "needs_pass", False):
        doc.close()
        raise ValidationError(
            "This PDF is password-protected. Please unlock it first using "
            "Unlock PDF before processing.",
            error_code="pdf_password_required",
        )
    return doc


def _rewrite_pdf_sync(
    input_path: Path,
    *,
    dpi: int,
    quality: int,
    grayscale: bool,
    strip_metadata: bool,
    flatten: bool,
) -> bytes:
    """Compress PDF cleanly via PyMuPDF stream optimization and optional image rewrite."""
    doc = open_fitz_pdf(input_path)

    try:
        if flatten:
            for page in doc:
                for widget in list(page.widgets() or []):
                    page.delete_widget(widget)
                page.apply_redactions()

        if hasattr(doc, "rewrite_images"):
            target_dpi = max(48, dpi)
            doc.rewrite_images(
                dpi_threshold=target_dpi + 1,
                dpi_target=target_dpi,
                quality=quality,
                set_to_gray=grayscale,
            )

        if strip_metadata:
            doc.set_metadata({})
            doc.del_xml_metadata()

        raw_bytes: bytes = doc.tobytes(garbage=4, deflate=True, clean=True)
        return raw_bytes
    finally:
        doc.close()


def _rasterize_compact_pdf_sync(
    input_path: Path,
    *,
    dpi: int,
    quality: int,
    grayscale: bool,
    strip_metadata: bool,
) -> bytes:
    """Fallback aggressive PDF compression by re-encoding pages at compact DPI/JPEG."""
    doc = open_fitz_pdf(input_path)
    out = fitz.open()
    try:
        scale = dpi / 72.0
        matrix = fitz.Matrix(scale, scale)
        colorspace = fitz.csGRAY if grayscale else fitz.csRGB
        for page in doc:
            pix = page.get_pixmap(matrix=matrix, colorspace=colorspace, alpha=False)
            img_bytes = pix.tobytes("jpeg", jpg_quality=quality)
            new_page = out.new_page(width=page.rect.width, height=page.rect.height)
            new_page.insert_image(new_page.rect, stream=img_bytes)
        if not strip_metadata:
            out.set_metadata(doc.metadata or {})
        result: bytes = out.tobytes(garbage=4, deflate=True, clean=True)
        return result
    finally:
        out.close()
        doc.close()


async def compress_pdf(
    input_path: Path,
    output_path: Path,
    options: PdfCompressOptions,
) -> CompressionResultMeta:
    """Compress a PDF using basic, strong, target-size, or custom parameters."""
    original_bytes = input_path.stat().st_size
    caps = detect_capabilities()

    if options.mode == "basic":
        data = await asyncio.to_thread(
            _rewrite_pdf_sync,
            input_path,
            dpi=200,
            quality=92,
            grayscale=False,
            strip_metadata=options.strip_metadata,
            flatten=options.flatten,
        )
        engine = "pymupdf_lossless"
        applied_quality: int | None = 92
        target_reached: bool | None = None
        if len(data) >= original_bytes and not options.strip_metadata:
            # Keep whichever is smaller while honoring metadata stripping if requested
            data = input_path.read_bytes()

    elif options.mode == "strong":
        if caps.ghostscript and not options.grayscale and not options.strip_metadata:
            gs_out = output_path.with_suffix(".gs.pdf")
            code, _, stderr = await run_command(
                [
                    caps.ghostscript,
                    "-sDEVICE=pdfwrite",
                    "-dCompatibilityLevel=1.4",
                    "-dPDFSETTINGS=/ebook",
                    "-dNOPAUSE",
                    "-dQUIET",
                    "-dBATCH",
                    f"-sOutputFile={gs_out}",
                    str(input_path),
                ]
            )
            if code == 0 and gs_out.exists() and gs_out.stat().st_size > 0:
                data = gs_out.read_bytes()
                gs_out.unlink(missing_ok=True)
                engine = "ghostscript"
            else:
                gs_out.unlink(missing_ok=True)
                data = await asyncio.to_thread(
                    _rewrite_pdf_sync,
                    input_path,
                    dpi=110,
                    quality=55,
                    grayscale=options.grayscale,
                    strip_metadata=options.strip_metadata,
                    flatten=options.flatten,
                )
                engine = f"pymupdf_fallback ({stderr.strip()[:60]})" if stderr else "pymupdf"
        else:
            data = await asyncio.to_thread(
                _rewrite_pdf_sync,
                input_path,
                dpi=110,
                quality=55,
                grayscale=options.grayscale,
                strip_metadata=options.strip_metadata,
                flatten=options.flatten,
            )
            engine = "pymupdf_strong"
        applied_quality = 55
        target_reached = None

    elif options.mode == "target_size":
        if not options.target_bytes:
            raise ValidationError("target_bytes is required when mode='target_size'.")
        target = options.target_bytes

        def _render_vector_preserve(q: int) -> bytes:
            mapped_dpi = max(60, min(180, 50 + q))
            return _rewrite_pdf_sync(
                input_path,
                dpi=mapped_dpi,
                quality=q,
                grayscale=options.grayscale,
                strip_metadata=options.strip_metadata,
                flatten=options.flatten,
            )

        data, applied_quality, target_reached = await asyncio.to_thread(
            find_best_under_target, _render_vector_preserve, target, 15, 92, 6
        )
        engine = "pymupdf_target_search"

        if not target_reached:
            # Escalate to compact page rasterization to satisfy strict portal file caps
            def _render_raster(q: int) -> bytes:
                mapped_dpi = 72 if q < 45 else 96 if q < 75 else 120
                return _rasterize_compact_pdf_sync(
                    input_path,
                    dpi=mapped_dpi,
                    quality=q,
                    grayscale=options.grayscale,
                    strip_metadata=True,
                )

            raster_data, raster_q, raster_ok = await asyncio.to_thread(
                find_best_under_target, _render_raster, target, 10, 85, 6
            )
            if len(raster_data) < len(data):
                data = raster_data
                applied_quality = raster_q
                target_reached = raster_ok
                engine = "pymupdf_raster_target_search"

    else:  # custom
        data = await asyncio.to_thread(
            _rewrite_pdf_sync,
            input_path,
            dpi=options.dpi,
            quality=options.image_quality,
            grayscale=options.grayscale,
            strip_metadata=options.strip_metadata,
            flatten=options.flatten,
        )
        engine = "pymupdf_custom"
        applied_quality = options.image_quality
        target_reached = (
            len(data) <= options.target_bytes if options.target_bytes is not None else None
        )

    output_path.write_bytes(data)
    out_bytes = len(data)
    saved = max(0, original_bytes - out_bytes)
    pct = round((saved / original_bytes) * 100.0, 2) if original_bytes > 0 else 0.0
    return CompressionResultMeta(
        original_bytes=original_bytes,
        output_bytes=out_bytes,
        saved_bytes=saved,
        saved_percent=pct,
        target_reached=target_reached,
        applied_quality=applied_quality,
        engine_used=engine,
    )


def merge_pdfs(input_paths: list[Path], output_path: Path) -> None:
    """Merge multiple PDF files in order into ``output_path``."""
    if len(input_paths) < 2:
        raise ValidationError("At least two PDF files are required to merge.")
    merged = fitz.open()
    try:
        for path in input_paths:
            src = open_fitz_pdf(path)
            try:
                merged.insert_pdf(src)
            finally:
                src.close()
        merged.save(output_path, garbage=4, deflate=True)
    finally:
        merged.close()


def split_pdf(
    input_path: Path,
    out_dir: Path,
    *,
    page_range: str | None = None,
    every_n: int | None = None,
) -> list[Path]:
    """Split a PDF by explicit page range or fixed ``every_n`` chunks."""
    doc = open_fitz_pdf(input_path)
    outputs: list[Path] = []
    try:
        total = len(doc)
        if page_range and page_range.strip():
            selected = parse_page_ranges(page_range, total)
            part = fitz.open()
            try:
                for idx in selected:
                    part.insert_pdf(doc, from_page=idx, to_page=idx)
                dest = out_dir / f"{input_path.stem}_extracted.pdf"
                part.save(dest, garbage=4, deflate=True)
                outputs.append(dest)
            finally:
                part.close()
        else:
            step = every_n if every_n and every_n >= 1 else 1
            chunk_num = 1
            for start in range(0, total, step):
                end = min(total - 1, start + step - 1)
                part = fitz.open()
                try:
                    part.insert_pdf(doc, from_page=start, to_page=end)
                    dest = out_dir / f"{input_path.stem}_part_{chunk_num}.pdf"
                    part.save(dest, garbage=4, deflate=True)
                    outputs.append(dest)
                finally:
                    part.close()
                chunk_num += 1
        return outputs
    finally:
        doc.close()


def organize_pdf(
    input_path: Path,
    output_path: Path,
    *,
    page_order: list[int],
    rotations: dict[int, int] | None = None,
) -> None:
    """Reorder, subset, and rotate PDF pages using 1-based page numbers."""
    doc = open_fitz_pdf(input_path)
    out = fitz.open()
    rot_map = rotations or {}
    try:
        total = len(doc)
        if not page_order:
            raise ValidationError("page_order cannot be empty.")
        for page_num in page_order:
            if page_num < 1 or page_num > total:
                raise ValidationError(f"Invalid page number {page_num} for {total}-page PDF.")
            out.insert_pdf(doc, from_page=page_num - 1, to_page=page_num - 1)
            new_page = out[-1]
            angle = rot_map.get(page_num, 0) % 360
            if angle:
                new_page.set_rotation((new_page.rotation + angle) % 360)
                new_page.wrap_contents()
        out.save(output_path, garbage=4, deflate=True)
    finally:
        out.close()
        doc.close()


def watermark_pdf(
    input_path: Path,
    output_path: Path,
    options: PdfWatermarkOptions,
) -> None:
    """Apply customizable text watermark across selected PDF pages."""
    doc = open_fitz_pdf(input_path)
    try:
        selected = set(parse_page_ranges(options.pages, len(doc)))
        rgb = _hex_to_rgb_unit(options.color_hex)

        for idx, page in enumerate(doc):
            if idx not in selected:
                continue
            rect = page.rect
            shape = page.new_shape()
            if options.position == "tiled":
                step_x = max(160.0, rect.width / 3.0)
                step_y = max(140.0, rect.height / 4.0)
                y = 60.0
                while y < rect.height:
                    x = 40.0
                    while x < rect.width:
                        anchor = fitz.Point(x, y)
                        morph = (
                            (anchor, fitz.Matrix(-options.angle))
                            if options.angle % 360
                            else None
                        )
                        shape.insert_text(
                            anchor,
                            options.text,
                            fontsize=options.font_size * 0.65,
                            color=rgb,
                            morph=morph,
                        )
                        x += step_x
                    y += step_y
            else:
                if options.position == "custom":
                    anchor = fitz.Point(
                        rect.width * options.custom_x,
                        rect.height * options.custom_y,
                    )
                elif options.position == "top-right":
                    anchor = fitz.Point(rect.width * 0.58, rect.height * 0.12)
                elif options.position == "bottom-right":
                    anchor = fitz.Point(rect.width * 0.58, rect.height * 0.90)
                else:
                    anchor = fitz.Point(rect.width * 0.22, rect.height * 0.52)

                morph = (anchor, fitz.Matrix(-options.angle)) if options.angle % 360 else None
                shape.insert_text(
                    anchor,
                    options.text,
                    fontsize=options.font_size,
                    color=rgb,
                    morph=morph,
                )
            shape.finish(fill_opacity=options.opacity, stroke_opacity=options.opacity)
            shape.commit(overlay=True)

        doc.save(output_path, garbage=4, deflate=True)
    finally:
        doc.close()


def redact_pdf(
    input_path: Path,
    output_path: Path,
    boxes: list[PdfRedactionBox],
) -> None:
    """Permanently redact normalized rectangular regions from PDF pages."""
    if not boxes:
        raise ValidationError("At least one redaction box is required.")
    doc = open_fitz_pdf(input_path)
    try:
        total = len(doc)
        touched_pages: set[int] = set()
        for box in boxes:
            if box.page > total:
                raise ValidationError(f"Redaction page {box.page} exceeds {total} pages.")
            page = doc[box.page - 1]
            rect = page.rect
            target_rect = fitz.Rect(
                box.x * rect.width,
                box.y * rect.height,
                (box.x + box.width) * rect.width,
                (box.y + box.height) * rect.height,
            )
            page.add_redact_annot(target_rect, fill=(0, 0, 0))
            touched_pages.add(box.page - 1)

        for idx in touched_pages:
            doc[idx].apply_redactions()
        doc.save(output_path, garbage=4, deflate=True)
    finally:
        doc.close()


def stamp_pdf(
    input_path: Path,
    output_path: Path,
    annotations: list[dict[str, Any]],
    stamp_images: dict[str, Path] | None = None,
) -> None:
    """Render studio text annotations and signature/image stamps onto PDF pages."""
    import math

    from PIL import Image

    doc = open_fitz_pdf(input_path)
    images_map = stamp_images or {}
    try:
        for item in annotations:
            page_idx = int(item.get("page", 1)) - 1
            if page_idx < 0 or page_idx >= len(doc):
                continue
            page = doc[page_idx]
            rect = page.rect
            x = float(item.get("x", 0.1)) * rect.width
            y = float(item.get("y", 0.1)) * rect.height
            w = float(item.get("width", 0.25)) * rect.width
            h = float(item.get("height", 0.08)) * rect.height
            rotate_deg = float(item.get("rotateDeg", 0.0))
            kind = str(item.get("type", "text"))

            if kind == "image" and (key := str(item.get("imageKey", ""))) in images_map:
                img_path = images_map[key]
                if abs(rotate_deg) > 0.01:
                    with Image.open(img_path) as im:
                        rot_im = im.convert("RGBA").rotate(
                            -rotate_deg, resample=Image.Resampling.BICUBIC, expand=True
                        )
                        buf = io.BytesIO()
                        rot_im.save(buf, format="PNG")
                    rad = math.radians(rotate_deg)
                    bw = abs(w * math.cos(rad)) + abs(h * math.sin(rad))
                    bh = abs(w * math.sin(rad)) + abs(h * math.cos(rad))
                    cx, cy = x + w / 2.0, y + h / 2.0
                    target_rect = fitz.Rect(
                        cx - bw / 2.0, cy - bh / 2.0, cx + bw / 2.0, cy + bh / 2.0
                    )
                    page.insert_image(target_rect, stream=buf.getvalue())
                else:
                    page.insert_image(fitz.Rect(x, y, x + w, y + h), filename=str(img_path))
            elif kind == "text":
                text_val = str(item.get("text", ""))
                font_size = float(item.get("fontSize", 14))
                color_rgb = _hex_to_rgb_unit(str(item.get("colorHex", "#0F172A")))
                pivot = fitz.Point(x + w / 2.0, y + h / 2.0)
                morph = (pivot, fitz.Matrix(-rotate_deg)) if abs(rotate_deg) > 0.01 else None
                page.insert_text(
                    fitz.Point(x, y + font_size),
                    text_val,
                    fontsize=font_size,
                    color=color_rgb,
                    morph=morph,
                )
        doc.save(output_path, garbage=4, deflate=True)
    finally:
        doc.close()


def protect_pdf(input_path: Path, output_path: Path, options: PdfProtectOptions) -> None:
    """Encrypt a PDF with AES-256 and granular permission flags."""
    try:
        with pikepdf.open(input_path) as pdf:
            perms = pikepdf.Permissions(
                print_lowres=options.allow_print,
                print_highres=options.allow_print,
                extract=options.allow_copy,
                modify_annotation=options.allow_modify,
                modify_assembly=options.allow_modify,
                modify_form=options.allow_modify,
                modify_other=options.allow_modify,
            )
            owner_pw = options.owner_password or options.user_password
            pdf.save(
                output_path,
                encryption=pikepdf.Encryption(
                    user=options.user_password,
                    owner=owner_pw,
                    R=6,
                    allow=perms,
                ),
            )
    except pikepdf.PasswordError as exc:
        raise ValidationError(
            "This PDF is already password-protected. Unlock it first before "
            "changing protection settings.",
            error_code="pdf_password_required",
        ) from exc
    except pikepdf.PdfError as exc:
        raise ProcessingError(f"Failed to encrypt PDF: {exc}") from exc


def unlock_pdf(input_path: Path, output_path: Path, password: str) -> None:
    """Decrypt a password-protected PDF using the supplied password."""
    try:
        with pikepdf.open(input_path, password=password) as pdf:
            pdf.save(output_path)
    except pikepdf.PasswordError as exc:
        raise ValidationError("Incorrect PDF password.") from exc
    except pikepdf.PdfError as exc:
        raise ProcessingError(f"Failed to unlock PDF: {exc}") from exc


def pdf_to_images(
    input_path: Path,
    out_dir: Path,
    *,
    fmt: str = "png",
    dpi: int = 150,
    page_range: str = "all",
    upscale_factor: float = 1.0,
    upscale_mode: str = "lanczos_sharp",
) -> list[Path]:
    """Render selected PDF pages into PNG, JPG, or WebP images with optional upscaling."""
    fmt_clean = fmt.lower().strip()
    if fmt_clean not in {"png", "jpg", "jpeg", "webp"}:
        raise ValidationError(f"Unsupported PDF export image format: {fmt}")

    doc = open_fitz_pdf(input_path)
    outputs: list[Path] = []
    try:
        indices = parse_page_ranges(page_range, len(doc))
        scale = dpi / 72.0
        matrix = fitz.Matrix(scale, scale)

        from PIL import Image

        for idx in indices:
            pix = doc[idx].get_pixmap(matrix=matrix, alpha=False)
            pil_img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            if upscale_factor > 1.0:
                pil_img = upscale_pil_image(
                    pil_img,
                    factor=upscale_factor,
                    mode=upscale_mode,
                    sharpen_amount=0.65,
                    max_dim=10000,
                )
            ext = "jpg" if fmt_clean in {"jpg", "jpeg"} else fmt_clean
            dest = out_dir / f"{input_path.stem}_page_{idx + 1}.{ext}"
            pil_format = "JPEG" if ext == "jpg" else ext.upper()
            pil_img.save(dest, format=pil_format, quality=92)
            outputs.append(dest)
        return outputs
    finally:
        doc.close()


def _upscale_pdf_sync(
    input_path: Path,
    output_path: Path,
    options: PdfUpscaleOptions,
) -> CompressionResultMeta:
    from PIL import Image

    orig_bytes = input_path.stat().st_size
    doc = open_fitz_pdf(input_path)
    out = fitz.open()
    try:
        render_dpi = min(400, max(120, options.target_dpi))
        mat = fitz.Matrix(render_dpi / 72.0, render_dpi / 72.0)
        for page in doc:
            pix = page.get_pixmap(matrix=mat, alpha=False)
            pil_img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            hd_img = upscale_pil_image(
                pil_img,
                factor=options.scale_factor,
                mode=options.upscale_mode,
                sharpen_amount=options.sharpen_amount,
                enhance_contrast=options.enhance_contrast,
                max_dim=7500,
            )
            buf = io.BytesIO()
            hd_img.save(buf, format="JPEG", quality=92, optimize=True)
            new_page = out.new_page(width=page.rect.width, height=page.rect.height)
            new_page.insert_image(new_page.rect, stream=buf.getvalue())
        out.save(output_path, garbage=4, deflate=True)
    finally:
        doc.close()
        out.close()

    out_bytes = output_path.stat().st_size
    return CompressionResultMeta(
        original_bytes=orig_bytes,
        output_bytes=out_bytes,
        saved_bytes=max(0, orig_bytes - out_bytes),
        saved_percent=round(max(0, orig_bytes - out_bytes) / orig_bytes * 100.0, 2)
        if orig_bytes > 0
        else 0.0,
        target_reached=None,
        applied_quality=options.target_dpi,
        engine_used=f"pymupdf-opencv-upscaler({options.scale_factor}x)",
    )


async def upscale_pdf(
    input_path: Path,
    output_path: Path,
    options: PdfUpscaleOptions,
) -> CompressionResultMeta:
    """Super-scale raster/scan pages of a PDF cleanly with OpenCV + PyMuPDF."""
    return await asyncio.to_thread(_upscale_pdf_sync, input_path, output_path, options)


def add_page_numbers(
    input_path: Path,
    output_path: Path,
    options: PdfPageNumberOptions,
) -> None:
    """Stamp custom page numbers across all pages of a PDF."""
    doc = open_fitz_pdf(input_path)
    try:
        total = len(doc)
        rgb = _hex_to_rgb_unit(options.color_hex)
        for idx, page in enumerate(doc):
            rect = page.rect
            display_num = options.start_num + idx
            label = options.template.format(page=display_num, total=total + options.start_num - 1)
            margin = options.margin_pt
            if options.position == "bottom-center":
                anchor = fitz.Point(max(margin, rect.width * 0.45), rect.height - margin)
            elif options.position == "bottom-right":
                anchor = fitz.Point(max(margin, rect.width - margin - 70), rect.height - margin)
            elif options.position == "bottom-left":
                anchor = fitz.Point(margin, rect.height - margin)
            else:
                anchor = fitz.Point(
                    max(margin, rect.width - margin - 70),
                    margin + options.font_size,
                )
            page.insert_text(anchor, label, fontsize=options.font_size, color=rgb)
        doc.save(output_path, garbage=4, deflate=True)
    finally:
        doc.close()


def crop_and_nup_pdf(
    input_path: Path,
    output_path: Path,
    options: PdfLayoutOptions,
) -> None:
    """Crop PDF page margins and optionally lay out 2-up or 4-up sheets."""
    doc = open_fitz_pdf(input_path)
    cropped = fitz.open()
    try:
        has_crop = (
            options.crop_left_pt > 0
            or options.crop_right_pt > 0
            or options.crop_top_pt > 0
            or options.crop_bottom_pt > 0
        )
        if has_crop:
            for page in doc:
                rect = page.rect
                cropped_vis = fitz.Rect(
                    rect.x0 + options.crop_left_pt,
                    rect.y0 + options.crop_top_pt,
                    max(rect.x0 + options.crop_left_pt + 20, rect.x1 - options.crop_right_pt),
                    max(rect.y0 + options.crop_top_pt + 20, rect.y1 - options.crop_bottom_pt),
                )
                unrot = cropped_vis * page.derotation_matrix
                mb = page.mediabox
                clamped = fitz.Rect(
                    max(mb.x0, unrot.x0),
                    max(mb.y0, unrot.y0),
                    min(mb.x1, unrot.x1),
                    min(mb.y1, unrot.y1),
                )
                if clamped.width >= 10 and clamped.height >= 10:
                    page.set_cropbox(clamped)
        cropped.insert_pdf(doc)

        if options.nup == 1:
            cropped.save(output_path, garbage=4, deflate=True)
            return

        sheet_dims = {"A4": (595.28, 841.89), "Letter": (612.0, 792.0)}
        sw, sh = sheet_dims.get(options.page_size, sheet_dims["A4"])
        cols, rows = (2, 1) if options.nup == 2 else (2, 2)
        if options.nup == 2:
            sw, sh = sh, sw  # Landscape sheet for crisp 2-up side-by-side

        nup_doc = fitz.open()
        try:
            per_sheet = cols * rows
            total_pages = len(cropped)
            for start in range(0, total_pages, per_sheet):
                sheet = nup_doc.new_page(width=sw, height=sh)
                cell_w = sw / cols
                cell_h = sh / rows
                for slot in range(per_sheet):
                    p_idx = start + slot
                    if p_idx >= total_pages:
                        break
                    col = slot % cols
                    row = slot // cols
                    target = fitz.Rect(
                        col * cell_w + 8,
                        row * cell_h + 8,
                        (col + 1) * cell_w - 8,
                        (row + 1) * cell_h - 8,
                    )
                    sheet.show_pdf_page(target, cropped, p_idx)
            nup_doc.save(output_path, garbage=4, deflate=True)
        finally:
            nup_doc.close()
    finally:
        cropped.close()
        doc.close()


def compare_pdfs(file_a: Path, file_b: Path, max_pages: int = 8) -> dict[str, Any]:
    """Compare two PDFs page-by-page returning text diffs and highlighted visual diffs."""
    from PIL import Image, ImageChops

    doc_a = open_fitz_pdf(file_a)
    doc_b = open_fitz_pdf(file_b)
    try:
        pages_a = len(doc_a)
        pages_b = len(doc_b)
        limit = min(max(pages_a, pages_b), max_pages)
        changed_pages: list[int] = []
        text_diffs: list[dict[str, Any]] = []
        visual_diffs: list[dict[str, Any]] = []
        similarity_scores: list[float] = []

        for idx in range(limit):
            txt_a = doc_a[idx].get_text("text").splitlines() if idx < pages_a else []
            txt_b = doc_b[idx].get_text("text").splitlines() if idx < pages_b else []
            matcher = difflib.SequenceMatcher(None, txt_a, txt_b)
            ratio = round(matcher.ratio() * 100.0, 2)
            similarity_scores.append(ratio)
            diff_lines = list(
                difflib.unified_diff(
                    txt_a,
                    txt_b,
                    fromfile=f"A_page_{idx + 1}",
                    tofile=f"B_page_{idx + 1}",
                    lineterm="",
                )
            )
            if diff_lines:
                changed_pages.append(idx + 1)
                text_diffs.append({"page": idx + 1, "diff": "\n".join(diff_lines[:80])})

            # Render compact PNG overlay highlighting changed pixels in red
            if idx < pages_a and idx < pages_b:
                mat = fitz.Matrix(1.0, 1.0)
                pix_a = doc_a[idx].get_pixmap(matrix=mat, alpha=False)
                pix_b = doc_b[idx].get_pixmap(matrix=mat, alpha=False)
                img_a = Image.frombytes("RGB", (pix_a.width, pix_a.height), pix_a.samples)
                img_b = Image.frombytes("RGB", (pix_b.width, pix_b.height), pix_b.samples)
                if img_a.size != img_b.size:
                    img_b = img_b.resize(img_a.size, Image.Resampling.BILINEAR)
                delta = ImageChops.difference(img_a, img_b).convert("L")
                has_pixel_diff = delta.getbbox() is not None
                if has_pixel_diff and (idx + 1) not in changed_pages:
                    changed_pages.append(idx + 1)
                if has_pixel_diff or idx == 0:
                    overlay = img_b.copy()
                    red_layer = Image.new("RGB", img_b.size, (239, 68, 68))
                    mask = delta.point(lambda px: 160 if px > 12 else 0)
                    overlay.paste(red_layer, mask=mask)
                    buf = io.BytesIO()
                    overlay.save(buf, format="PNG")
                    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
                    visual_diffs.append(
                        {"page": idx + 1, "changed": has_pixel_diff, "image_b64": b64}
                    )

        avg_sim = (
            round(sum(similarity_scores) / len(similarity_scores), 2)
            if similarity_scores
            else 100.0
        )
        return {
            "page_count_a": pages_a,
            "page_count_b": pages_b,
            "changed_pages": sorted(set(changed_pages)),
            "similarity_percent": avg_sim,
            "text_diffs": text_diffs,
            "visual_diffs": visual_diffs,
        }
    finally:
        doc_a.close()
        doc_b.close()


def inspect_pdf_forms(input_path: Path) -> list[dict[str, Any]]:
    """Inspect interactive AcroForm fields across all pages of a PDF."""
    doc = open_fitz_pdf(input_path)
    fields: list[dict[str, Any]] = []
    try:
        for page_idx, page in enumerate(doc, start=1):
            for w in page.widgets() or []:
                fields.append(
                    {
                        "page": page_idx,
                        "name": str(w.field_name or ""),
                        "field_type": str(w.field_type_string or "Text"),
                        "value": str(w.field_value or ""),
                        "options": [str(opt) for opt in (w.choice_values or [])],
                    }
                )
        return fields
    finally:
        doc.close()


def fill_pdf_forms(
    input_path: Path,
    output_path: Path,
    values: dict[str, Any],
    *,
    flatten: bool = False,
) -> int:
    """Populate interactive AcroForm widget values and optionally flatten them."""
    doc = open_fitz_pdf(input_path)
    updated = 0
    try:
        for page in doc:
            for w in list(page.widgets() or []):
                name = str(w.field_name or "")
                if name in values:
                    val = values[name]
                    if isinstance(val, bool):
                        w.field_value = val
                    else:
                        w.field_value = str(val)
                    w.update()
                    updated += 1
                if flatten:
                    page.delete_widget(w)
        doc.save(output_path, garbage=4, deflate=True)
        return updated
    finally:
        doc.close()


_REPOSITION_PAPER_DIMS: dict[str, tuple[float, float]] = {
    "A4": (595.28, 841.89),
    "Letter": (612.0, 792.0),
    "Legal": (612.0, 1008.0),
}


def _resolve_reposition_sheet(
    src_w: float,
    src_h: float,
    rotate_deg: int,
    target_page_size: str,
    orientation: str,
) -> tuple[float, float]:
    swapped = rotate_deg in (90, 270)
    rot_w = src_h if swapped else src_w
    rot_h = src_w if swapped else src_h
    if target_page_size in _REPOSITION_PAPER_DIMS:
        pw, ph = _REPOSITION_PAPER_DIMS[target_page_size]
        base_w, base_h = (pw, ph) if rot_h >= rot_w else (ph, pw)
    else:
        base_w, base_h = rot_w, rot_h

    if orientation == "portrait":
        return (min(base_w, base_h), max(base_w, base_h))
    if orientation == "landscape":
        return (max(base_w, base_h), min(base_w, base_h))
    return (base_w, base_h)


def reposition_pdf(
    input_path: Path,
    output_path: Path,
    options: PdfRepositionOptions,
) -> None:
    """Reposition, align, scale, rotate, and refit PDF page content inside target sheets."""
    src_doc = open_fitz_pdf(input_path)
    out_doc = fitz.open()
    try:
        total = len(src_doc)
        selected = set(parse_page_ranges(options.page_range, total))
        for p_idx in range(total):
            if p_idx not in selected:
                out_doc.insert_pdf(src_doc, from_page=p_idx, to_page=p_idx)
                continue

            src_page = src_doc[p_idx]
            with contextlib.suppress(Exception):
                src_page.wrap_contents()

            src_rect = src_page.rect
            src_w, src_h = max(1.0, float(src_rect.width)), max(1.0, float(src_rect.height))
            out_w, out_h = _resolve_reposition_sheet(
                src_w, src_h, options.rotate_deg, options.target_page_size, options.orientation
            )

            swapped = options.rotate_deg in (90, 270)
            rot_w = src_h if swapped else src_w
            rot_h = src_w if swapped else src_h

            fit_scale = min(out_w / rot_w, out_h / rot_h) * (options.scale_percent / 100.0)
            draw_w = rot_w * fit_scale
            draw_h = rot_h * fit_scale

            page_num = p_idx + 1
            mirrored = options.mirror_even_pages and page_num % 2 == 0
            eff_align: str = options.align
            if mirrored:
                swap_map = {
                    "top-left": "top-right",
                    "top-right": "top-left",
                    "bottom-left": "bottom-right",
                    "bottom-right": "bottom-left",
                }
                eff_align = swap_map.get(eff_align, eff_align)

            if eff_align == "top-left":
                base_x, base_y = 0.0, 0.0
            elif eff_align == "top-right":
                base_x, base_y = out_w - draw_w, 0.0
            elif eff_align == "bottom-left":
                base_x, base_y = 0.0, out_h - draw_h
            elif eff_align == "bottom-right":
                base_x, base_y = out_w - draw_w, out_h - draw_h
            else:
                base_x, base_y = (out_w - draw_w) / 2.0, (out_h - draw_h) / 2.0

            eff_x = -options.offset_x_pt if mirrored else options.offset_x_pt
            dest_rect = fitz.Rect(
                base_x + eff_x,
                base_y + options.offset_y_pt,
                base_x + eff_x + draw_w,
                base_y + options.offset_y_pt + draw_h,
            )
            new_page = out_doc.new_page(width=out_w, height=out_h)
            new_page.show_pdf_page(
                dest_rect,
                src_doc,
                p_idx,
                keep_proportion=True,
                rotate=-options.rotate_deg,
                clip=src_rect,
            )

        out_doc.save(output_path, garbage=4, deflate=True)
    finally:
        out_doc.close()
        src_doc.close()
