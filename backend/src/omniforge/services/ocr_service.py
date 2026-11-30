"""OCR text extraction and Searchable PDF generation (Tesseract + RapidOCR fallback)."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

import pymupdf as fitz
import pytesseract
from docx import Document as DocxDocument
from PIL import Image

from omniforge.capabilities import detect_capabilities
from omniforge.exceptions import CapabilityError
from omniforge.schemas import OcrOptions
from omniforge.services.pdf_service import open_fitz_pdf

_rapidocr_instance: Any = None


def _get_rapidocr() -> Any:
    global _rapidocr_instance
    if _rapidocr_instance is None:
        from rapidocr_onnxruntime import RapidOCR

        _rapidocr_instance = RapidOCR()
    return _rapidocr_instance


def _ocr_page_images(input_path: Path, dpi: int) -> list[tuple[int, int, Path]]:
    ext = input_path.suffix.lower()
    temp_dir = input_path.parent / "_ocr_pages"
    temp_dir.mkdir(exist_ok=True)
    rendered: list[tuple[int, int, Path]] = []

    if ext == ".pdf":
        doc = open_fitz_pdf(input_path)
        try:
            scale = dpi / 72.0
            matrix = fitz.Matrix(scale, scale)
            for idx, page in enumerate(doc):
                pix = page.get_pixmap(matrix=matrix, alpha=False)
                out_img = temp_dir / f"page_{idx + 1}.png"
                pix.save(str(out_img))
                rendered.append((pix.width, pix.height, out_img))
        finally:
            doc.close()
    else:
        with Image.open(input_path) as img:
            rgb = img.convert("RGB")
            out_img = temp_dir / "page_1.png"
            rgb.save(out_img, format="PNG")
            rendered.append((rgb.width, rgb.height, out_img))
    return rendered


def _run_ocr_sync(input_path: Path, output_path: Path, options: OcrOptions) -> str:
    caps = detect_capabilities()
    pages = _ocr_page_images(input_path, options.dpi)
    extracted_pages: list[str] = []

    if caps.tesseract:
        pytesseract.pytesseract.tesseract_cmd = caps.tesseract
        if options.output_format == "searchable_pdf":
            merged = fitz.open()
            try:
                for _, _, img_path in pages:
                    pdf_bytes = pytesseract.image_to_pdf_or_hocr(
                        str(img_path), lang=options.language, extension="pdf"
                    )
                    part = fitz.open("pdf", pdf_bytes)
                    try:
                        merged.insert_pdf(part)
                    finally:
                        part.close()
                merged.save(output_path, garbage=4, deflate=True)
            finally:
                merged.close()
            return "tesseract"

        for _idx, (_, _, img_path) in enumerate(pages, start=1):
            text = str(pytesseract.image_to_string(Image.open(img_path), lang=options.language))
            extracted_pages.append(text.strip())
        engine = "tesseract"

    elif caps.rapidocr:
        ocr = _get_rapidocr()
        if options.output_format == "searchable_pdf":
            pdf = fitz.open()
            try:
                for width, height, img_path in pages:
                    page = pdf.new_page(width=float(width), height=float(height))
                    page.insert_image(page.rect, filename=str(img_path))
                    res, _ = ocr(str(img_path))
                    if res:
                        for box, txt, _score in res:
                            x0 = float(box[0][0])
                            y0 = float(box[3][1])
                            page.insert_text(
                                fitz.Point(x0, y0),
                                str(txt),
                                fontsize=11,
                                render_mode=3,  # Invisible selectable text layer
                            )
                pdf.save(output_path, garbage=4, deflate=True)
            finally:
                pdf.close()
            return "rapidocr_onnx"

        for _, _, img_path in pages:
            res, _ = ocr(str(img_path))
            lines = [str(item[1]) for item in res] if res else []
            extracted_pages.append("\n".join(lines))
        engine = "rapidocr_onnx"
    else:
        raise CapabilityError(
            "No server OCR engine available (install Tesseract OCR or rapidocr-onnxruntime)."
        )

    if options.output_format == "docx":
        doc = DocxDocument()
        for idx, page_txt in enumerate(extracted_pages, start=1):
            if len(extracted_pages) > 1:
                doc.add_heading(f"Page {idx}", level=2)
            for line in page_txt.splitlines():
                doc.add_paragraph(line)
        doc.save(str(output_path))
    elif options.output_format == "md":
        md_blocks = [
            f"## Page {idx}\n\n{txt}" for idx, txt in enumerate(extracted_pages, start=1)
        ]
        output_path.write_text("\n\n".join(md_blocks), encoding="utf-8")
    else:
        output_path.write_text("\n\n".join(extracted_pages), encoding="utf-8")

    return engine


async def run_ocr(
    input_path: Path,
    output_path: Path,
    options: OcrOptions,
) -> str:
    """Run OCR on an image or scanned PDF and write TXT, MD, DOCX, or Searchable PDF."""
    return await asyncio.to_thread(_run_ocr_sync, input_path, output_path, options)
