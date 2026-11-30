"""Image format conversion, resizing, compression, and PDF compilation service."""

from __future__ import annotations

import asyncio
import io
from pathlib import Path

from PIL import Image, ImageOps

from omniforge.exceptions import ProcessingError, ValidationError
from omniforge.schemas import CompressionResultMeta, ImageProcessOptions
from omniforge.services.upscaler import upscale_pil_image
from omniforge.utils.target_size import find_best_under_target

try:
    import pillow_heif

    pillow_heif.register_heif_opener()
    if hasattr(pillow_heif, "register_avif_opener"):
        pillow_heif.register_avif_opener()
except ImportError:
    pass

_PILLOW_FORMAT_MAP: dict[str, str] = {
    "jpg": "JPEG",
    "jpeg": "JPEG",
    "png": "PNG",
    "webp": "WEBP",
    "avif": "AVIF",
    "gif": "GIF",
    "bmp": "BMP",
    "tiff": "TIFF",
    "ico": "ICO",
}


def _prepare_image(input_path: Path, options: ImageProcessOptions) -> Image.Image:
    """Open, auto-orient, rotate, and resize an image according to options."""
    try:
        opened: Image.Image = Image.open(input_path)
        img: Image.Image = ImageOps.exif_transpose(opened)
    except Exception as exc:
        raise ProcessingError(f"Unable to read image {input_path.name}: {exc}") from exc

    if options.rotate_deg:
        img = img.rotate(-options.rotate_deg, expand=True)

    if options.upscale_factor > 1.0:
        img = upscale_pil_image(
            img,
            factor=options.upscale_factor,
            mode=options.upscale_mode,
            sharpen_amount=options.sharpen_amount,
        )

    if options.width or options.height:
        orig_w, orig_h = img.size
        if options.keep_aspect_ratio:
            target_w = options.width or int(orig_w * (options.height or orig_h) / orig_h)
            target_h = options.height or int(orig_h * (options.width or orig_w) / orig_w)
            if target_w > orig_w or target_h > orig_h:
                img = upscale_pil_image(
                    img,
                    target_size=(max(1, target_w), max(1, target_h)),
                    mode=options.upscale_mode,
                    sharpen_amount=options.sharpen_amount,
                )
            else:
                img.thumbnail((max(1, target_w), max(1, target_h)), Image.Resampling.LANCZOS)
        else:
            target_w = options.width or orig_w
            target_h = options.height or orig_h
            if target_w > orig_w or target_h > orig_h:
                img = upscale_pil_image(
                    img,
                    target_size=(max(1, target_w), max(1, target_h)),
                    mode=options.upscale_mode,
                    sharpen_amount=options.sharpen_amount,
                )
            else:
                img = img.resize((max(1, target_w), max(1, target_h)), Image.Resampling.LANCZOS)

    return img


def _encode_image_bytes(
    img: Image.Image,
    fmt_key: str,
    *,
    quality: int,
    strip_exif: bool,
    dpi: int | None,
) -> bytes:
    """Encode a PIL Image to bytes in the target format."""
    pil_fmt = _PILLOW_FORMAT_MAP.get(fmt_key)
    if not pil_fmt:
        raise ValidationError(f"Unsupported output image format: {fmt_key}")

    working = img
    if pil_fmt in {"JPEG", "BMP"} and working.mode not in {"RGB", "L"}:
        background = Image.new("RGB", working.size, (255, 255, 255))
        if working.mode in {"RGBA", "LA", "P"}:
            rgba = working.convert("RGBA")
            background.paste(rgba, mask=rgba.split()[3])
            working = background
        else:
            working = working.convert("RGB")
    elif pil_fmt == "ICO":
        working = working.convert("RGBA")

    save_kwargs: dict[str, object] = {}
    if pil_fmt in {"JPEG", "WEBP", "AVIF"}:
        save_kwargs["quality"] = max(1, min(100, quality))
    if pil_fmt in {"JPEG", "PNG", "WEBP"}:
        save_kwargs["optimize"] = True
    if pil_fmt == "PNG":
        # Map quality 1..100 inversely to zlib compression level 9..1
        save_kwargs["compress_level"] = max(1, min(9, round(9 - (quality / 100.0) * 8)))
    if dpi:
        save_kwargs["dpi"] = (dpi, dpi)
    if not strip_exif and "exif" in img.info and pil_fmt in {"JPEG", "WEBP", "TIFF"}:
        save_kwargs["exif"] = img.info["exif"]

    buf = io.BytesIO()
    try:
        working.save(buf, format=pil_fmt, **save_kwargs)
    except Exception as exc:
        raise ProcessingError(f"Failed encoding image as {pil_fmt}: {exc}") from exc
    return buf.getvalue()


def _process_image_sync(
    input_path: Path,
    output_path: Path,
    options: ImageProcessOptions,
) -> CompressionResultMeta:
    original_bytes = input_path.stat().st_size
    img = _prepare_image(input_path, options)
    fmt_key = options.output_format.lower()
    target_reached: bool | None = None

    if options.mode == "target_size":
        if not options.target_bytes:
            raise ValidationError("target_bytes is required for target_size mode.")
        target = options.target_bytes

        def _render(q: int) -> bytes:
            return _encode_image_bytes(
                img,
                fmt_key,
                quality=q,
                strip_exif=options.strip_exif,
                dpi=options.dpi,
            )

        data, applied_q, target_reached = find_best_under_target(_render, target, 10, 95, 7)

        # If lowest quality still exceeds target on very large dimensions, downscale progressively.
        if not target_reached:
            scale_factor = 0.85
            curr = img.copy()
            for _ in range(5):
                nw = max(64, int(curr.width * scale_factor))
                nh = max(64, int(curr.height * scale_factor))
                scaled = curr.resize((nw, nh), Image.Resampling.LANCZOS)
                cand_data, cand_q, cand_ok = find_best_under_target(
                    lambda q, im=scaled: _encode_image_bytes(  # type: ignore[misc]
                        im,
                        fmt_key,
                        quality=q,
                        strip_exif=options.strip_exif,
                        dpi=options.dpi,
                    ),
                    target,
                    25,
                    85,
                    5,
                )
                if len(cand_data) < len(data):
                    data = cand_data
                    applied_q = cand_q
                    target_reached = cand_ok
                if target_reached:
                    break
                curr = scaled
    else:
        quality = (
            82
            if options.mode == "balanced"
            else 58
            if options.mode == "strong"
            else options.quality
        )
        data = _encode_image_bytes(
            img,
            fmt_key,
            quality=quality,
            strip_exif=options.strip_exif,
            dpi=options.dpi,
        )
        applied_q = quality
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
        applied_quality=applied_q,
        engine_used="opencv-upscaler" if options.upscale_factor > 1.0 else "pillow",
    )


async def process_image(
    input_path: Path,
    output_path: Path,
    options: ImageProcessOptions,
) -> CompressionResultMeta:
    """Convert, resize, and/or compress an image asynchronously."""
    return await asyncio.to_thread(_process_image_sync, input_path, output_path, options)


def images_to_pdf(
    image_paths: list[Path],
    output_path: Path,
    *,
    page_size: str = "A4",
    margin_mm: int = 10,
) -> None:
    """Compile one or more images into a crisp paginated PDF."""
    if not image_paths:
        raise ValidationError("At least one image is required.")

    import pymupdf as fitz

    page_dims = {
        "A4": (595.28, 841.89),
        "Letter": (612.0, 792.0),
        "Legal": (612.0, 1008.0),
    }
    base_w, base_h = page_dims.get(page_size, page_dims["A4"])
    margin_pt = margin_mm * 2.83465

    pdf = fitz.open()
    try:
        for path in image_paths:
            try:
                with Image.open(path) as raw:
                    oriented = ImageOps.exif_transpose(raw).convert("RGB")
                    buf = io.BytesIO()
                    oriented.save(buf, format="JPEG", quality=92)
                    img_bytes = buf.getvalue()
                    iw, ih = oriented.size
            except Exception as exc:
                raise ValidationError(f"Invalid image file {path.name}: {exc}") from exc

            landscape = iw > ih
            pw, ph = (base_h, base_w) if landscape else (base_w, base_h)
            page = pdf.new_page(width=pw, height=ph)
            box = fitz.Rect(margin_pt, margin_pt, pw - margin_pt, ph - margin_pt)
            page.insert_image(box, stream=img_bytes, keep_proportion=True)

        pdf.save(output_path, garbage=4, deflate=True)
    finally:
        pdf.close()
