"""Tests for image conversion, target-size optimization, and images-to-PDF."""

from __future__ import annotations

import json
from pathlib import Path

import pymupdf as fitz
from fastapi.testclient import TestClient


def test_image_convert_target_size_and_pdf(
    client: TestClient, sample_image_with_exif: Path
) -> None:
    orig_bytes = sample_image_with_exif.stat().st_size
    target = max(4096, orig_bytes // 3)
    with sample_image_with_exif.open("rb") as fh:
        res = client.post(
            "/api/v1/image/process",
            files={"file": ("photo.jpg", fh, "image/jpeg")},
            data={
                "options_json": json.dumps(
                    {
                        "output_format": "webp",
                        "mode": "target_size",
                        "target_bytes": target,
                        "width": 400,
                        "strip_exif": True,
                    }
                )
            },
        )
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("image/webp")
    assert len(res.content) <= target
    assert res.headers["X-Target-Reached"] == "true"

    with sample_image_with_exif.open("rb") as fh:
        pdf_res = client.post(
            "/api/v1/image/to-pdf",
            files=[("files", ("photo.jpg", fh, "image/jpeg"))],
            data={"page_size": "A4", "margin_mm": "10"},
        )
    assert pdf_res.status_code == 200
    doc = fitz.open("pdf", pdf_res.content)
    assert len(doc) == 1
    doc.close()


def test_background_remover_transparent_solid_and_blur(
    client: TestClient, tmp_path: Path
) -> None:
    import io

    from PIL import Image, ImageDraw

    img = Image.new("RGB", (140, 140), (245, 245, 245))
    draw = ImageDraw.Draw(img)
    draw.ellipse((35, 35, 105, 105), fill=(30, 90, 210))
    img_path = tmp_path / "subject.png"
    img.save(img_path)

    with img_path.open("rb") as fh:
        res_fast = client.post(
            "/api/v1/image/remove-bg",
            files={"file": ("subject.png", fh, "image/png")},
            data={
                "options_json": json.dumps(
                    {
                        "model": "grabcut_fast",
                        "bg_mode": "transparent",
                        "feather_px": 1,
                        "output_format": "png",
                    }
                )
            },
        )
    assert res_fast.status_code == 200
    assert res_fast.headers["X-Engine-Used"] == "opencv-grabcut-fast"
    out_rgba = Image.open(io.BytesIO(res_fast.content)).convert("RGBA")
    # Corner pixel should be transparent, center should remain opaque
    assert out_rgba.getpixel((2, 2))[3] < 40
    assert out_rgba.getpixel((70, 70))[3] > 200

    with img_path.open("rb") as fh:
        res_ai = client.post(
            "/api/v1/image/remove-bg",
            files={"file": ("subject.png", fh, "image/png")},
            data={
                "options_json": json.dumps(
                    {
                        "model": "u2netp",
                        "bg_mode": "solid",
                        "bg_color_hex": "#DC2626",
                        "output_format": "webp",
                    }
                )
            },
        )
    assert res_ai.status_code == 200
    assert res_ai.headers["content-type"].startswith("image/webp")
    assert res_ai.headers["X-Engine-Used"].startswith(("rembg-", "opencv-grabcut"))

    with img_path.open("rb") as fh:
        res_blur = client.post(
            "/api/v1/image/remove-bg",
            files={"file": ("subject.png", fh, "image/png")},
            data={
                "options_json": json.dumps(
                    {
                        "model": "grabcut_fast",
                        "bg_mode": "blur",
                        "bg_blur_radius": 16,
                        "output_format": "jpg",
                    }
                )
            },
        )
    assert res_blur.status_code == 200
    assert res_blur.headers["content-type"].startswith("image/jpeg")


def test_background_refine_restore_erase_and_grabcut_snap(
    client: TestClient, tmp_path: Path
) -> None:
    import io

    from PIL import Image, ImageDraw

    img = Image.new("RGB", (120, 120), (245, 245, 245))
    draw = ImageDraw.Draw(img)
    draw.rectangle((25, 25, 95, 95), fill=(30, 80, 200))
    img_path = tmp_path / "refine_src.png"
    img.save(img_path)

    # Initial cutout accidentally missed left side (25..45) and kept top-right speck (100..115)
    base_mask = Image.new("L", (120, 120), 0)
    mdraw = ImageDraw.Draw(base_mask)
    mdraw.rectangle((46, 25, 95, 95), fill=255)
    mdraw.rectangle((100, 10, 115, 22), fill=255)
    mask_path = tmp_path / "base_mask.png"
    base_mask.save(mask_path)

    keep_mask = Image.new("L", (120, 120), 0)
    ImageDraw.Draw(keep_mask).rectangle((26, 30, 46, 90), fill=255)
    keep_path = tmp_path / "keep_mask.png"
    keep_mask.save(keep_path)

    erase_mask = Image.new("L", (120, 120), 0)
    ImageDraw.Draw(erase_mask).rectangle((98, 8, 118, 24), fill=255)
    erase_path = tmp_path / "erase_mask.png"
    erase_mask.save(erase_path)

    with (
        img_path.open("rb") as f_src,
        mask_path.open("rb") as f_mask,
        keep_path.open("rb") as f_keep,
        erase_path.open("rb") as f_erase,
    ):
        res_apply = client.post(
            "/api/v1/image/refine-bg",
            files=[
                ("file", ("refine_src.png", f_src, "image/png")),
                ("mask_file", ("base_mask.png", f_mask, "image/png")),
                ("keep_mask_file", ("keep_mask.png", f_keep, "image/png")),
                ("erase_mask_file", ("erase_mask.png", f_erase, "image/png")),
            ],
            data={
                "options_json": json.dumps(
                    {
                        "mode": "apply_mask",
                        "feather_px": 0,
                        "bg_mode": "transparent",
                        "output_format": "png",
                    }
                )
            },
        )
    assert res_apply.status_code == 200
    assert res_apply.headers["X-Engine-Used"] == "mask-refined"
    out_apply = Image.open(io.BytesIO(res_apply.content)).convert("RGBA")
    assert out_apply.getpixel((35, 60))[3] == 255
    assert out_apply.getpixel((108, 15))[3] == 0

    with (
        img_path.open("rb") as f_src,
        mask_path.open("rb") as f_mask,
        keep_path.open("rb") as f_keep,
        erase_path.open("rb") as f_erase,
    ):
        res_snap = client.post(
            "/api/v1/image/refine-bg",
            files=[
                ("file", ("refine_src.png", f_src, "image/png")),
                ("mask_file", ("base_mask.png", f_mask, "image/png")),
                ("keep_mask_file", ("keep_mask.png", f_keep, "image/png")),
                ("erase_mask_file", ("erase_mask.png", f_erase, "image/png")),
            ],
            data={
                "options_json": json.dumps(
                    {
                        "mode": "grabcut_snap",
                        "feather_px": 0,
                        "bg_mode": "solid",
                        "bg_color_hex": "#FFFFFF",
                        "output_format": "png",
                    }
                )
            },
        )
    assert res_snap.status_code == 200
    assert res_snap.headers["X-Engine-Used"] in {"opencv-grabcut-refined", "mask-refined"}
    out_snap = Image.open(io.BytesIO(res_snap.content)).convert("RGB")
    # Restored pixel (35, 60) should keep blue subject; erased corner (108, 15) pure white
    assert out_snap.getpixel((35, 60))[2] > 150
    assert out_snap.getpixel((108, 15)) == (255, 255, 255)
