"""End-to-end tests for workflow pipeline chaining and OCR extraction."""

from __future__ import annotations

import json
from pathlib import Path

import pymupdf as fitz
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw


def test_pipeline_images_to_protected_compressed_pdf(
    client: TestClient, sample_image_with_exif: Path
) -> None:
    steps = [
        {"operation": "images_to_pdf", "params": {"page_size": "A4", "margin_mm": 12}},
        {"operation": "watermark_pdf", "params": {"text": "FORMAKNOT", "opacity": 0.25}},
        {"operation": "compress_pdf", "params": {"mode": "strong"}},
        {"operation": "strip_metadata", "params": {}},
        {"operation": "protect_pdf", "params": {"user_password": "pipe123"}},
    ]
    with sample_image_with_exif.open("rb") as f1, sample_image_with_exif.open("rb") as f2:
        res = client.post(
            "/api/v1/pipeline/execute",
            files=[
                ("files", ("p1.jpg", f1, "image/jpeg")),
                ("files", ("p2.jpg", f2, "image/jpeg")),
            ],
            data={"steps_json": json.dumps(steps)},
        )
    assert res.status_code == 200
    report = json.loads(res.headers["X-Pipeline-Report"])
    assert len(report) == 5

    locked = fitz.open("pdf", res.content)
    assert locked.needs_pass
    assert locked.authenticate("pipe123")
    assert len(locked) == 2
    locked.close()


def test_ocr_extract_on_synthetic_image(client: TestClient, tmp_path: Path) -> None:
    img = Image.new("RGB", (500, 140), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((30, 50), "FORMAKNOT TEST 2026", fill=(0, 0, 0))
    img_path = tmp_path / "ocr_sample.png"
    img.save(img_path)

    with img_path.open("rb") as fh:
        res = client.post(
            "/api/v1/ocr/extract",
            files={"file": ("ocr_sample.png", fh, "image/png")},
            data={"options_json": json.dumps({"language": "eng", "output_format": "txt"})},
        )
    assert res.status_code == 200
    assert res.headers["X-Engine-Used"] in {"tesseract", "rapidocr_onnx"}


def test_extended_pipeline_operations(
    client: TestClient,
    sample_image_with_exif: Path,
    sample_pdf: Path,
    sample_video: Path,
) -> None:
    # Pipeline 1: Image -> remove_background -> convert_image (2x) -> generate_favicon
    steps_img = [
        {
            "operation": "remove_background",
            "params": {"model": "grabcut_fast", "output_format": "png"},
        },
        {"operation": "convert_image", "params": {"output_format": "png", "upscale_factor": 2.0}},
        {"operation": "generate_favicon", "params": {"app_name": "TestApp"}},
    ]
    with sample_image_with_exif.open("rb") as f_img:
        r_img = client.post(
            "/api/v1/pipeline/execute",
            files=[("files", ("logo.jpg", f_img, "image/jpeg"))],
            data={"steps_json": json.dumps(steps_img)},
        )
    assert r_img.status_code == 200
    rep_img = json.loads(r_img.headers["X-Pipeline-Report"])
    assert [step["operation"] for step in rep_img] == [
        "remove_background",
        "convert_image",
        "generate_favicon",
    ]

    # Pipeline 2: organize -> page_numbers -> pdf_layout -> protect -> unlock -> split -> pack
    steps_pdf = [
        {"operation": "organize_pdf", "params": {"rotate_deg": 90, "page_range": "all"}},
        {"operation": "page_numbers_pdf", "params": {"position": "bottom-center"}},
        {"operation": "pdf_layout", "params": {"nup": 2, "page_size": "A4"}},
        {"operation": "protect_pdf", "params": {"user_password": "secret"}},
        {"operation": "unlock_pdf", "params": {"password": "secret"}},
        {"operation": "split_pdf", "params": {"every_n": 1}},
        {"operation": "pack_archive", "params": {"archive_name": "final_docs.zip"}},
    ]
    with sample_pdf.open("rb") as f_pdf:
        r_pdf = client.post(
            "/api/v1/pipeline/execute",
            files=[("files", ("doc.pdf", f_pdf, "application/pdf"))],
            data={"steps_json": json.dumps(steps_pdf)},
        )
    assert r_pdf.status_code == 200
    rep_pdf = json.loads(r_pdf.headers["X-Pipeline-Report"])
    assert len(rep_pdf) == 7
    assert "final_docs.zip" in r_pdf.headers["Content-Disposition"]

    # Pipeline 3: Video -> process_media (audio mp3 extract/enhance)
    with sample_video.open("rb") as f_vid:
        r_med = client.post(
            "/api/v1/pipeline/execute",
            files=[("files", ("clip.mp4", f_vid, "video/mp4"))],
            data={
                "steps_json": json.dumps(
                    [
                        {
                            "operation": "process_media",
                            "params": {
                                "output_format": "mp3",
                                "audio_sample_rate": 48000,
                                "audio_enhance": True,
                            },
                        }
                    ]
                )
            },
        )
    assert r_med.status_code == 200
    assert json.loads(r_med.headers["X-Pipeline-Report"])[0]["operation"] == "process_media"

    # Pipeline 4: OCR Extract -> Convert Document (PDF -> DOCX)
    with sample_pdf.open("rb") as f_pdf2:
        r_doc = client.post(
            "/api/v1/pipeline/execute",
            files=[("files", ("scan.pdf", f_pdf2, "application/pdf"))],
            data={
                "steps_json": json.dumps(
                    [
                        {
                            "operation": "ocr_extract",
                            "params": {"language": "eng", "output_format": "searchable_pdf"},
                        },
                        {
                            "operation": "convert_document",
                            "params": {"target_format": "docx"},
                        },
                    ]
                )
            },
        )
    assert r_doc.status_code == 200
    rep_doc = json.loads(r_doc.headers["X-Pipeline-Report"])
    assert [s["operation"] for s in rep_doc] == ["ocr_extract", "convert_document"]
