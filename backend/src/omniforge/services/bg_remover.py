"""AI neural (rembg ONNX) & offline OpenCV GrabCut image background removal service."""

from __future__ import annotations

import asyncio
import io
from functools import lru_cache
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageFilter, ImageOps

from omniforge.exceptions import ProcessingError, ValidationError
from omniforge.schemas import CompressionResultMeta, ImageBgRefineOptions, ImageBgRemoveOptions
from omniforge.services.image_service import _encode_image_bytes

try:
    import pillow_heif

    pillow_heif.register_heif_opener()
    if hasattr(pillow_heif, "register_avif_opener"):
        pillow_heif.register_avif_opener()
except ImportError:
    pass


def _hex_to_rgb(color_hex: str) -> tuple[int, int, int]:
    cleaned = color_hex.lstrip("#")
    return (
        int(cleaned[0:2], 16),
        int(cleaned[2:4], 16),
        int(cleaned[4:6], 16),
    )


@lru_cache(maxsize=4)
def _get_rembg_session(model_name: str) -> Any:
    """Create and cache a rembg ONNX session per model name."""
    from rembg import new_session

    return new_session(model_name)


def _grabcut_remove_bg(img: Image.Image) -> Image.Image:
    """Deterministic offline OpenCV GrabCut + border contrast foreground cutout."""
    rgb = np.array(img.convert("RGB"))
    h, w = rgb.shape[:2]
    if h < 8 or w < 8:
        return img.convert("RGBA")

    # Estimate border background color median and highlight distant foreground regions
    border = np.concatenate([rgb[0, :], rgb[-1, :], rgb[:, 0], rgb[:, -1]], axis=0)
    bg_median = np.median(border, axis=0)
    color_dist = np.linalg.norm(rgb.astype(np.float32) - bg_median.astype(np.float32), axis=2)

    mask = np.zeros((h, w), np.uint8)
    mask[:, :] = cv2.GC_PR_BGD

    margin_y = max(2, int(h * 0.08))
    margin_x = max(2, int(w * 0.08))
    mask[:margin_y, :] = cv2.GC_BGD
    mask[-margin_y:, :] = cv2.GC_BGD
    mask[:, :margin_x] = cv2.GC_BGD
    mask[:, -margin_x:] = cv2.GC_BGD

    # Mark high-contrast inner pixels or centered region as probable/definite foreground
    inner_slice = mask[margin_y : h - margin_y, margin_x : w - margin_x]
    inner_dist = color_dist[margin_y : h - margin_y, margin_x : w - margin_x]
    if np.any(inner_dist > 28.0):
        inner_slice[inner_dist > 28.0] = cv2.GC_FGD
    else:
        cy0, cy1 = max(margin_y, int(h * 0.25)), min(h - margin_y, int(h * 0.75))
        cx0, cx1 = max(margin_x, int(w * 0.25)), min(w - margin_x, int(w * 0.75))
        mask[cy0:cy1, cx0:cx1] = cv2.GC_PR_FGD

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    try:
        cv2.grabCut(
            rgb,
            mask,
            (margin_x, margin_y, max(2, w - 2 * margin_x), max(2, h - 2 * margin_y)),
            bgd_model,
            fgd_model,
            3,
            cv2.GC_INIT_WITH_MASK,
        )
        alpha = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    except Exception:
        alpha = np.where(color_dist > 28.0, 255, 0).astype(np.uint8)

    rgba = np.dstack([rgb, alpha])
    return Image.fromarray(rgba, mode="RGBA")


def _rembg_cutout(img: Image.Image, model_name: str, alpha_matting: bool) -> Image.Image:
    from rembg import remove

    session = _get_rembg_session(model_name)
    buf = io.BytesIO()
    img.convert("RGBA").save(buf, format="PNG")
    result_bytes = remove(
        buf.getvalue(),
        session=session,
        alpha_matting=alpha_matting,
        alpha_matting_foreground_threshold=240,
        alpha_matting_background_threshold=15,
        alpha_matting_erode_size=8,
    )
    return Image.open(io.BytesIO(result_bytes)).convert("RGBA")


def _apply_feather_and_bg(
    original_rgb: Image.Image,
    cutout_rgba: Image.Image,
    options: ImageBgRemoveOptions | ImageBgRefineOptions,
) -> Image.Image:
    working = cutout_rgba.copy()
    if options.feather_px > 0:
        r, g, b, alpha = working.split()
        soft_alpha = alpha.filter(ImageFilter.GaussianBlur(radius=float(options.feather_px)))
        working = Image.merge("RGBA", (r, g, b, soft_alpha))

    if options.bg_mode == "solid":
        backdrop = Image.new("RGBA", working.size, (*_hex_to_rgb(options.bg_color_hex), 255))
        backdrop.paste(working, mask=working.split()[3])
        return backdrop.convert("RGB" if options.output_format == "jpg" else "RGBA")

    if options.bg_mode == "blur":
        blurred = original_rgb.convert("RGBA").filter(
            ImageFilter.GaussianBlur(radius=float(options.bg_blur_radius))
        )
        blurred.paste(working, mask=working.split()[3])
        return blurred.convert("RGB" if options.output_format == "jpg" else "RGBA")

    return working


def _encode_bg_output(
    src_img: Image.Image,
    cutout_rgba: Image.Image,
    output_path: Path,
    original_bytes: int,
    options: ImageBgRemoveOptions | ImageBgRefineOptions,
    engine_used: str,
) -> CompressionResultMeta:
    final_img = _apply_feather_and_bg(src_img, cutout_rgba, options)
    encoded = _encode_image_bytes(
        final_img,
        options.output_format,
        quality=95,
        strip_exif=True,
        dpi=None,
    )
    output_path.write_bytes(encoded)
    out_bytes = len(encoded)
    saved = max(0, original_bytes - out_bytes)
    pct = round((saved / original_bytes) * 100.0, 2) if original_bytes > 0 else 0.0
    return CompressionResultMeta(
        original_bytes=original_bytes,
        output_bytes=out_bytes,
        saved_bytes=saved,
        saved_percent=pct,
        target_reached=None,
        applied_quality=95,
        engine_used=engine_used,
    )


def _load_alpha_array(path: Path, size: tuple[int, int]) -> Any:
    """Load an uploaded mask/cutout PNG as a normalized uint8 mask array matching (W, H)."""
    mask_img: Image.Image = Image.open(path)
    if mask_img.size != size:
        mask_img = mask_img.resize(size, Image.Resampling.BILINEAR)
    if mask_img.mode in {"RGBA", "LA", "PA"}:
        alpha = mask_img.convert("RGBA").getchannel("A")
        arr = np.array(alpha, dtype=np.uint8)
        # If alpha is completely opaque everywhere, fall back to luminance values
        if int(arr.min()) >= 250 and int(arr.max()) == 255:
            return np.array(mask_img.convert("L"), dtype=np.uint8)
        return arr
    return np.array(mask_img.convert("L"), dtype=np.uint8)


def _remove_background_sync(
    input_path: Path,
    output_path: Path,
    options: ImageBgRemoveOptions,
) -> CompressionResultMeta:
    original_bytes = input_path.stat().st_size
    try:
        opened: Image.Image = Image.open(input_path)
        src_img: Image.Image = ImageOps.exif_transpose(opened)
    except Exception as exc:
        raise ProcessingError(f"Unable to read image {input_path.name}: {exc}") from exc

    if options.output_format not in {"png", "webp", "jpg"}:
        raise ValidationError(
            f"Unsupported background remover output format: {options.output_format}"
        )

    cutout: Image.Image
    engine_used = "opencv-grabcut"
    if options.model == "grabcut_fast":
        cutout = _grabcut_remove_bg(src_img)
        engine_used = "opencv-grabcut-fast"
    else:
        target_model = "u2netp" if options.model == "auto" else options.model
        try:
            cutout = _rembg_cutout(src_img, target_model, options.alpha_matting)
            engine_used = f"rembg-{target_model}"
        except Exception:
            # Fallback if neural weights cannot download offline or fail on exotic images
            cutout = _grabcut_remove_bg(src_img)
            engine_used = "opencv-grabcut-fallback"

    return _encode_bg_output(src_img, cutout, output_path, original_bytes, options, engine_used)


def _refine_background_sync(
    input_path: Path,
    mask_path: Path,
    output_path: Path,
    options: ImageBgRefineOptions,
    keep_mask_path: Path | None = None,
    erase_mask_path: Path | None = None,
) -> CompressionResultMeta:
    original_bytes = input_path.stat().st_size
    try:
        opened: Image.Image = Image.open(input_path)
        src_img: Image.Image = ImageOps.exif_transpose(opened)
    except Exception as exc:
        raise ProcessingError(f"Unable to read image {input_path.name}: {exc}") from exc

    if options.output_format not in {"png", "webp", "jpg"}:
        raise ValidationError(
            f"Unsupported background refine output format: {options.output_format}"
        )

    w, h = src_img.size
    try:
        base_alpha = _load_alpha_array(mask_path, (w, h))
        keep_arr = _load_alpha_array(keep_mask_path, (w, h)) if keep_mask_path else None
        erase_arr = _load_alpha_array(erase_mask_path, (w, h)) if erase_mask_path else None
    except Exception as exc:
        raise ValidationError(f"Unable to read refinement mask: {exc}") from exc

    alpha_out = base_alpha.copy()
    engine_used = "mask-refined"

    if options.mode == "grabcut_snap":
        rgb = np.array(src_img.convert("RGB"))
        gc_mask = np.where(base_alpha >= 128, cv2.GC_PR_FGD, cv2.GC_PR_BGD).astype(np.uint8)
        gc_mask[base_alpha >= 235] = cv2.GC_PR_FGD
        gc_mask[base_alpha <= 20] = cv2.GC_PR_BGD
        if keep_arr is not None:
            gc_mask[keep_arr > 128] = cv2.GC_FGD
        if erase_arr is not None:
            gc_mask[erase_arr > 128] = cv2.GC_BGD

        has_fg = bool(np.any((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD)))
        has_bg = bool(np.any((gc_mask == cv2.GC_BGD) | (gc_mask == cv2.GC_PR_BGD)))
        if has_fg and has_bg and w >= 8 and h >= 8:
            bgd_model = np.zeros((1, 65), np.float64)
            fgd_model = np.zeros((1, 65), np.float64)
            try:
                cv2.grabCut(
                    rgb,
                    gc_mask,
                    (0, 0, w, h),
                    bgd_model,
                    fgd_model,
                    3,
                    cv2.GC_INIT_WITH_MASK,
                )
                alpha_out = np.where(
                    (gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD), 255, 0
                ).astype(np.uint8)
                engine_used = "opencv-grabcut-refined"
            except Exception:
                engine_used = "mask-refined"

    if keep_arr is not None:
        alpha_out = np.maximum(alpha_out, np.where(keep_arr > 128, 255, 0).astype(np.uint8))
    if erase_arr is not None:
        alpha_out = np.where(erase_arr > 128, 0, alpha_out).astype(np.uint8)

    rgba = np.dstack([np.array(src_img.convert("RGB")), alpha_out])
    cutout_rgba = Image.fromarray(rgba, mode="RGBA")
    return _encode_bg_output(
        src_img, cutout_rgba, output_path, original_bytes, options, engine_used
    )


async def remove_background(
    input_path: Path,
    output_path: Path,
    options: ImageBgRemoveOptions,
) -> CompressionResultMeta:
    """Remove or replace image background asynchronously using AI neural or GrabCut engines."""
    return await asyncio.to_thread(_remove_background_sync, input_path, output_path, options)


async def refine_background(
    input_path: Path,
    mask_path: Path,
    output_path: Path,
    options: ImageBgRefineOptions,
    keep_mask_path: Path | None = None,
    erase_mask_path: Path | None = None,
) -> CompressionResultMeta:
    """Refine a background-removed mask with user restore/erase regions or GrabCut snapping."""
    return await asyncio.to_thread(
        _refine_background_sync,
        input_path,
        mask_path,
        output_path,
        options,
        keep_mask_path,
        erase_mask_path,
    )
