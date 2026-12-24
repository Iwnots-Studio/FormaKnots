"""Two-way document and structured data conversion service (Docker + local fallback)."""

from __future__ import annotations

import asyncio
import csv
import html
import io
import json
import zipfile
from pathlib import Path
from typing import Any

import mammoth
import markdown as md_lib
import openpyxl
import pdfplumber
import pymupdf as fitz
from bs4 import BeautifulSoup
from docx import Document as DocxDocument
from pdf2docx import Converter as Pdf2DocxConverter
from pptx import Presentation
from pptx.util import Inches
from reportlab.lib.pagesizes import A4, LEGAL, LETTER, landscape
from reportlab.pdfgen import canvas

from omniforge.capabilities import detect_capabilities
from omniforge.exceptions import ProcessingError, ValidationError
from omniforge.schemas import DocumentConvertOptions
from omniforge.services.pdf_form_layout import analyze_form_page, write_form_page
from omniforge.services.pdf_service import open_fitz_pdf, parse_page_ranges
from omniforge.utils.subprocess_runner import run_command


def _build_styled_html(body_html: str, options: DocumentConvertOptions, title: str) -> str:
    size_css = f"{options.page_size} {options.orientation}"
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>{html.escape(title)}</title>
<style>
  @page {{
    size: {size_css};
    margin: {options.margin_mm}mm;
  }}
  body {{
    font-family: 'Segoe UI', Arial, sans-serif;
    color: #0F172A;
    line-height: 1.55;
    font-size: 11pt;
    margin: 0;
  }}
  h1, h2, h3 {{ color: #0F172A; margin-top: 1.1em; }}
  table {{ border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 9.5pt; }}
  th, td {{ border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; }}
  th {{ background-color: #F1F5F9; font-weight: 600; }}
  pre, code {{ background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 4px; }}
  pre {{ padding: 10px; overflow-x: auto; white-space: pre-wrap; word-break: break-word; }}
  .slide {{
    page-break-after: always; border: 1px solid #E2E8F0;
    padding: 20px; border-radius: 8px; margin-bottom: 16px;
  }}
</style>
</head>
<body>
{body_html}
</body>
</html>"""


def _source_to_html_sync(input_path: Path) -> str:
    ext = input_path.suffix.lower()
    if ext == ".docx":
        with input_path.open("rb") as fh:
            res = mammoth.convert_to_html(fh)
            return str(res.value)
    if ext == ".xlsx":
        wb = openpyxl.load_workbook(input_path, data_only=True)
        chunks: list[str] = []
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            chunks.append(f"<h2>{html.escape(sheet_name)}</h2><table>")
            for row_idx, row in enumerate(ws.iter_rows(values_only=True)):
                tag = "th" if row_idx == 0 else "td"
                cells = "".join(
                    f"<{tag}>{html.escape('' if cell is None else str(cell))}</{tag}>"
                    for cell in row
                )
                chunks.append(f"<tr>{cells}</tr>")
            chunks.append("</table>")
        return "\n".join(chunks)
    if ext == ".pptx":
        prs = Presentation(str(input_path))
        slides_html: list[str] = []
        for idx, slide in enumerate(prs.slides, start=1):
            parts = [f"<h3>Slide {idx}</h3>"]
            for shape in slide.shapes:
                if shape.has_text_frame:
                    text = html.escape(shape.text_frame.text).replace("\n", "<br/>")
                    parts.append(f"<p>{text}</p>")
            slides_html.append(f"<section class='slide'>{''.join(parts)}</section>")
        return "\n".join(slides_html) or "<p>(Empty presentation)</p>"
    if ext == ".md":
        raw_md = input_path.read_text(encoding="utf-8", errors="replace")
        return str(md_lib.markdown(raw_md, extensions=["tables", "fenced_code"]))
    if ext in {".html", ".htm"}:
        return input_path.read_text(encoding="utf-8", errors="replace")
    if ext == ".csv":
        raw_csv = input_path.read_text(encoding="utf-8", errors="replace")
        reader = csv.reader(io.StringIO(raw_csv))
        rows = list(reader)
        if not rows:
            return "<p>(Empty CSV)</p>"
        html_rows = ["<table>"]
        for idx, row in enumerate(rows):
            tag = "th" if idx == 0 else "td"
            cells = "".join(f"<{tag}>{html.escape(col)}</{tag}>" for col in row)
            html_rows.append(f"<tr>{cells}</tr>")
        html_rows.append("</table>")
        return "\n".join(html_rows)
    if ext == ".json":
        raw_json = input_path.read_text(encoding="utf-8", errors="replace")
        try:
            pretty = json.dumps(json.loads(raw_json), indent=2, ensure_ascii=False)
        except json.JSONDecodeError:
            pretty = raw_json
        return f"<pre>{html.escape(pretty)}</pre>"
    if ext == ".epub":
        return _read_epub_html_sync(input_path)

    plain = input_path.read_text(encoding="utf-8", errors="replace")
    return f"<pre>{html.escape(plain)}</pre>"


def _read_epub_html_sync(epub_path: Path) -> str:
    """Extract readable XHTML body sections cleanly from an EPUB container."""
    chunks: list[str] = []
    with zipfile.ZipFile(epub_path, "r") as zf:
        html_members = sorted(
            name
            for name in zf.namelist()
            if name.lower().endswith((".xhtml", ".html", ".htm"))
            and "nav" not in Path(name).name.lower()
        )
        for member in html_members:
            raw = zf.read(member).decode("utf-8", errors="replace")
            soup = BeautifulSoup(raw, "html.parser")
            body = soup.body
            chunks.append(str(body.decode_contents()) if body else soup.get_text("\n"))
    return "\n<hr/>\n".join(chunks) or "<p>(Empty EPUB)</p>"


def _write_minimal_epub_sync(title: str, body_html: str, output_path: Path) -> None:
    """Create a valid EPUB 3 archive using pure Python standard library."""
    safe_title = html.escape(title or "FormaKnot Document")
    chapter_xhtml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<html xmlns="http://www.w3.org/1999/xhtml"><head>'
        f"<title>{safe_title}</title></head><body>{body_html}</body></html>"
    )
    container_xml = (
        '<?xml version="1.0"?>'
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
        "<rootfiles><rootfile full-path='OEBPS/content.opf' "
        "media-type='application/oebps-package+xml'/></rootfiles></container>"
    )
    content_opf = (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">'
        '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
        f'<dc:identifier id="uid">formaknot-{abs(hash(safe_title))}</dc:identifier>'
        f"<dc:title>{safe_title}</dc:title><dc:language>en</dc:language></metadata>"
        "<manifest>"
        '<item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>'
        '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
        "</manifest>"
        '<spine><itemref idref="ch1"/></spine></package>'
    )
    nav_xhtml = (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">'
        '<head><title>TOC</title></head><body><nav epub:type="toc"><ol>'
        f'<li><a href="chapter1.xhtml">{safe_title}</a></li>'
        "</ol></nav></body></html>"
    )
    with zipfile.ZipFile(output_path, "w") as zf:
        zf.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        zf.writestr("META-INF/container.xml", container_xml)
        zf.writestr("OEBPS/content.opf", content_opf)
        zf.writestr("OEBPS/nav.xhtml", nav_xhtml)
        zf.writestr("OEBPS/chapter1.xhtml", chapter_xhtml)


def _reportlab_fallback_pdf_sync(
    text: str, output_path: Path, options: DocumentConvertOptions
) -> None:
    pagesizes = {"A4": A4, "Letter": LETTER, "Legal": LEGAL}
    size = pagesizes.get(options.page_size, A4)
    if options.orientation == "landscape":
        size = landscape(size)
    c = canvas.Canvas(str(output_path), pagesize=size)
    width, height = size
    margin = max(20.0, options.margin_mm * 2.83465)
    y = height - margin
    c.setFont("Helvetica", 10)
    for line in text.splitlines() or [""]:
        if y < margin:
            c.showPage()
            c.setFont("Helvetica", 10)
            y = height - margin
        c.drawString(margin, y, line[:110])
        y -= 14
    c.save()


_LIBREOFFICE_EXTS = {".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".odt", ".ods", ".odp"}


async def convert_to_pdf(
    input_path: Path,
    output_path: Path,
    options: DocumentConvertOptions,
) -> str:
    """Convert Office, Markdown, HTML, CSV, JSON, or TXT documents to PDF."""
    caps = detect_capabilities()
    ext = input_path.suffix.lower()

    if ext in _LIBREOFFICE_EXTS and caps.libreoffice:
        code, _, stderr = await run_command(
            [
                caps.libreoffice,
                "--headless",
                "--convert-to",
                "pdf",
                "--outdir",
                str(output_path.parent),
                str(input_path),
            ]
        )
        produced = output_path.parent / f"{input_path.stem}.pdf"
        if code == 0 and produced.exists():
            if produced != output_path:
                produced.replace(output_path)
            return "libreoffice"
        raise ProcessingError(f"LibreOffice conversion failed: {stderr}")

    body_html = await asyncio.to_thread(_source_to_html_sync, input_path)
    full_html = (
        body_html
        if ext in {".html", ".htm"} and "<html" in body_html.lower()
        else _build_styled_html(body_html, options, input_path.stem)
    )
    html_path = output_path.with_suffix(".render.html")
    html_path.write_text(full_html, encoding="utf-8")

    try:
        if caps.headless_browser:
            code, _, stderr = await run_command(
                [
                    caps.headless_browser,
                    "--headless=new",
                    "--disable-gpu",
                    "--no-sandbox",
                    "--no-pdf-header-footer",
                    f"--print-to-pdf={output_path}",
                    html_path.resolve().as_uri(),
                ]
            )
            if code == 0 and output_path.exists() and output_path.stat().st_size > 0:
                return "headless_browser_html"
            if ext in {".docx", ".xlsx", ".pptx"} and not caps.libreoffice and stderr:
                # Fall through cleanly to ReportLab fallback if Chrome sandbox blocks
                pass
    finally:
        html_path.unlink(missing_ok=True)

    soup = BeautifulSoup(full_html, "html.parser")
    await asyncio.to_thread(_reportlab_fallback_pdf_sync, soup.get_text("\n"), output_path, options)
    return "reportlab_fallback"


def _pdf_to_docx_sync(input_path: Path, output_path: Path, page_range: str) -> str:
    """Convert PDF pages to DOCX and return the engine label.

    Form-like pages (label : value headers, signature blocks, other column layouts
    built from positioned text) go through the position-faithful writer in
    ``pdf_form_layout``; every other page keeps pdf2docx's reflowing layout.
    """
    doc = open_fitz_pdf(input_path)
    try:
        indices = parse_page_ranges(page_range, len(doc))
        form_layouts = {
            idx: layout for idx in indices if (layout := analyze_form_page(doc[idx])) is not None
        }
    finally:
        doc.close()

    flow_pages = [idx for idx in indices if idx not in form_layouts]
    cv = Pdf2DocxConverter(str(input_path))
    try:
        if not form_layouts:
            cv.convert(str(output_path), pages=indices)
            return "pdf2docx"
        if flow_pages:
            cv.parse(pages=flow_pages, **cv.default_settings)
        out_doc = DocxDocument()
        for idx in indices:
            layout = form_layouts.get(idx)
            if layout is not None:
                write_form_page(out_doc, layout)
            elif cv.pages[idx].finalized:
                cv.pages[idx].make_docx(out_doc)
        out_doc.save(str(output_path))
    finally:
        cv.close()
    return "pdf2docx+form_layout" if flow_pages else "form_layout"


def _pdf_to_spreadsheet_sync(
    input_path: Path, output_path: Path, target_format: str, page_range: str
) -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Extracted"
    csv_rows: list[list[str]] = []

    with open_fitz_pdf(input_path) as _:
        pass

    with pdfplumber.open(input_path) as pdf:
        indices = parse_page_ranges(page_range, len(pdf.pages))
        for idx in indices:
            page = pdf.pages[idx]
            tables = page.extract_tables() or []
            if tables:
                for table in tables:
                    for row in table:
                        clean_row = [("" if cell is None else str(cell)).strip() for cell in row]
                        ws.append(clean_row)
                        csv_rows.append(clean_row)
            else:
                text = page.extract_text() or ""
                for line in text.splitlines():
                    parsed_cols = [col.strip() for col in line.split("  ") if col.strip()]
                    text_row: list[str] = parsed_cols if parsed_cols else [line]
                    ws.append(text_row)
                    csv_rows.append(text_row)

    if target_format == "xlsx":
        wb.save(output_path)
    else:
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerows(csv_rows)
        output_path.write_text(buf.getvalue(), encoding="utf-8")


def _pdf_to_pptx_sync(input_path: Path, output_path: Path, dpi: int, page_range: str) -> None:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    doc = open_fitz_pdf(input_path)
    try:
        indices = parse_page_ranges(page_range, len(doc))
        scale = dpi / 72.0
        matrix = fitz.Matrix(scale, scale)
        for idx in indices:
            pix = doc[idx].get_pixmap(matrix=matrix, alpha=False)
            img_stream = io.BytesIO(pix.tobytes("png"))
            slide = prs.slides.add_slide(blank_layout)
            slide.shapes.add_picture(img_stream, Inches(0), Inches(0), width=prs.slide_width)
            notes = slide.notes_slide
            if notes.notes_text_frame is not None:
                notes.notes_text_frame.text = doc[idx].get_text("text")[:4000]
        prs.save(str(output_path))
    finally:
        doc.close()


def _pdf_to_text_sync(
    input_path: Path, output_path: Path, target_format: str, page_range: str
) -> None:
    doc = open_fitz_pdf(input_path)
    try:
        indices = parse_page_ranges(page_range, len(doc))
        sections: list[str] = []
        for idx in indices:
            text = doc[idx].get_text("text").strip()
            if target_format == "md":
                sections.append(f"## Page {idx + 1}\n\n{text}")
            else:
                sections.append(f"--- Page {idx + 1} ---\n{text}")
        output_path.write_text("\n\n".join(sections), encoding="utf-8")
    finally:
        doc.close()


def _cross_document_sync(
    input_path: Path, output_path: Path, target_format: str
) -> str:
    ext = input_path.suffix.lower()

    # Tabular conversions: CSV <-> JSON <-> XLSX
    if {ext, f".{target_format}"} <= {".csv", ".json", ".xlsx"}:
        rows: list[dict[str, Any]] = []
        headers: list[str] = []

        if ext == ".csv":
            raw = input_path.read_text(encoding="utf-8", errors="replace")
            dict_reader = csv.DictReader(io.StringIO(raw))
            headers = list(dict_reader.fieldnames or [])
            rows = [dict(r) for r in dict_reader]
        elif ext == ".json":
            loaded = json.loads(input_path.read_text(encoding="utf-8", errors="replace"))
            if isinstance(loaded, list) and loaded and isinstance(loaded[0], dict):
                rows = loaded
                headers = list({k: None for row in rows for k in row}.keys())
            elif isinstance(loaded, dict):
                rows = [loaded]
                headers = list(loaded.keys())
            else:
                raise ValidationError(
                    "JSON must be an object or array of objects for tabular conversion."
                )
        elif ext == ".xlsx":
            wb = openpyxl.load_workbook(input_path, data_only=True)
            ws = wb.active
            assert ws is not None
            all_rows = list(ws.iter_rows(values_only=True))
            if all_rows:
                headers = [str(h or f"col_{i}") for i, h in enumerate(all_rows[0])]
                for r in all_rows[1:]:
                    row_dict = {
                        headers[i]: ("" if v is None else v)
                        for i, v in enumerate(r[: len(headers)])
                    }
                    rows.append(row_dict)

        if target_format == "json":
            output_path.write_text(json.dumps(rows, indent=2, ensure_ascii=False), encoding="utf-8")
        elif target_format == "csv":
            buf = io.StringIO()
            writer = csv.DictWriter(buf, fieldnames=headers)
            writer.writeheader()
            writer.writerows(rows)
            output_path.write_text(buf.getvalue(), encoding="utf-8")
        elif target_format == "xlsx":
            wb_out = openpyxl.Workbook()
            ws_out = wb_out.active
            assert ws_out is not None
            if headers:
                ws_out.append(headers)
                for r in rows:
                    ws_out.append([r.get(h, "") for h in headers])
            wb_out.save(output_path)
        return "tabular_python"

    # Markdown <-> HTML <-> TXT <-> DOCX
    if ext == ".md" and target_format == "html":
        raw_md = input_path.read_text(encoding="utf-8", errors="replace")
        html_out = md_lib.markdown(raw_md, extensions=["tables", "fenced_code"])
        output_path.write_text(html_out, encoding="utf-8")
        return "python_markdown"

    if ext in {".html", ".htm", ".md", ".txt"} and target_format == "docx":
        doc = DocxDocument()
        text_content = input_path.read_text(encoding="utf-8", errors="replace")
        if ext in {".html", ".htm"}:
            text_content = BeautifulSoup(text_content, "html.parser").get_text("\n")
        for line in text_content.splitlines():
            doc.add_paragraph(line)
        doc.save(str(output_path))
        return "python_docx"

    if ext == ".docx" and target_format in {"txt", "md", "html"}:
        html_res = _source_to_html_sync(input_path)
        if target_format == "html":
            output_path.write_text(html_res, encoding="utf-8")
        else:
            plain = BeautifulSoup(html_res, "html.parser").get_text("\n")
            output_path.write_text(plain, encoding="utf-8")
        return "mammoth_python"

    if ext == ".epub" and target_format in {"txt", "md", "html", "docx"}:
        html_res = _read_epub_html_sync(input_path)
        if target_format == "html":
            output_path.write_text(html_res, encoding="utf-8")
        elif target_format in {"txt", "md"}:
            plain = BeautifulSoup(html_res, "html.parser").get_text("\n")
            output_path.write_text(plain, encoding="utf-8")
        else:
            doc = DocxDocument()
            for line in BeautifulSoup(html_res, "html.parser").get_text("\n").splitlines():
                if line.strip():
                    doc.add_paragraph(line)
            doc.save(str(output_path))
        return "python_epub"

    if target_format == "epub":
        body_html = _source_to_html_sync(input_path)
        _write_minimal_epub_sync(input_path.stem, body_html, output_path)
        return "python_epub"

    raise ValidationError(f"Unsupported document conversion: {ext} -> {target_format}")


async def convert_document(
    input_path: Path,
    output_path: Path,
    options: DocumentConvertOptions,
) -> str:
    """Dispatch document or structured data conversion based on input/target formats."""
    ext = input_path.suffix.lower()
    target = options.target_format.lower()

    if target == "pdf":
        if ext == ".pdf":
            output_path.write_bytes(input_path.read_bytes())
            return "passthrough"
        return await convert_to_pdf(input_path, output_path, options)

    if ext == ".pdf":
        if target == "docx":
            return await asyncio.to_thread(
                _pdf_to_docx_sync, input_path, output_path, options.page_range
            )
        if target in {"xlsx", "csv"}:
            await asyncio.to_thread(
                _pdf_to_spreadsheet_sync, input_path, output_path, target, options.page_range
            )
            return "pdfplumber"
        if target == "pptx":
            eff_dpi = min(600, round(options.dpi * options.upscale_factor))
            await asyncio.to_thread(
                _pdf_to_pptx_sync, input_path, output_path, eff_dpi, options.page_range
            )
            return "pymupdf_pptx"
        if target in {"txt", "md"}:
            await asyncio.to_thread(
                _pdf_to_text_sync, input_path, output_path, target, options.page_range
            )
            return "pymupdf_text"
        if target == "html":
            doc = open_fitz_pdf(input_path)
            try:
                indices = parse_page_ranges(options.page_range, len(doc))
                pages = [doc[idx].get_text("html") for idx in indices]
                output_path.write_text("\n<hr/>\n".join(pages), encoding="utf-8")
            finally:
                doc.close()
            return "pymupdf_html"
        if target == "epub":
            doc = open_fitz_pdf(input_path)
            try:
                indices = parse_page_ranges(options.page_range, len(doc))
                html_pages = [
                    f"<section><h2>Page {idx + 1}</h2><p>"
                    + html.escape(doc[idx].get_text("text")).replace(chr(10), "<br/>")
                    + "</p></section>"
                    for idx in indices
                ]
                await asyncio.to_thread(
                    _write_minimal_epub_sync, input_path.stem, "\n".join(html_pages), output_path
                )
            finally:
                doc.close()
            return "pymupdf_epub"

    caps = detect_capabilities()
    if caps.pandoc and ext in {".md", ".html", ".docx", ".epub"} and target in {
        "md",
        "html",
        "docx",
        "epub",
    }:
        code, _, _ = await run_command(
            [caps.pandoc, str(input_path), "-o", str(output_path)]
        )
        if code == 0 and output_path.exists():
            return "pandoc"

    return await asyncio.to_thread(_cross_document_sync, input_path, output_path, target)
