"""Tests for system health, runtime capability detection, and desktop IPC token auth."""

import pytest
from fastapi.testclient import TestClient

from omniforge.capabilities import CapabilitiesReport
from omniforge.config import get_settings
from omniforge.main import create_app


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


def test_desktop_ipc_token_enforcement(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FORMAKNOT_IPC_TOKEN", "secret-desktop-ipc-token")
    get_settings.cache_clear()
    try:
        with TestClient(create_app()) as secured_client:
            # /health stays open so desktop launcher can probe startup readiness
            assert secured_client.get("/api/v1/health").status_code == 200
            # Missing or wrong token blocked on worker API endpoints
            assert secured_client.get("/api/v1/capabilities").status_code == 401
            assert (
                secured_client.get(
                    "/api/v1/capabilities",
                    headers={"X-FormaKnot-Token": "wrong"},
                ).status_code
                == 401
            )
            # Valid header or query token succeeds
            assert (
                secured_client.get(
                    "/api/v1/capabilities",
                    headers={"X-FormaKnot-Token": "secret-desktop-ipc-token"},
                ).status_code
                == 200
            )
            assert (
                secured_client.get(
                    "/api/v1/capabilities?token=secret-desktop-ipc-token",
                ).status_code
                == 200
            )
    finally:
        get_settings.cache_clear()
