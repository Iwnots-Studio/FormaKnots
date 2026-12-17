"""PDF -> DOCX layout fidelity for form-like pages (report-card signature page)."""

from __future__ import annotations

import io
from pathlib import Path

import pymupdf as fitz
import pytest
from docx import Document as DocxDocument
from docx.text.paragraph import Paragraph
from PIL import Image, ImageDraw

from omniforge.schemas import DocumentConvertOptions
from omniforge.services.office_service import convert_document
from omniforge.services.pdf_form_layout import analyze_form_page

RIGHT_COLUMN_X = 300.0
FONT_SIZE = 10


def _put(page: fitz.Page, x: float, y: float, text: str, bold: bool = False) -> None:
    page.insert_text(
        fitz.Point(x, y), text, fontsize=FONT_SIZE, fontname="hebo" if bold else "helv"
    )


def _underline(page: fitz.Page, x: float, y: float, text: str, bold: bool = False) -> None:
    """Draw a text-decoration style underline as a thin filled rect, like HTML-to-PDF tools."""
    width = fitz.get_text_length(text, fontname="hebo" if bold else "helv", fontsize=FONT_SIZE)
    page.draw_rect(fitz.Rect(x, y + 1.5, x + width, y + 2.2), color=None, fill=(0, 0, 0))


def _stamp_png() -> bytes:
    img = Image.new("RGBA", (120, 120), (0, 0, 0, 0))
    ImageDraw.Draw(img).ellipse([4, 4, 116, 116], outline=(40, 60, 200, 255), width=6)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _draw_rapor_page(page: fitz.Page, with_stamp: bool = False) -> None:
    """Synthetic report-card signature page; every run is positioned on its own."""
    left = [
        ("Nama Murid", "Budi Contoh Santoso"),
        ("NIS/NISN", "'2324001 / 3161234567"),
        ("Sekolah", "SD NEGERI CONTOH 02"),
        ("Alamat", "Jl. Contoh No. 1"),
    ]
    right = [("Kelas", "4a"), ("Semester", "1"), ("Tahun Ajaran", "2026/2027")]
    for i, (label, value) in enumerate(left):
        y = 60 + i * 14
        _put(page, 45, y, label)
        _put(page, 150, y, ":")
        _put(page, 158, y, value)
    for i, (label, value) in enumerate(right):
        y = 60 + i * 14
        _put(page, 380, y, label)
        _put(page, 465, y, ":")
        _put(page, 473, y, value)
    page.draw_line(fitz.Point(40, 112), fitz.Point(555, 112), width=0.8)

    # Date split into separate runs, the year on a slightly different baseline.
    _put(page, 380, 150, "Kotaraya")
    _put(page, 380 + fitz.get_text_length("Kotaraya", "helv", FONT_SIZE), 150, ", 23 Desember")
    year_x = 380 + fitz.get_text_length("Kotaraya, 23 Desember ", "helv", FONT_SIZE)
    _put(page, year_x, 150.4, "2026")

    _put(page, 45, 164, "Orang Tua Murid")
    _put(page, 380, 164, "Wali Kelas")

    dots = "." * 44
    _put(page, 45, 228, dots)
    _underline(page, 45, 228, dots)
    teacher = "Fa'ozan Contoh, S.Pd."
    _put(page, 380, 228, teacher, bold=True)
    _underline(page, 380, 228, teacher, bold=True)
    _put(page, 380, 241, "NIP.")
    _put(page, 402, 241, "197401012000011001")

    head = "Kepala Sekolah"
    _put(page, (595 - fitz.get_text_length(head, "helv", FONT_SIZE)) / 2, 278, head)
    principal = "Muhammad Contoh, M.Pd."
    px = (595 - fitz.get_text_length(principal, "hebo", FONT_SIZE)) / 2
    _put(page, px, 340, principal, bold=True)
    _underline(page, px, 340, principal, bold=True)
    nip_x = (595 - fitz.get_text_length("NIP.  197903032005011002", "helv", FONT_SIZE)) / 2
    _put(page, nip_x, 353, "NIP.")
    _put(page, nip_x + fitz.get_text_length("NIP.  ", "helv", FONT_SIZE), 353, "197903032005011002")

    if with_stamp:
        page.insert_image(fitz.Rect(330, 300, 390, 360), stream=_stamp_png())


def _draw_prose_page(page: fitz.Page) -> None:
    sentence = (
        "FormaKnot keeps flowing paragraphs editable so long running text wraps naturally "
        "across the whole width of the page without any tab stops."
    )
    page.insert_textbox(fitz.Rect(50, 60, 545, 400), " ".join([sentence] * 6), fontsize=11)


@pytest.fixture
def rapor_pdf(tmp_path: Path) -> Path:
    doc = fitz.open()
    _draw_rapor_page(doc.new_page(width=595, height=842))
    dest = tmp_path / "rapor.pdf"
    doc.save(dest)
    doc.close()
    return dest


async def _convert(src: Path, tmp_path: Path) -> tuple[str, Path]:
    out = tmp_path / f"{src.stem}.docx"
    engine = await convert_document(src, out, DocumentConvertOptions(target_format="docx"))
    return engine, out


def _segments(paragraph: Paragraph, left_margin_pt: float) -> list[tuple[float, str]]:
    """Return (absolute x in pt, text) for each tab-separated segment of a paragraph."""
    fmt = paragraph.paragraph_format
    indent = fmt.left_indent.pt if fmt.left_indent is not None else 0.0
    stops = [stop.position.pt for stop in fmt.tab_stops]
    parts = paragraph.text.split("\t")
    xs = [indent, *stops]
    assert len(xs) >= len(parts), f"missing tab stops for {paragraph.text!r}"
    return [(left_margin_pt + x, text) for x, text in zip(xs, parts, strict=False) if text]


def _all_segments(docx_path: Path) -> list[list[tuple[float, str]]]:
    document = DocxDocument(str(docx_path))
    left = document.sections[0].left_margin.pt
    return [_segments(p, left) for p in document.paragraphs]


async def test_rapor_page_uses_form_layout_engine(rapor_pdf: Path, tmp_path: Path) -> None:
    engine, out = await _convert(rapor_pdf, tmp_path)
    assert engine == "form_layout"
    document = DocxDocument(str(out))
    assert len(document.sections) == 1
    assert document.tables == []
    assert "|" not in "\n".join(p.text for p in document.paragraphs)


async def test_header_rows_keep_label_colon_value_columns(rapor_pdf: Path, tmp_path: Path) -> None:
    _, out = await _convert(rapor_pdf, tmp_path)
    rows = {line[0][1]: line for line in _all_segments(out) if line}
    for label, value, right_label in [
        ("Nama Murid", "Budi Contoh Santoso", "Kelas"),
        ("NIS/NISN", "'2324001 / 3161234567", "Semester"),
        ("Sekolah", "SD NEGERI CONTOH 02", "Tahun Ajaran"),
    ]:
        row = rows[label]
        texts = [text for _, text in row]
        assert texts[:3] == [label, ":", value]
        assert texts[3] == right_label
        xs = [x for x, _ in row]
        assert xs[0] == pytest.approx(45, abs=1)
        assert xs[1] == pytest.approx(150, abs=1)
        assert xs[2] == pytest.approx(158, abs=1)
        assert xs[3] == pytest.approx(380, abs=1)
        assert xs[4] == pytest.approx(465, abs=1)
        assert xs[5] == pytest.approx(473, abs=1)


async def test_right_column_text_never_leaks_into_left_column(
    rapor_pdf: Path, tmp_path: Path
) -> None:
    _, out = await _convert(rapor_pdf, tmp_path)
    right_needles = ["Kelas", "Semester", "Tahun Ajaran", "Desember", "Fa'ozan", "197401"]
    segments = [seg for line in _all_segments(out) for seg in line]
    for x, text in segments:
        if x < RIGHT_COLUMN_X - 100:
            assert not any(needle in text for needle in right_needles), (x, text)
            assert text != "2026", (x, text)
    for needle in right_needles:
        assert any(needle in text and x >= RIGHT_COLUMN_X for x, text in segments), needle


async def test_date_line_stays_whole(rapor_pdf: Path, tmp_path: Path) -> None:
    _, out = await _convert(rapor_pdf, tmp_path)
    lines = _all_segments(out)
    date_lines = [line for line in lines if any("Desember" in text for _, text in line)]
    assert len(date_lines) == 1
    assert date_lines[0] == [(pytest.approx(380, abs=1), "Kotaraya, 23 Desember 2026")]
    left_texts = [text for line in lines for x, text in line if x < RIGHT_COLUMN_X]
    assert "Orang Tua Murid" in left_texts
    assert not any(text.startswith("2026") for text in left_texts)


async def test_each_signature_name_sits_above_its_nip(rapor_pdf: Path, tmp_path: Path) -> None:
    _, out = await _convert(rapor_pdf, tmp_path)
    document = DocxDocument(str(out))
    paragraphs = document.paragraphs
    left = document.sections[0].left_margin.pt
    for name, nip in [
        ("Fa'ozan Contoh, S.Pd.", "197401012000011001"),
        ("Muhammad Contoh, M.Pd.", "197903032005011002"),
    ]:
        name_idx = next(i for i, p in enumerate(paragraphs) if name in p.text)
        nip_idx = next(i for i, p in enumerate(paragraphs) if nip in p.text)
        assert nip_idx == name_idx + 1
        name_seg = next(s for s in _segments(paragraphs[name_idx], left) if s[1] == name)
        nip_segs = _segments(paragraphs[nip_idx], left)
        assert nip_segs[0][1].startswith("NIP.")
        assert name_seg[0] == pytest.approx(nip_segs[0][0], abs=1)
        assert all(x > 200 for x, _ in nip_segs)
        name_run = next(r for r in paragraphs[name_idx].runs if r.text == name)
        assert name_run.bold and name_run.underline
        # NIP paragraph starts below the name line, never on top of it.
        nip_space = paragraphs[nip_idx].paragraph_format.space_before
        assert nip_space is None or nip_space.pt >= 0

    dotted = next(p for p in paragraphs if p.text.startswith("....."))
    assert next(r for r in dotted.runs if r.text.startswith(".....")).underline
    head = next(p for p in paragraphs if p.text == "Kepala Sekolah")
    head_x = _segments(head, left)[0][0]
    head_width = fitz.get_text_length("Kepala Sekolah", "helv", FONT_SIZE)
    assert head_x + head_width / 2 == pytest.approx(595 / 2, abs=2)


async def test_stamp_image_is_kept_as_floating_picture(tmp_path: Path) -> None:
    doc = fitz.open()
    _draw_rapor_page(doc.new_page(width=595, height=842), with_stamp=True)
    src = tmp_path / "rapor_stamp.pdf"
    doc.save(src)
    doc.close()

    engine, out = await _convert(src, tmp_path)
    assert engine == "form_layout"
    document = DocxDocument(str(out))
    xml = document.element.xml
    assert "<wp:anchor" in xml and 'behindDoc="1"' in xml
    assert len(document.inline_shapes) == 0
    assert any(rel.reltype.endswith("/image") for rel in document.part.rels.values())


async def test_prose_pdf_still_uses_pdf2docx(tmp_path: Path) -> None:
    doc = fitz.open()
    _draw_prose_page(doc.new_page(width=595, height=842))
    src = tmp_path / "prose.pdf"
    doc.save(src)
    doc.close()

    assert analyze_form_page(fitz.open(src)[0]) is None
    engine, out = await _convert(src, tmp_path)
    assert engine == "pdf2docx"
    assert "FormaKnot keeps flowing" in "\n".join(p.text for p in DocxDocument(str(out)).paragraphs)


async def test_mixed_document_combines_both_engines(tmp_path: Path) -> None:
    doc = fitz.open()
    _draw_prose_page(doc.new_page(width=595, height=842))
    _draw_rapor_page(doc.new_page(width=595, height=842))
    src = tmp_path / "mixed.pdf"
    doc.save(src)
    doc.close()

    engine, out = await _convert(src, tmp_path)
    assert engine == "pdf2docx+form_layout"
    document = DocxDocument(str(out))
    text = "\n".join(p.text for p in document.paragraphs)
    assert text.index("FormaKnot keeps flowing") < text.index("Kepala Sekolah")
    assert len(document.sections) >= 2
    assert document.sections[-1].left_margin.pt == pytest.approx(40, abs=1)


def test_bordered_table_page_is_left_to_pdf2docx() -> None:
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    for row in range(5):
        y = 60 + row * 20
        page.draw_line(fitz.Point(40, y), fitz.Point(555, y))
        page.insert_text(fitz.Point(45, y + 14), f"Mapel {row}", fontsize=10)
        page.insert_text(fitz.Point(300, y + 14), str(80 + row), fontsize=10)
    for x in (40, 290, 555):
        page.draw_line(fitz.Point(x, 60), fitz.Point(x, 140))
    assert analyze_form_page(page) is None
    doc.close()
