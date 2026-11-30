"""Tests for new formats (Archive ZIP, Favicon PWA Pack, EPUB), PDF Power tools, and SSE jobs."""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

import pymupdf as fitz
from fastapi.testclient import TestClient


def test_archive_inspect_pack_and_optimize(
    client: TestClient,
    sample_pdf: Path,
    sample_image_with_exif: Path,
    tmp_path: Path,
) -> None:
    # Pack multiple files to ZIP
    with sample_pdf.open("rb") as f1, sample_image_with_exif.open("rb") as f2:
        pack_res = client.post(
            "/api/v1/archive/pack",
            files=[
                ("files", ("doc.pdf", f1, "application/pdf")),
                ("files", ("pic.jpg", f2, "image/jpeg")),
            ],
        )
    assert pack_res.status_code == 200
    assert pack_res.headers["content-type"] == "application/zip"

    # Inspect ZIP
    inspect_res = client.post(
        "/api/v1/archive/inspect",
        files={"file": ("bundle.zip", pack_res.content, "application/zip")},
    )
    assert inspect_res.status_code == 200
    assert inspect_res.json()["file_count"] == 2

    # Optimize ZIP converting images to WebP and compressing PDF
    opt_res = client.post(
        "/api/v1/archive/optimize",
        files={"file": ("bundle.zip", pack_res.content, "application/zip")},
        data={
            "options_json": json.dumps(
                {"image_quality": 65, "convert_images_to": "webp", "pdf_mode": "strong"}
            )
        },
    )
    assert opt_res.status_code == 200
    opt_zip = tmp_path / "opt.zip"
    opt_zip.write_bytes(opt_res.content)
    with zipfile.ZipFile(opt_zip, "r") as zf:
        names = zf.namelist()
        assert "pic.webp" in names
        assert "doc.pdf" in names


def test_favicon_pwa_pack_generation(
    client: TestClient, sample_image_with_exif: Path, tmp_path: Path
) -> None:
    with sample_image_with_exif.open("rb") as fh:
        res = client.post(
            "/api/v1/favicon/generate",
            files={"file": ("logo.jpg", fh, "image/jpeg")},
            data={
                "options_json": json.dumps(
                    {"app_name": "TestPWA", "short_name": "TPWA", "theme_color": "#2563EB"}
                )
            },
        )
    assert res.status_code == 200
    out_zip = tmp_path / "fav.zip"
    out_zip.write_bytes(res.content)
    with zipfile.ZipFile(out_zip, "r") as zf:
        names = set(zf.namelist())
        assert {
            "favicon.ico",
            "favicon-16x16.png",
            "favicon-32x32.png",
            "apple-touch-icon.png",
            "android-chrome-192x192.png",
            "android-chrome-512x512.png",
            "site.webmanifest",
            "head-tags.html",
        } <= names
        manifest = json.loads(zf.read("site.webmanifest").decode("utf-8"))
        assert manifest["name"] == "TestPWA"


def test_epub_roundtrip_conversion(client: TestClient, tmp_path: Path) -> None:
    md = tmp_path / "book.md"
    md.write_text("# Chapter One\n\nHello EPUB from FormaKnot.\n", encoding="utf-8")

    with md.open("rb") as fh:
        epub_res = client.post(
            "/api/v1/convert/document",
            files={"file": ("book.md", fh, "text/markdown")},
            data={"options_json": json.dumps({"target_format": "epub"})},
        )
    assert epub_res.status_code == 200
    assert len(epub_res.content) > 200

    pdf_res = client.post(
        "/api/v1/convert/document",
        files={"file": ("book.epub", epub_res.content, "application/epub+zip")},
        data={"options_json": json.dumps({"target_format": "pdf"})},
    )
    assert pdf_res.status_code == 200
    doc = fitz.open("pdf", pdf_res.content)
    assert len(doc) >= 1
    doc.close()


def test_pdf_power_features_numbers_layout_compare_forms(
    client: TestClient, sample_pdf: Path, tmp_path: Path
) -> None:
    # Page numbers
    with sample_pdf.open("rb") as fh:
        num_opts = json.dumps({"position": "bottom-center", "template": "{page}/{total}"})
        num_res = client.post(
            "/api/v1/pdf/page-numbers",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": num_opts},
        )
    assert num_res.status_code == 200
    doc_n = fitz.open("pdf", num_res.content)
    assert "1/2" in doc_n[0].get_text()
    doc_n.close()

    # 2-up Layout + Crop
    with sample_pdf.open("rb") as fh:
        nup_res = client.post(
            "/api/v1/pdf/layout",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"crop_left_pt": 10, "nup": 2})},
        )
    assert nup_res.status_code == 200
    doc_nup = fitz.open("pdf", nup_res.content)
    assert len(doc_nup) == 1
    doc_nup.close()

    # Compare two PDFs
    modified_pdf = tmp_path / "modified.pdf"
    doc_mod = fitz.open(sample_pdf)
    doc_mod[0].insert_text(fitz.Point(60, 420), "ADDED_REVISION_LINE", fontsize=14)
    doc_mod.save(modified_pdf)
    doc_mod.close()

    with sample_pdf.open("rb") as fa, modified_pdf.open("rb") as fb:
        cmp_res = client.post(
            "/api/v1/pdf/compare",
            files=[
                ("file_a", ("a.pdf", fa, "application/pdf")),
                ("file_b", ("b.pdf", fb, "application/pdf")),
            ],
        )
    assert cmp_res.status_code == 200
    cmp_body = cmp_res.json()
    assert 1 in cmp_body["changed_pages"]
    assert len(cmp_body["visual_diffs"]) >= 1

    # Interactive AcroForm inspect + fill + flatten
    form_pdf = tmp_path / "acroform.pdf"
    fdoc = fitz.open()
    fpage = fdoc.new_page()
    widget = fitz.Widget()
    widget.field_name = "applicant_name"
    widget.field_type = fitz.PDF_WIDGET_TYPE_TEXT
    widget.rect = fitz.Rect(50, 50, 250, 80)
    widget.field_value = ""
    fpage.add_widget(widget)
    fdoc.save(form_pdf)
    fdoc.close()

    with form_pdf.open("rb") as fh:
        finsp = client.post(
            "/api/v1/pdf/forms/inspect",
            files={"file": ("acroform.pdf", fh, "application/pdf")},
        )
    assert finsp.status_code == 200
    assert finsp.json()["field_count"] == 1

    with form_pdf.open("rb") as fh:
        ffill = client.post(
            "/api/v1/pdf/forms/fill",
            files={"file": ("acroform.pdf", fh, "application/pdf")},
            data={"values_json": json.dumps({"applicant_name": "Taiga"}), "flatten": "true"},
        )
    assert ffill.status_code == 200
    filled_doc = fitz.open("pdf", ffill.content)
    assert len(list(filled_doc[0].widgets() or [])) == 0
    filled_doc.close()


def test_sse_media_job_stream_and_download(client: TestClient, sample_video: Path) -> None:
    with sample_video.open("rb") as fh:
        start_res = client.post(
            "/api/v1/jobs/media",
            files={"file": ("clip.mp4", fh, "video/mp4")},
            data={"options_json": json.dumps({"output_format": "mp3", "audio_bitrate_kbps": 96})},
        )
    assert start_res.status_code == 200
    job_id = start_res.json()["job_id"]

    with client.stream("GET", f"/api/v1/jobs/{job_id}/events") as sse:
        body = "".join(sse.iter_text())
    assert '"status": "done"' in body

    dl = client.get(f"/api/v1/jobs/{job_id}/download")
    assert dl.status_code == 200
    assert len(dl.content) > 500


def test_universal_upscaler_image_pdf_video_audio_archive(
    client: TestClient,
    sample_pdf: Path,
    sample_image_with_exif: Path,
    sample_video: Path,
    tmp_path: Path,
) -> None:
    import io

    from PIL import Image

    # 1. Image 2x OpenCV Lanczos Upscale
    with Image.open(sample_image_with_exif) as orig_im:
        ow, oh = orig_im.size
    with sample_image_with_exif.open("rb") as fh:
        up_img = client.post(
            "/api/v1/image/process",
            files={"file": ("small.jpg", fh, "image/jpeg")},
            data={
                "options_json": json.dumps(
                    {
                        "output_format": "png",
                        "mode": "custom",
                        "upscale_factor": 2.0,
                        "upscale_mode": "lanczos_sharp",
                        "sharpen_amount": 0.7,
                    }
                )
            },
        )
    assert up_img.status_code == 200
    assert up_img.headers["x-engine-used"] == "opencv-upscaler"
    with Image.open(io.BytesIO(up_img.content)) as out_im:
        assert out_im.size == (ow * 2, oh * 2)

    # 2. PDF Scan/HD 2x Upscale + PDF-to-Images 2x Upscale
    with sample_pdf.open("rb") as fh:
        up_pdf = client.post(
            "/api/v1/pdf/upscale",
            files={"file": ("scan.pdf", fh, "application/pdf")},
            data={
                "options_json": json.dumps(
                    {
                        "scale_factor": 2.0,
                        "upscale_mode": "detail_denoise",
                        "target_dpi": 200,
                        "enhance_contrast": True,
                    }
                )
            },
        )
    assert up_pdf.status_code == 200
    assert "pymupdf-opencv-upscaler" in up_pdf.headers["x-engine-used"]
    up_doc = fitz.open("pdf", up_pdf.content)
    assert len(up_doc) >= 1
    up_doc.close()

    with sample_pdf.open("rb") as fh:
        up_p2i = client.post(
            "/api/v1/pdf/to-images",
            files={"file": ("scan.pdf", fh, "application/pdf")},
            data={"fmt": "png", "dpi": "100", "upscale_factor": "2.0", "page_range": "1"},
        )
    assert up_p2i.status_code == 200
    assert up_p2i.headers["content-type"].startswith("image/png")

    # 3. Video 2x FFmpeg Lanczos+Unsharp Upscale & Audio 48kHz Loudness/Clarity Upsampler
    with sample_video.open("rb") as fh:
        up_vid = client.post(
            "/api/v1/media/process",
            files={"file": ("clip.mp4", fh, "video/mp4")},
            data={
                "options_json": json.dumps(
                    {"output_format": "mp4", "upscale_factor": 2.0, "upscale_sharpen": True}
                )
            },
        )
    assert up_vid.status_code == 200
    assert up_vid.headers["x-engine-used"] == "ffmpeg_video_upscaler"

    with sample_video.open("rb") as fh:
        up_aud = client.post(
            "/api/v1/media/process",
            files={"file": ("clip.mp4", fh, "video/mp4")},
            data={
                "options_json": json.dumps(
                    {
                        "output_format": "wav",
                        "audio_sample_rate": 48000,
                        "audio_enhance": True,
                    }
                )
            },
        )
    assert up_aud.status_code == 200
    assert up_aud.headers["x-engine-used"] == "ffmpeg_audio_upsampler"

    # 4. Archive ZIP Nested Image 2x Upscale
    in_zip = tmp_path / "imgs.zip"
    with zipfile.ZipFile(in_zip, "w") as zf:
        zf.write(sample_image_with_exif, arcname="tiny.jpg")
    with in_zip.open("rb") as fh:
        up_zip = client.post(
            "/api/v1/archive/optimize",
            files={"file": ("imgs.zip", fh, "application/zip")},
            data={
                "options_json": json.dumps(
                    {
                        "convert_images_to": "png",
                        "upscale_factor": 2.0,
                        "upscale_mode": "lanczos_sharp",
                    }
                )
            },
        )
    assert up_zip.status_code == 200
    out_zip = tmp_path / "upscaled_imgs.zip"
    out_zip.write_bytes(up_zip.content)
    with zipfile.ZipFile(out_zip, "r") as zf, Image.open(io.BytesIO(zf.read("tiny.png"))) as zimg:
        assert zimg.size == (ow * 2, oh * 2)
