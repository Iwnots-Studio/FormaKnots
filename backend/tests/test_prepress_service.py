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
