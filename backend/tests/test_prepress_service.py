"""Prepress / hygiene worker operations."""

from __future__ import annotations

import json
from pathlib import Path

import pymupdf as fitz
import pytest
from fastapi.testclient import TestClient

from omniforge.exceptions import ValidationError
from omniforge.schemas import RedactSearchOptions
from omniforge.services.prepress_service import _luhn_ok, redact_search

LINES = [
    "Contact budi.santoso@example.co.id today",
    "Phone 081234567890 after five",
    "NIK 3201234567890123 is private",
    "Card 4111 1111 1111 1111 ends here",
    "Project ALPHA stays secret",
]


def _doc(tmp_path: Path) -> Path:
    doc = fitz.open()
    page = doc.new_page()
    for i, line in enumerate(LINES):
        page.insert_text((50, 80 + i * 30), line, fontsize=12)
    path = tmp_path / "pii.pdf"
    doc.save(path)
    doc.close()
    return path


def _text(path: Path) -> str:
    with fitz.open(path) as doc:
        return "".join(p.get_text() for p in doc)


def test_redaction_removes_text_not_just_covers_it(tmp_path: Path) -> None:
    out = tmp_path / "out.pdf"
    n = redact_search(_doc(tmp_path), out, RedactSearchOptions(terms=["ALPHA"], presets=["emails", "phones", "idnums", "cards"]))
    text = _text(out)
    for secret in ["budi.santoso@example.co.id", "081234567890", "3201234567890123", "4111 1111 1111 1111", "ALPHA"]:
        assert secret not in text, secret
    assert "Contact" in text and "stays secret" in text
    assert n >= 5


def test_presets_off_leave_text_alone(tmp_path: Path) -> None:
    out = tmp_path / "out.pdf"
    redact_search(_doc(tmp_path), out, RedactSearchOptions(terms=["ALPHA"]))
    text = _text(out)
    assert "081234567890" in text and "ALPHA" not in text


def test_luhn_and_empty_request() -> None:
    assert _luhn_ok("4111 1111 1111 1111")
    assert not _luhn_ok("4111 1111 1111 1112")
    with pytest.raises(ValidationError):
        redact_search(Path("unused.pdf"), Path("unused_out.pdf"), RedactSearchOptions())


def test_endpoint_redacts_and_validates(client: TestClient, tmp_path: Path) -> None:
    src = _doc(tmp_path).read_bytes()
    r = client.post(
        "/api/v1/pdf/redact-search",
        files={"file": ("pii.pdf", src, "application/pdf")},
        data={"options_json": json.dumps({"presets": ["emails"]})},
    )
    assert r.status_code == 200, r.text
    assert int(r.headers["X-FormaKnot-Redactions"]) == 1
    bad = client.post(
        "/api/v1/pdf/redact-search",
        files={"file": ("pii.pdf", src, "application/pdf")},
        data={"options_json": json.dumps({"presets": ["passwords"]})},
    )
    assert 400 <= bad.status_code < 500


def _print_doc(tmp_path: Path) -> Path:
    doc = fitz.open()
    page = doc.new_page(width=200, height=200)
    page.draw_line((10, 10), (190, 10), width=0.05)  # hairline
    page.draw_line((10, 30), (190, 30), width=1.0)
    pix = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 40, 40), False)
    pix.clear_with(200)
    page.insert_image(fitz.Rect(20, 60, 180, 180), pixmap=pix)  # 40 px over ~2.2 in -> ~18 ppi
    page.insert_text((20, 50), "Hello", fontname="helv")
    path = tmp_path / "print.pdf"
    doc.save(path)
    doc.close()
    return path


def test_preflight_flags_bleed_low_ppi_hairlines_and_fonts(tmp_path: Path) -> None:
    from omniforge.schemas import PreflightOptions
    from omniforge.services.prepress_service import preflight_report

    rep = preflight_report(_print_doc(tmp_path), PreflightOptions())
    msgs = " | ".join(i["message"] for i in rep["issues"])
    assert "Bleed is 0.0 mm" in msgs
    assert "ppi" in msgs and rep["pages"][0]["min_ppi"] < 30
    assert rep["pages"][0]["hairlines"] == 1
    assert any(not f["embedded"] for f in rep["fonts"])  # base-14 Helvetica is not embedded


def test_fix_hairlines_raises_thin_strokes(tmp_path: Path) -> None:
    from omniforge.services.prepress_service import fix_hairlines

    out = tmp_path / "fixed.pdf"
    assert fix_hairlines(_print_doc(tmp_path), out, 0.25) == 1
    with fitz.open(out) as doc:
        widths = sorted(round(d["width"], 2) for d in doc[0].get_drawings() if d.get("width") is not None)
    assert widths[0] >= 0.25


def test_preflight_and_hairline_endpoints(client: TestClient, tmp_path: Path) -> None:
    src = _print_doc(tmp_path).read_bytes()
    r = client.post("/api/v1/pdf/preflight", files={"file": ("p.pdf", src, "application/pdf")}, data={"options_json": "{}"})
    assert r.status_code == 200 and r.json()["engine"] == "worker"
    r = client.post("/api/v1/pdf/fix-hairlines", files={"file": ("p.pdf", src, "application/pdf")}, data={"options_json": json.dumps({"min_pt": 0.3})})
    assert r.status_code == 200 and r.headers["X-FormaKnot-Lines-Fixed"] == "1"


def test_grayscale_reports_missing_ghostscript(client: TestClient, tmp_path: Path) -> None:
    from omniforge.capabilities import detect_capabilities

    if detect_capabilities().ghostscript:
        pytest.skip("Ghostscript present: conversion path covered elsewhere")
    src = _print_doc(tmp_path).read_bytes()
    r = client.post("/api/v1/pdf/grayscale", files={"file": ("p.pdf", src, "application/pdf")})
    assert r.status_code == 501
