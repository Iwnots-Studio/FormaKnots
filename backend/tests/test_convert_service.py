"""Tests for two-way document and structured data conversions."""

from __future__ import annotations

import json
from pathlib import Path

import pymupdf as fitz
from fastapi.testclient import TestClient


def test_office_and_data_conversions(
    client: TestClient,
    sample_pdf: Path,
    sample_docx: Path,
    sample_xlsx: Path,
    sample_json_table: Path,
) -> None:
    # DOCX -> PDF
    with sample_docx.open("rb") as fh:
        res_pdf = client.post(
            "/api/v1/convert/document",
            files={"file": ("report.docx", fh, "application/octet-stream")},
            data={"options_json": json.dumps({"target_format": "pdf", "page_size": "A4"})},
        )
    assert res_pdf.status_code == 200
    doc = fitz.open("pdf", res_pdf.content)
    assert len(doc) >= 1
    doc.close()

    # XLSX -> PDF
    with sample_xlsx.open("rb") as fh:
        res_xpdf = client.post(
            "/api/v1/convert/document",
            files={"file": ("sheet.xlsx", fh, "application/octet-stream")},
            data={"options_json": json.dumps({"target_format": "pdf"})},
        )
    assert res_xpdf.status_code == 200

    # JSON -> CSV -> XLSX
    with sample_json_table.open("rb") as fh:
        res_csv = client.post(
            "/api/v1/convert/document",
            files={"file": ("records.json", fh, "application/json")},
            data={"options_json": json.dumps({"target_format": "csv"})},
        )
    assert res_csv.status_code == 200
    assert "Alpha" in res_csv.text

    # PDF -> DOCX & PDF -> TXT
    with sample_pdf.open("rb") as fh:
        res_docx = client.post(
            "/api/v1/convert/document",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"target_format": "docx"})},
        )
    assert res_docx.status_code == 200
    assert len(res_docx.content) > 1000

    with sample_pdf.open("rb") as fh:
        res_txt = client.post(
            "/api/v1/convert/document",
            files={"file": ("sample.pdf", fh, "application/pdf")},
            data={"options_json": json.dumps({"target_format": "txt"})},
        )
    assert res_txt.status_code == 200
    assert "FormaKnot Page One" in res_txt.text
