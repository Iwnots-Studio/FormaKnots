"""Shared OpenCV + Pillow image & scan super-resolution upscaling utilities."""

from __future__ import annotations

from typing import Any

import numpy as np
from PIL import Image, ImageFilter, ImageOps


def _compute_target_dims(
    orig_w: int,
    orig_h: int,
    *,
    factor: float,
    target_size: tuple[int, int] | None,
    max_dim: int,
) -> tuple[int, int]:
    if target_size is not None:
        tw, th = target_size
    else:
        tw = max(1, round(orig_w * factor))
        th = max(1, round(orig_h * factor))

    if max(tw, th) > max_dim:
        clamp_scale = max_dim / float(max(tw, th))
        tw = max(1, int(tw * clamp_scale))
        th = max(1, int(th * clamp_scale))
    return tw, th


def _upscale_rgb_opencv(
    rgb: Image.Image,
    tw: int,
    th: int,
    *,
    mode: str,
    sharpen_amount: float,
    enhance_contrast: bool,
) -> Image.Image:
    import cv2

    arr = np.asarray(rgb.convert("RGB"), dtype=np.uint8)
    bgr: Any = cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)

    if mode == "detail_denoise":
        # Smooth compressed blocking/noise before super-sampling
        bgr = cv2.fastNlMeansDenoisingColored(bgr, None, 5, 5, 7, 15)

    if enhance_contrast:
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8))
        l_eq = clahe.apply(l_ch)
        bgr = cv2.cvtColor(cv2.merge([l_eq, a_ch, b_ch]), cv2.COLOR_LAB2BGR)

    interp = cv2.INTER_CUBIC if mode == "detail_denoise" else cv2.INTER_LANCZOS4
    upscaled: Any = cv2.resize(bgr, (tw, th), interpolation=interp)

    if sharpen_amount > 0.0:
        sigma = 1.15 if mode == "detail_denoise" else 1.0
        blurred = cv2.GaussianBlur(upscaled, (0, 0), sigmaX=sigma)
        weight = min(1.8, max(0.0, sharpen_amount))
        upscaled = cv2.addWeighted(upscaled, 1.0 + weight, blurred, -weight, 0)

    out_rgb = cv2.cvtColor(upscaled, cv2.COLOR_BGR2RGB)
    return Image.fromarray(np.asarray(out_rgb, dtype=np.uint8), mode="RGB")


def upscale_pil_image(
    img: Image.Image,
    *,
    factor: float = 2.0,
    mode: str = "lanczos_sharp",
    sharpen_amount: float = 0.65,
    enhance_contrast: bool = False,
    target_size: tuple[int, int] | None = None,
    max_dim: int = 12000,
) -> Image.Image:
    """Upscale a PIL Image cleanly using OpenCV Lanczos/Denoise+CLAHE or nearest pixel art."""
    if factor <= 1.0 and target_size is None and not enhance_contrast:
        return img

    tw, th = _compute_target_dims(
        img.width,
        img.height,
        factor=max(1.0, factor),
        target_size=target_size,
        max_dim=max_dim,
    )

    if mode == "pixel_art":
        return img.resize((tw, th), Image.Resampling.NEAREST)

    has_alpha = img.mode in {"RGBA", "LA"} or (img.mode == "P" and "transparency" in img.info)
    alpha_band = img.convert("RGBA").split()[3] if has_alpha else None

    try:
        rgb_out = _upscale_rgb_opencv(
            img,
            tw,
            th,
            mode=mode,
            sharpen_amount=sharpen_amount,
            enhance_contrast=enhance_contrast,
        )
    except Exception:
        # Fallback cleanly to pure-Pillow Lanczos + UnsharpMask if OpenCV fails
        base = img.convert("RGB")
        if enhance_contrast:
            base = ImageOps.autocontrast(base, cutoff=1)
        rgb_out = base.resize((tw, th), Image.Resampling.LANCZOS)
        if sharpen_amount > 0.0:
            pct = int(min(220, max(20, sharpen_amount * 120)))
            rgb_out = rgb_out.filter(ImageFilter.UnsharpMask(radius=1.2, percent=pct, threshold=2))

    if alpha_band is not None:
        alpha_up = alpha_band.resize((tw, th), Image.Resampling.LANCZOS)
        rgba_out = rgb_out.convert("RGBA")
        rgba_out.putalpha(alpha_up)
        return rgba_out

    return rgb_out
