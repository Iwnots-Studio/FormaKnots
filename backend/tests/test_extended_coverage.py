"""Additional coverage tests for media presets, office variants, OCR PDF, and validation errors."""

from __future__ import annotations

import io
import json
from pathlib import Path

import pymupdf as fitz
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw


def test_pdf_extra_modes_and_validation_errors(
    client: TestClient, sample_pdf: Path, sample_image_with_exif: Path
) -> None:
    # Basic & strong compression + raster fallback target_size
    with sample_pdf.open("rb") as fh:
        res_basic = client.post(
            "/api/v1/pdf/compress",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"mode": "basic", "flatten": True})},
        )
    assert res_basic.status_code == 200

    with sample_pdf.open("rb") as fh:
        res_tight = client.post(
            "/api/v1/pdf/compress",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"mode": "target_size", "target_bytes": 2048})},
        )
    assert res_tight.status_code == 200

    # Split every_n -> ZIP response
    with sample_pdf.open("rb") as fh:
        res_zip = client.post(
            "/api/v1/pdf/split",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"every_n": "1"},
        )
    assert res_zip.status_code == 200
    assert res_zip.headers["content-type"] == "application/zip"

    # PDF to images (ZIP for 2 pages)
    with sample_pdf.open("rb") as fh:
        res_imgs = client.post(
            "/api/v1/pdf/to-images",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"fmt": "png", "dpi": "96", "page_range": "1-2"},
        )
    assert res_imgs.status_code == 200
    assert res_imgs.headers["content-type"] == "application/zip"

    # Studio export with text + image stamp + page reorder
    stamp_buf = io.BytesIO()
    Image.new("RGBA", (100, 40), color=(37, 99, 235, 255)).save(stamp_buf, format="PNG")
    with sample_pdf.open("rb") as fh:
        res_studio = client.post(
            "/api/v1/pdf/studio-export",
            files=[
                ("file", ("sample.pdf", fh, "application/pdf")),
                ("stamp_files", ("sig.png", stamp_buf.getvalue(), "image/png")),
            ],
            data={
                "page_order_json": "[1, 2]",
                "rotations_json": '{"1": 180}',
                "annotations_json": json.dumps(
                    [
                        {
                            "type": "text",
                            "page": 1,
                            "x": 0.1,
                            "y": 0.2,
                            "text": "Approved",
                            "fontSize": 14,
                            "colorHex": "#2563EB",
                        },
                        {
                            "type": "image",
                            "page": 2,
                            "x": 0.5,
                            "y": 0.7,
                            "width": 0.25,
                            "height": 0.08,
                            "imageKey": "sig.png",
                        },
                    ]
                ),
            },
        )
    assert res_studio.status_code == 200

    # Wrong unlock password triggers 400 validation error
    with sample_pdf.open("rb") as fh:
        prot = client.post(
            "/api/v1/pdf/protect",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"user_password": "right"})},
        )
    bad_unlock = client.post(
        "/api/v1/pdf/unlock",
        files={"file": ("locked.pdf", prot.content, "application/pdf")},
        data={"password": "wrong"},
    )
    assert bad_unlock.status_code == 400
    assert bad_unlock.json()["error"] == "validation_error"

    # Invalid page range triggers 400
    with sample_pdf.open("rb") as fh:
        bad_split = client.post(
            "/api/v1/pdf/split",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"page_range": "99"},
        )
    assert bad_split.status_code == 400


def test_video_target_size_and_office_roundtrips(
    client: TestClient,
    sample_video: Path,
    sample_pdf: Path,
    sample_json_table: Path,
    tmp_path: Path,
) -> None:
    # Video small + target_size + trim
    with sample_video.open("rb") as fh:
        res_vid = client.post(
            "/api/v1/media/process",
            files={"file": ("clip.mp4", fh, "video/mp4")},
            data={
                "options_json": json.dumps(
                    {
                        "output_format": "mp4",
                        "mode": "target_size",
                        "target_bytes": 80000,
                        "resolution": "360p",
                        "trim_start_sec": 0.0,
                        "trim_end_sec": 1.2,
                        "mute_audio": True,
                    }
                )
            },
        )
    assert res_vid.status_code == 200
    assert len(res_vid.content) > 1000

    # PDF -> PPTX & PDF -> XLSX
    with sample_pdf.open("rb") as fh:
        pptx_res = client.post(
            "/api/v1/convert/document",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"target_format": "pptx", "dpi": 96})},
        )
    assert pptx_res.status_code == 200

    with sample_pdf.open("rb") as fh:
        xlsx_res = client.post(
            "/api/v1/convert/document",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"target_format": "xlsx"})},
        )
    assert xlsx_res.status_code == 200

    # Markdown -> HTML & JSON -> XLSX -> PDF
    md_path = tmp_path / "notes.md"
    md_path.write_text("# Heading\n\n- Item A\n- Item B\n", encoding="utf-8")
    with md_path.open("rb") as fh:
        html_res = client.post(
            "/api/v1/convert/document",
            files={"file": ("notes.md", fh, "text/markdown")},
            data={"options_json": json.dumps({"target_format": "html"})},
        )
    assert html_res.status_code == 200
    assert "Heading</h1>" in html_res.text

    with sample_json_table.open("rb") as fh:
        xlsx_from_json = client.post(
            "/api/v1/convert/document",
            files={"file": ("records.json", fh, "application/json")},
            data={"options_json": json.dumps({"target_format": "xlsx"})},
        )
    assert xlsx_from_json.status_code == 200

    # Searchable PDF OCR
    img = Image.new("RGB", (400, 120), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((20, 40), "SEARCHABLE PDF", fill=(0, 0, 0))
    ocr_img = tmp_path / "scan.png"
    img.save(ocr_img)
    with ocr_img.open("rb") as fh:
        spdf_res = client.post(
            "/api/v1/ocr/extract",
            files={"file": ("scan.png", fh, "image/png")},
            data={"options_json": json.dumps({"output_format": "searchable_pdf"})},
        )
    assert spdf_res.status_code == 200
    doc = fitz.open("pdf", spdf_res.content)
    assert len(doc) == 1
    doc.close()
