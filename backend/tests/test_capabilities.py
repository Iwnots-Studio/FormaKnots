"""Tests for system health and runtime capability auto-detection."""

from fastapi.testclient import TestClient

from omniforge.capabilities import CapabilitiesReport


def test_health_and_capabilities_endpoints(client: TestClient) -> None:
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["status"] == "healthy"

    caps = client.get("/api/v1/capabilities")
    assert caps.status_code == 200
    body = caps.json()
    assert "modes" in body
    assert body["pymupdf"] is True
    assert body["pikepdf"] is True
    assert body["rembg"] is True


def test_capability_mode_resolution() -> None:
    report = CapabilitiesReport(
        ffmpeg="/usr/bin/ffmpeg",
        ffprobe="/usr/bin/ffprobe",
        libreoffice=None,
        ghostscript=None,
        tesseract=None,
        pandoc="/usr/bin/pandoc",
        headless_browser="/usr/bin/chrome",
        pymupdf=True,
        pikepdf=True,
        pdf2docx=True,
        pdfplumber=True,
        pillow=True,
        pillow_heif=True,
        python_docx=True,
        openpyxl=True,
        python_pptx=True,
        mammoth=True,
        rapidocr=True,
    )
    assert report.office_to_pdf_mode == "local_html_chrome_fallback"
    assert report.pdf_compress_mode == "pymupdf_resample"
    assert report.ocr_mode == "rapidocr_onnx"
