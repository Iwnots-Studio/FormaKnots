"""Runtime capability detection for Docker-primary and local-fallback engines."""

import importlib.util
import shutil
import sys
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path

_COMMON_BINARY_CANDIDATES: dict[str, list[Path]] = {
    "chrome": [
        Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        Path("/usr/bin/google-chrome"),
        Path("/usr/bin/chromium"),
        Path("/usr/bin/chromium-browser"),
    ],
    "pandoc": [
        Path.home() / "AppData" / "Local" / "Pandoc" / "pandoc.exe",
    ],
    "soffice": [
        Path(r"C:\Program Files\LibreOffice\program\soffice.exe"),
        Path("/usr/bin/soffice"),
    ],
}


def _bundled_binary_dirs() -> list[Path]:
    """Return bundled binary directories when running inside a packaged desktop sidecar."""
    dirs: list[Path] = []
    if getattr(sys, "frozen", False):
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            dirs.extend([Path(meipass) / "bin", Path(meipass)])
        exe_dir = Path(sys.executable).resolve().parent
        dirs.extend([exe_dir / "bin", exe_dir])
    return dirs


def find_binary(*names: str, extra_key: str | None = None) -> str | None:
    """Locate an executable binary inside bundled sidecar dirs, PATH, or install paths.

    Args:
        *names: Executable names to resolve via ``shutil.which``.
        extra_key: Optional key into fallback installation path candidates.

    Returns:
        Absolute executable path string if found, otherwise ``None``.
    """
    for base in _bundled_binary_dirs():
        for name in names:
            for ext in ("", ".exe"):
                candidate = base / f"{name}{ext}"
                if candidate.is_file():
                    return str(candidate)
    for name in names:
        resolved = shutil.which(name)
        if resolved:
            return resolved
    if extra_key and extra_key in _COMMON_BINARY_CANDIDATES:
        for candidate in _COMMON_BINARY_CANDIDATES[extra_key]:
            if candidate.exists():
                return str(candidate)
    return None


def has_module(module_name: str) -> bool:
    """Return True if a Python module can be imported in the current environment."""
    return importlib.util.find_spec(module_name) is not None


@dataclass(frozen=True, slots=True)
class CapabilitiesReport:
    """Snapshot of detected native binaries and Python engine packages."""

    ffmpeg: str | None
    ffprobe: str | None
    libreoffice: str | None
    ghostscript: str | None
    tesseract: str | None
    pandoc: str | None
    headless_browser: str | None
    pymupdf: bool
    pikepdf: bool
    pdf2docx: bool
    pdfplumber: bool
    pillow: bool
    pillow_heif: bool
    python_docx: bool
    openpyxl: bool
    python_pptx: bool
    mammoth: bool
    rapidocr: bool
    rembg: bool = False

    @property
    def office_to_pdf_mode(self) -> str:
        """Return active Office-to-PDF engine mode."""
        if self.libreoffice:
            return "libreoffice"
        if self.headless_browser or self.pandoc:
            return "local_html_chrome_fallback"
        return "reportlab_basic_fallback"

    @property
    def pdf_compress_mode(self) -> str:
        """Return active strong PDF compression engine mode."""
        if self.ghostscript:
            return "ghostscript"
        if self.pymupdf:
            return "pymupdf_resample"
        return "pikepdf_lossless"

    @property
    def ocr_mode(self) -> str:
        """Return active server OCR engine mode."""
        if self.tesseract:
            return "tesseract"
        if self.rapidocr:
            return "rapidocr_onnx"
        return "unavailable"

    def to_dict(self) -> dict[str, object]:
        """Serialize capability paths, booleans, and resolved routing modes."""
        data = asdict(self)
        data["modes"] = {
            "office_to_pdf": self.office_to_pdf_mode,
            "pdf_compress": self.pdf_compress_mode,
            "ocr": self.ocr_mode,
            "media": "ffmpeg" if self.ffmpeg else "unavailable",
        }
        return data


@lru_cache(maxsize=1)
def detect_capabilities() -> CapabilitiesReport:
    """Probe the host/container environment for conversion and compression tools."""
    return CapabilitiesReport(
        ffmpeg=find_binary("ffmpeg"),
        ffprobe=find_binary("ffprobe"),
        libreoffice=find_binary("soffice", "libreoffice", extra_key="soffice"),
        ghostscript=find_binary("gs", "gswin64c", "gswin32c"),
        tesseract=find_binary("tesseract"),
        pandoc=find_binary("pandoc", extra_key="pandoc"),
        headless_browser=find_binary(
            "google-chrome", "chromium", "chromium-browser", "msedge", extra_key="chrome"
        ),
        pymupdf=has_module("fitz"),
        pikepdf=has_module("pikepdf"),
        pdf2docx=has_module("pdf2docx"),
        pdfplumber=has_module("pdfplumber"),
        pillow=has_module("PIL"),
        pillow_heif=has_module("pillow_heif"),
        python_docx=has_module("docx"),
        openpyxl=has_module("openpyxl"),
        python_pptx=has_module("pptx"),
        mammoth=has_module("mammoth"),
        rapidocr=has_module("rapidocr_onnxruntime"),
        rembg=has_module("rembg"),
    )
