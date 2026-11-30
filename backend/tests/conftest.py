"""Shared pytest fixtures generating real synthetic PDFs, images, docs, and media."""

from __future__ import annotations

import io
import json
import subprocess
from collections.abc import Iterator
from pathlib import Path

import openpyxl
import pymupdf as fitz
import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from omniforge.capabilities import detect_capabilities
from omniforge.config import get_settings
from omniforge.main import create_app


@pytest.fixture(autouse=True)
def isolated_temp_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Path]:
    """Direct backend temporary storage into pytest's isolated temp directory."""
    monkeypatch.setenv("FORMAKNOT_TEMP_DIR", str(tmp_path / "formaknot_tmp"))
    get_settings.cache_clear()
    yield tmp_path
    get_settings.cache_clear()


@pytest.fixture
def client() -> Iterator[TestClient]:
    """Return FastAPI TestClient with persistent lifespan event loop."""
    with TestClient(create_app()) as c:
        yield c


@pytest.fixture
def sample_pdf(tmp_path: Path) -> Path:
    """Create a 2-page PDF containing text, secret redaction phrase, metadata, and raster image."""
    img = Image.new("RGB", (600, 400), color=(45, 110, 220))
    draw = ImageDraw.Draw(img)
    draw.rectangle([40, 40, 560, 360], fill=(240, 130, 50))
    img_buf = io.BytesIO()
    img.save(img_buf, format="PNG")

    doc = fitz.open()
    doc.set_metadata({"author": "SecretAuthor", "title": "FormaKnot Sample"})
    p1 = doc.new_page(width=595, height=842)
    p1.insert_text(fitz.Point(50, 70), "FormaKnot Page One CONFIDENTIAL_TOKEN", fontsize=16)
    p1.insert_image(fitz.Rect(50, 120, 450, 380), stream=img_buf.getvalue())

    p2 = doc.new_page(width=595, height=842)
    p2.insert_text(fitz.Point(50, 70), "FormaKnot Page Two Summary", fontsize=16)

    dest = tmp_path / "sample.pdf"
    doc.save(dest)
    doc.close()
    return dest


@pytest.fixture
def sample_image_with_exif(tmp_path: Path) -> Path:
    """Create a noisy colorful PNG/JPEG test image embedded with EXIF tags."""
    img = Image.new("RGB", (800, 600), color=(20, 90, 180))
    draw = ImageDraw.Draw(img)
    for step in range(0, 800, 25):
        draw.line([(step, 0), (800 - step, 600)], fill=(250, step % 255, 100), width=4)

    exif = img.getexif()
    exif[0x013B] = "Photographer Hidden Name"
    exif[0x010F] = "OmniCam 9000"

    dest = tmp_path / "photo.jpg"
    img.save(dest, format="JPEG", quality=95, exif=exif.tobytes())
    return dest


@pytest.fixture
def sample_docx(tmp_path: Path) -> Path:
    """Create a valid DOCX file."""
    doc = DocxDocument()
    doc.add_heading("FormaKnot Report", level=1)
    doc.add_paragraph("Automated verification document content.")
    dest = tmp_path / "report.docx"
    doc.save(str(dest))
    return dest


@pytest.fixture
def sample_xlsx(tmp_path: Path) -> Path:
    """Create a valid XLSX spreadsheet."""
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.append(["Name", "Role", "Score"])
    ws.append(["Alice", "Engineer", 98])
    ws.append(["Bob", "Designer", 95])
    dest = tmp_path / "sheet.xlsx"
    wb.save(dest)
    return dest


@pytest.fixture
def sample_json_table(tmp_path: Path) -> Path:
    """Create a structured JSON records file."""
    dest = tmp_path / "records.json"
    dest.write_text(
        json.dumps([{"id": 1, "name": "Alpha"}, {"id": 2, "name": "Beta"}]),
        encoding="utf-8",
    )
    return dest


@pytest.fixture
def sample_video(tmp_path: Path) -> Path:
    """Generate a short 2-second synthetic MP4 video with audio using FFmpeg."""
    caps = detect_capabilities()
    if not caps.ffmpeg:
        pytest.skip("ffmpeg not installed")
    dest = tmp_path / "clip.mp4"
    subprocess.run(
        [
            caps.ffmpeg,
            "-y",
            "-f",
            "lavfi",
            "-i",
            "testsrc=duration=2:size=640x360:rate=24",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=2",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            str(dest),
        ],
        check=True,
        capture_output=True,
    )
    return dest
