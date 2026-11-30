"""Unit and API tests for PDF compression, organization, redaction, and security."""

from __future__ import annotations

import json
from pathlib import Path

import pymupdf as fitz
from fastapi.testclient import TestClient


def test_pdf_compress_target_size_and_custom(client: TestClient, sample_pdf: Path) -> None:
    orig_size = sample_pdf.stat().st_size
    target = max(4096, orig_size // 2)
    with sample_pdf.open("rb") as fh:
        res = client.post(
            "/api/v1/pdf/compress",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"mode": "target_size", "target_bytes": target})},
        )
    assert res.status_code == 200
    assert res.headers["X-Target-Reached"] in {"true", "false"}
    assert len(res.content) <= orig_size

    with sample_pdf.open("rb") as fh:
        custom_res = client.post(
            "/api/v1/pdf/compress",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={
                "options_json": json.dumps(
                    {
                        "mode": "custom",
                        "dpi": 96,
                        "image_quality": 45,
                        "grayscale": True,
                        "strip_metadata": True,
                    }
                )
            },
        )
    assert custom_res.status_code == 200
    assert len(custom_res.content) > 0


def test_pdf_merge_split_and_organize(client: TestClient, sample_pdf: Path) -> None:
    with sample_pdf.open("rb") as f1, sample_pdf.open("rb") as f2:
        merged = client.post(
            "/api/v1/pdf/merge",
            files=[
                ("files", ("a.pdf", f1, "application/pdf")),
                ("files", ("b.pdf", f2, "application/pdf")),
            ],
        )
    assert merged.status_code == 200
    doc = fitz.open("pdf", merged.content)
    assert len(doc) == 4
    doc.close()

    with sample_pdf.open("rb") as fh:
        split_res = client.post(
            "/api/v1/pdf/split",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"page_range": "2"},
        )
    assert split_res.status_code == 200
    split_doc = fitz.open("pdf", split_res.content)
    assert len(split_doc) == 1
    assert "Page Two" in split_doc[0].get_text()
    split_doc.close()

    with sample_pdf.open("rb") as fh:
        org_res = client.post(
            "/api/v1/pdf/organize",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"page_order_json": "[2, 1]", "rotations_json": '{"2": 90}'},
        )
    assert org_res.status_code == 200
    org_doc = fitz.open("pdf", org_res.content)
    assert len(org_doc) == 2
    assert "Page Two" in org_doc[0].get_text()
    assert org_doc[0].rotation == 90
    org_doc.close()


def test_pdf_watermark_redact_and_protect_unlock(client: TestClient, sample_pdf: Path) -> None:
    with sample_pdf.open("rb") as fh:
        wm_res = client.post(
            "/api/v1/pdf/watermark",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={
                "options_json": json.dumps(
                    {
                        "text": "DRAFT",
                        "opacity": 0.3,
                        "angle": 0,
                        "font_size": 36,
                        "position": "center",
                    }
                )
            },
        )
    assert wm_res.status_code == 200

    # Studio redaction permanently strips CONFIDENTIAL_TOKEN from page 1
    with sample_pdf.open("rb") as fh:
        red_res = client.post(
            "/api/v1/pdf/studio-export",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={
                "redactions_json": json.dumps(
                    [{"page": 1, "x": 0.0, "y": 0.0, "width": 1.0, "height": 0.15}]
                )
            },
        )
    assert red_res.status_code == 200
    red_doc = fitz.open("pdf", red_res.content)
    assert "CONFIDENTIAL_TOKEN" not in red_doc[0].get_text()
    red_doc.close()

    # Protect and unlock cycle
    with sample_pdf.open("rb") as fh:
        prot_res = client.post(
            "/api/v1/pdf/protect",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"user_password": "secret123"})},
        )
    assert prot_res.status_code == 200

    locked_doc = fitz.open("pdf", prot_res.content)
    assert locked_doc.needs_pass
    locked_doc.close()

    # Locked PDF on compress returns clean 400 + pdf_password_required with CORS header
    locked_comp_res = client.post(
        "/api/v1/pdf/compress",
        headers={"Origin": "http://tauri.localhost"},
        files={"file": ("locked.pdf", prot_res.content, "application/pdf")},
        data={"options_json": json.dumps({"mode": "strong"})},
    )
    assert locked_comp_res.status_code == 400
    assert locked_comp_res.json()["error"] == "pdf_password_required"
    assert locked_comp_res.headers.get("access-control-allow-origin") == "http://tauri.localhost"

    unlock_res = client.post(
        "/api/v1/pdf/unlock",
        files={"file": ("locked.pdf", prot_res.content, "application/pdf")},
        data={"password": "secret123"},
    )
    assert unlock_res.status_code == 200
    unlocked_doc = fitz.open("pdf", unlock_res.content)
    assert not unlocked_doc.needs_pass
    unlocked_doc.close()

    # Custom watermark placement & arbitrary rotation angle + rotated studio stamps
    with sample_pdf.open("rb") as fh:
        custom_wm = client.post(
            "/api/v1/pdf/watermark",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={
                "options_json": json.dumps(
                    {
                        "text": "CUSTOM_ANGLED",
                        "opacity": 0.45,
                        "angle": 35,
                        "font_size": 28,
                        "position": "custom",
                        "custom_x": 0.35,
                        "custom_y": 0.65,
                    }
                )
            },
        )
    assert custom_wm.status_code == 200
    wm_doc = fitz.open("pdf", custom_wm.content)
    assert "CUSTOM_ANGLED" in wm_doc[0].get_text()
    wm_doc.close()

    import io

    from PIL import Image

    png_buf = io.BytesIO()
    Image.new("RGBA", (80, 30), (37, 99, 235, 255)).save(png_buf, format="PNG")
    with sample_pdf.open("rb") as fh:
        rot_studio = client.post(
            "/api/v1/pdf/studio-export",
            files=[
                ("file", ("sample.pdf", fh, "application/pdf")),
                ("stamp_files", ("sig.png", png_buf.getvalue(), "image/png")),
            ],
            data={
                "annotations_json": json.dumps(
                    [
                        {
                            "type": "text",
                            "page": 1,
                            "x": 0.2,
                            "y": 0.3,
                            "width": 0.3,
                            "height": 0.08,
                            "text": "ROTATED_STAMP",
                            "fontSize": 18,
                            "colorHex": "#EA580C",
                            "rotateDeg": 30,
                        },
                        {
                            "type": "image",
                            "page": 1,
                            "x": 0.5,
                            "y": 0.5,
                            "width": 0.25,
                            "height": 0.1,
                            "imageKey": "sig.png",
                            "rotateDeg": -45,
                        },
                    ]
                ),
            },
        )
    assert rot_studio.status_code == 200
    rs_doc = fitz.open("pdf", rot_studio.content)
    assert "ROTATED_STAMP" in rs_doc[0].get_text()
    rs_doc.close()


def test_pdf_reposition_shift_scale_mirror_and_rotate(
    client: TestClient, tmp_path: Path
) -> None:
    doc = fitz.open()
    for pno in range(2):
        page = doc.new_page(width=400, height=400)
        page.insert_text((40, 60), f"REPO_MARKER_{pno + 1}", fontsize=18)
    pdf_path = tmp_path / "repo_input.pdf"
    doc.save(pdf_path)
    doc.close()

    with pdf_path.open("rb") as fh:
        res = client.post(
            "/api/v1/pdf/reposition",
            files={"file": ("repo_input.pdf", fh, "application/pdf")},
            data={
                "options_json": json.dumps(
                    {
                        "offset_x_pt": 50.0,
                        "offset_y_pt": 30.0,
                        "scale_percent": 80,
                        "rotate_deg": 0,
                        "target_page_size": "A4",
                        "orientation": "portrait",
                        "align": "center",
                        "mirror_even_pages": True,
                        "page_range": "all",
                    }
                )
            },
        )
    assert res.status_code == 200
    out_doc = fitz.open("pdf", res.content)
    assert len(out_doc) == 2
    assert round(out_doc[0].rect.width) == 595
    assert round(out_doc[0].rect.height) == 842

    # Page 1 shifted right (+50pt) vs Page 2 mirrored left (-50pt)
    p1_boxes = out_doc[0].search_for("REPO_MARKER_1")
    p2_boxes = out_doc[1].search_for("REPO_MARKER_2")
    assert p1_boxes and p2_boxes
    assert p1_boxes[0].x0 > p2_boxes[0].x0 + 60
    out_doc.close()
