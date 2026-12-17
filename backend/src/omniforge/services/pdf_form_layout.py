"""Position-faithful PDF -> DOCX writer for sparse, form-like pages.

pdf2docx reflows text into paragraphs, section columns and guessed "stream tables".
That works for prose, but on form pages (report cards, letters with signature
blocks, label : value headers) it merges or drops text from the right column and
splits runs that share a baseline.

This module handles those pages instead. Every visual line of the page becomes one
paragraph: its first text segment sits at the line's left indent and every later
segment is placed on a left tab stop at its exact PDF x position. Vertical gaps
become ``space_before`` with exact line heights, thin rules under text become run
underlines, and other horizontal rules become bordered empty paragraphs. The
result keeps the page layout and stays plain, editable Word text.
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from typing import Any

import pymupdf as fitz
from docx.enum.section import WD_SECTION
from docx.enum.text import WD_LINE_SPACING
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Pt, RGBColor

# A gap wider than this (in units of font size) between two non-space glyphs starts a
# new tab-positioned segment; a smaller visible gap is written as a single space.
_TAB_GAP_EM = 0.4
_SPACE_GAP_EM = 0.12
# A gap this wide (in em, and at least _COLUMN_GAP_MIN_PT) marks a line with columns.
_COLUMN_GAP_EM = 2.0
_COLUMN_GAP_MIN_PT = 20.0
_RULE_MAX_THICKNESS = 1.6
_PROSE_MIN_WORDS = 10

_PPR_AFTER_PBDR = (
    "w:shd",
    "w:tabs",
    "w:suppressAutoHyphens",
    "w:kinsoku",
    "w:wordWrap",
    "w:overflowPunct",
    "w:topLinePunct",
    "w:autoSpaceDE",
    "w:autoSpaceDN",
    "w:bidi",
    "w:adjustRightInd",
    "w:snapToGrid",
    "w:spacing",
    "w:ind",
    "w:contextualSpacing",
    "w:mirrorIndents",
    "w:suppressOverlap",
    "w:jc",
    "w:textDirection",
    "w:textAlignment",
    "w:textboxTightWrap",
    "w:outlineLvl",
    "w:divId",
    "w:cnfStyle",
    "w:rPr",
    "w:sectPr",
    "w:pPrChange",
)

_FLAG_ITALIC = 2
_FLAG_BOLD = 16

_BASE14_FONTS = {
    "helvetica": "Arial",
    "arial": "Arial",
    "arialmt": "Arial",
    "times": "Times New Roman",
    "timesnewroman": "Times New Roman",
    "timesnewromanpsmt": "Times New Roman",
    "courier": "Courier New",
    "couriernew": "Courier New",
}


@dataclass
class _Glyph:
    text: str
    x0: float
    x1: float
    baseline: float
    size: float
    ascender: float
    descender: float
    font: str
    bold: bool
    italic: bool
    color: int


@dataclass
class Segment:
    """A run of glyphs on one line with no wide gap inside it."""

    glyphs: list[_Glyph]
    underline: bool = False

    @property
    def x0(self) -> float:
        return self.glyphs[0].x0

    @property
    def x1(self) -> float:
        return self.glyphs[-1].x1

    @property
    def size(self) -> float:
        return max(g.size for g in self.glyphs)

    @property
    def text(self) -> str:
        return _join_glyphs(self.glyphs)


@dataclass
class Line:
    """One visual line: segments sharing a baseline, sorted left to right."""

    baseline: float
    segments: list[Segment] = field(default_factory=list)

    @property
    def top(self) -> float:
        return min(g.baseline - g.ascender * g.size for s in self.segments for g in s.glyphs)

    @property
    def bottom(self) -> float:
        return max(g.baseline - g.descender * g.size for s in self.segments for g in s.glyphs)

    @property
    def size(self) -> float:
        return max(s.size for s in self.segments)


@dataclass
class Rule:
    """A horizontal rule that is not a text underline."""

    x0: float
    x1: float
    y: float
    thickness: float


@dataclass
class PlacedImage:
    """A raster image (stamp, signature scan, logo) at its page position, as PNG."""

    x0: float
    y0: float
    x1: float
    y1: float
    png: bytes


@dataclass
class FormLayout:
    """Lines, rules and images of a page judged form-like, ready to write."""

    width: float
    height: float
    lines: list[Line]
    rules: list[Rule]
    images: list[PlacedImage] = field(default_factory=list)


def _join_glyphs(glyphs: list[_Glyph]) -> str:
    out: list[str] = []
    prev: _Glyph | None = None
    for g in glyphs:
        if prev is not None and g.x0 - prev.x1 > _SPACE_GAP_EM * g.size:
            out.append(" ")
        out.append(g.text)
        prev = g
    return "".join(out)


def _glyphs_from_page(page: Any) -> list[_Glyph] | None:
    """Collect visible non-space glyphs; ``None`` when the page has rotated text."""
    glyphs: list[_Glyph] = []
    raw = page.get_text("rawdict")
    for block in raw.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            dx, dy = line.get("dir", (1.0, 0.0))
            if abs(dy) > 0.01 or dx < 0:
                return None
            for span in line.get("spans", []):
                size = float(span.get("size", 0.0))
                if size <= 0:
                    continue
                font = str(span.get("font", ""))
                flags = int(span.get("flags", 0))
                lower = font.lower()
                bold = bool(flags & _FLAG_BOLD) or "bold" in lower or "black" in lower
                italic = bool(flags & _FLAG_ITALIC) or "italic" in lower or "oblique" in lower
                for ch in span.get("chars", []):
                    c = str(ch.get("c", ""))
                    if not c or c.isspace():
                        continue
                    x0, _, x1, _ = ch["bbox"]
                    glyphs.append(
                        _Glyph(
                            text=c,
                            x0=float(x0),
                            x1=float(x1),
                            baseline=float(ch["origin"][1]),
                            size=size,
                            ascender=float(span.get("ascender", 0.9)),
                            descender=float(span.get("descender", -0.25)),
                            font=font,
                            bold=bold,
                            italic=italic,
                            color=int(span.get("color", 0)),
                        )
                    )
    return glyphs


def _group_lines(glyphs: list[_Glyph]) -> list[Line]:
    """Cluster glyphs by baseline, then split each line into segments at wide gaps."""
    clusters: list[list[_Glyph]] = []
    for g in sorted(glyphs, key=lambda item: item.baseline):
        if clusters:
            ref = clusters[-1]
            ref_base = sum(item.baseline for item in ref) / len(ref)
            if abs(g.baseline - ref_base) <= 0.3 * max(g.size, ref[0].size):
                ref.append(g)
                continue
        clusters.append([g])

    lines: list[Line] = []
    for cluster in clusters:
        cluster.sort(key=lambda item: item.x0)
        deduped: list[_Glyph] = []
        for g in cluster:
            prev = deduped[-1] if deduped else None
            # Fake-bold PDFs draw the same glyph twice with a tiny offset.
            if (
                prev is not None
                and g.text == prev.text
                and abs(g.x0 - prev.x0) < 0.5 * max(prev.x1 - prev.x0, 0.5)
            ):
                prev.bold = True
                continue
            deduped.append(g)
        line = Line(baseline=sum(g.baseline for g in deduped) / len(deduped))
        current: list[_Glyph] = []
        for g in deduped:
            if current and g.x0 - current[-1].x1 > _TAB_GAP_EM * g.size:
                line.segments.append(Segment(current))
                current = []
            current.append(g)
        if current:
            line.segments.append(Segment(current))
        lines.append(line)
    return lines


def _horizontal_rules(page: Any) -> tuple[list[Rule], int, int]:
    """Return thin horizontal rules plus counts of vertical rules and boxes on the page."""
    rules: list[Rule] = []
    verticals = 0
    boxes = 0
    for drawing in page.get_drawings():
        stroke_w = float(drawing.get("width") or 0.0)
        for item in drawing.get("items", []):
            kind = item[0]
            if kind == "l":
                p1, p2 = item[1], item[2]
                x0, x1 = sorted((float(p1.x), float(p2.x)))
                y0, y1 = sorted((float(p1.y), float(p2.y)))
                thickness = max(stroke_w, 0.1)
            elif kind == "re":
                rect = item[1]
                x0, y0, x1, y1 = float(rect.x0), float(rect.y0), float(rect.x1), float(rect.y1)
                thickness = max(y1 - y0, stroke_w, 0.1)
            else:
                continue
            w, h = x1 - x0, y1 - y0
            if h <= _RULE_MAX_THICKNESS and w >= 4:
                rules.append(Rule(x0=x0, x1=x1, y=(y0 + y1) / 2, thickness=min(thickness, 3.0)))
            elif w <= _RULE_MAX_THICKNESS and h >= 8:
                verticals += 1
            elif w > 8 and h > 8:
                boxes += 1
    return rules, verticals, boxes


def _apply_underlines(lines: list[Line], rules: list[Rule]) -> list[Rule]:
    """Mark segments that a thin rule runs under; return the rules left over."""
    remaining: list[Rule] = []
    for rule in rules:
        hit = False
        for line in lines:
            if not (line.baseline - 1.0 <= rule.y <= line.baseline + 0.4 * line.size):
                continue
            for seg in line.segments:
                overlap = min(seg.x1, rule.x1) - max(seg.x0, rule.x0)
                if overlap >= 0.6 * (seg.x1 - seg.x0):
                    seg.underline = True
                    hit = True
        if not hit:
            remaining.append(rule)
    return remaining


def _page_images(page: Any) -> list[PlacedImage] | None:
    """Extract small placed images as PNG; ``None`` when one cannot be kept faithfully."""
    page_area = float(page.rect.width * page.rect.height)
    placed: list[PlacedImage] = []
    for info in page.get_image_info(xrefs=True):
        xref = int(info.get("xref") or 0)
        x0, y0, x1, y1 = (float(v) for v in info["bbox"])
        if xref <= 0 or (x1 - x0) * (y1 - y0) > 0.3 * page_area:
            return None  # inline image or a scanned/background page: leave it to pdf2docx
        try:
            pix = fitz.Pixmap(page.parent, xref)
            smask = int(info.get("smask") or 0) or _smask_xref(page.parent, xref)
            if smask:
                pix = fitz.Pixmap(pix, fitz.Pixmap(page.parent, smask))
            if pix.colorspace is not None and pix.colorspace.n not in (1, 3):
                pix = fitz.Pixmap(fitz.csRGB, pix)
            png = pix.tobytes("png")
        except Exception:
            return None
        placed.append(PlacedImage(x0=x0, y0=y0, x1=x1, y1=y1, png=png))
    return placed


def _smask_xref(doc: Any, xref: int) -> int:
    for item in doc.xref_get_keys(xref):
        if item == "SMask":
            kind, value = doc.xref_get_key(xref, "SMask")
            if kind == "xref":
                return int(value.split()[0])
    return 0


def analyze_form_page(page: Any) -> FormLayout | None:
    """Return the layout of a sparse, form-like page, or ``None`` to leave it to pdf2docx.

    A page qualifies when it has horizontal text only, no large or inline images,
    no table grid or boxes, several lines split into columns by wide gaps, and
    little running prose. Small images such as stamps or signatures are kept.
    """
    images = _page_images(page)
    if images is None:
        return None
    glyphs = _glyphs_from_page(page)
    if not glyphs:
        return None
    lines = _group_lines(glyphs)
    if len(lines) < 3:
        return None

    rules, verticals, boxes = _horizontal_rules(page)
    if boxes >= 2 or (verticals >= 2 and len(rules) >= 2):
        return None

    width = float(page.rect.width)
    segments = [seg for line in lines for seg in line.segments]
    column_lines = 0
    for line in lines:
        gap_min = max(_COLUMN_GAP_MIN_PT, _COLUMN_GAP_EM * line.size)
        pairs = zip(line.segments, line.segments[1:], strict=False)
        if any(b.x0 - a.x1 >= gap_min for a, b in pairs):
            column_lines += 1
    prose = sum(
        1
        for seg in segments
        if len(seg.text.split()) >= _PROSE_MIN_WORDS or (seg.x1 - seg.x0) >= 0.6 * width
    )
    if column_lines < 2 or column_lines < 0.2 * len(lines):
        return None
    if prose > max(1, 0.15 * len(segments)):
        return None

    remaining = _apply_underlines(lines, rules)
    long_rules = [r for r in remaining if r.x1 - r.x0 >= 20]
    return FormLayout(
        width=width,
        height=float(page.rect.height),
        lines=lines,
        rules=long_rules,
        images=images,
    )


def _docx_font_name(pdf_font: str) -> str:
    name = pdf_font.split("+", 1)[1] if re.match(r"^[A-Z]{6}\+", pdf_font) else pdf_font
    base = re.split(r"[-,]", name, maxsplit=1)[0]
    key = re.sub(r"[^a-z]", "", base.lower())
    for suffix in ("bold", "italic", "oblique", "regular"):
        key = key.removesuffix(suffix)
    if key in _BASE14_FONTS:
        return _BASE14_FONTS[key]
    return re.sub(r"(MT|PS|PSMT)$", "", base) or "Arial"


def _single_column(section: Any) -> None:
    cols = section._sectPr.find(qn("w:cols"))
    if cols is not None:
        for child in list(cols):
            cols.remove(child)
        for attr in ("w:num", "w:equalWidth", "w:space"):
            cols.attrib.pop(qn(attr), None)


def _write_segment_runs(paragraph: Any, seg: Segment) -> None:
    groups: list[list[_Glyph]] = []
    for g in seg.glyphs:
        if groups and _style_key(groups[-1][-1]) == _style_key(g):
            groups[-1].append(g)
        else:
            groups.append([g])
    prev_end: float | None = None
    for group in groups:
        text = _join_glyphs(group)
        if prev_end is not None and group[0].x0 - prev_end > _SPACE_GAP_EM * group[0].size:
            text = " " + text
        prev_end = group[-1].x1
        first = group[0]
        run = paragraph.add_run(text)
        run.font.name = _docx_font_name(first.font)
        run.font.size = Pt(round(first.size * 2) / 2)
        run.font.bold = first.bold or None
        run.font.italic = first.italic or None
        if seg.underline:
            run.font.underline = True
        if first.color:
            run.font.color.rgb = RGBColor(
                (first.color >> 16) & 0xFF, (first.color >> 8) & 0xFF, first.color & 0xFF
            )


def _style_key(g: _Glyph) -> tuple[str, float, bool, bool, int]:
    return (g.font, round(g.size * 2) / 2, g.bold, g.italic, g.color)


def write_form_page(doc: Any, layout: FormLayout) -> None:
    """Append ``layout`` to ``doc`` as one page of positioned, editable paragraphs."""
    section = doc.add_section(WD_SECTION.NEW_PAGE) if doc.paragraphs else doc.sections[0]
    _single_column(section)

    text_x0 = min(seg.x0 for line in layout.lines for seg in line.segments)
    text_x1 = max(seg.x1 for line in layout.lines for seg in line.segments)
    if layout.rules:
        text_x0 = min(text_x0, min(r.x0 for r in layout.rules))
        text_x1 = max(text_x1, max(r.x1 for r in layout.rules))
    tops = [line.top for line in layout.lines] + [r.y - 1 for r in layout.rules]
    bottoms = [line.bottom for line in layout.lines] + [r.y + 1 for r in layout.rules]

    left = max(0.0, min(text_x0, 72.0))
    right = max(0.0, min(layout.width - text_x1 - 4.0, 72.0))
    top = max(0.0, min(min(tops), 72.0))
    bottom = max(0.0, min(layout.height - max(bottoms) - 2.0, 36.0))
    section.page_width = Pt(layout.width)
    section.page_height = Pt(layout.height)
    section.left_margin = Pt(left)
    section.right_margin = Pt(right)
    section.top_margin = Pt(top)
    section.bottom_margin = Pt(bottom)
    section.header_distance = Pt(min(top, 18.0))
    section.footer_distance = Pt(min(bottom, 18.0))

    items: list[tuple[float, Line | Rule]] = [(line.top, line) for line in layout.lines]
    items += [(rule.y - 1.0, rule) for rule in layout.rules]
    items.sort(key=lambda item: item[0])

    cursor = top
    first_paragraph: Any = None
    for item_top, item in items:
        paragraph = doc.add_paragraph()
        if first_paragraph is None:
            first_paragraph = paragraph
        fmt = paragraph.paragraph_format
        fmt.space_after = Pt(0)
        fmt.space_before = Pt(round(max(0.0, item_top - cursor), 1))
        fmt.line_spacing_rule = WD_LINE_SPACING.EXACTLY
        fmt.widow_control = False
        if isinstance(item, Rule):
            fmt.line_spacing = Pt(1)
            fmt.left_indent = Pt(max(0.0, item.x0 - left))
            fmt.right_indent = Pt(max(0.0, layout.width - right - item.x1))
            _bottom_border(paragraph, item.thickness)
            cursor = max(cursor, item_top) + 1.0
            continue
        height = max(1.0, item.bottom - item.top)
        fmt.line_spacing = Pt(round(height, 1))
        fmt.left_indent = Pt(round(item.segments[0].x0 - left, 1))
        for idx, seg in enumerate(item.segments):
            if idx > 0:
                fmt.tab_stops.add_tab_stop(Pt(round(seg.x0 - left, 1)))
                paragraph.add_run("\t")
            _write_segment_runs(paragraph, seg)
        cursor = max(cursor, item_top) + height

    if layout.images and first_paragraph is not None:
        for image in layout.images:
            _add_floating_image(first_paragraph, image)


def _bottom_border(paragraph: Any, thickness: float) -> None:
    ppr = paragraph._p.get_or_add_pPr()
    borders = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), str(max(2, min(24, round(thickness * 8)))))
    bottom.set(qn("w:space"), "0")
    bottom.set(qn("w:color"), "000000")
    borders.append(bottom)
    # Keep CT_PPr child order valid: pBdr goes before shd, tabs, spacing, ind, jc...
    ppr.insert_element_before(borders, *_PPR_AFTER_PBDR)


_EMU_PER_PT = 12700


def _add_floating_image(paragraph: Any, image: PlacedImage) -> None:
    """Anchor ``image`` behind the text at its absolute page position."""
    run = paragraph.add_run()
    run.add_picture(
        io.BytesIO(image.png), width=Pt(image.x1 - image.x0), height=Pt(image.y1 - image.y0)
    )
    inline = run._r.find(".//" + qn("wp:inline"))
    if inline is None:
        return
    anchor = parse_xml(
        f'<wp:anchor {nsdecls("wp")} distT="0" distB="0" distL="0" distR="0" simplePos="0" '
        'relativeHeight="0" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1">'
        '<wp:simplePos x="0" y="0"/>'
        '<wp:positionH relativeFrom="page">'
        f"<wp:posOffset>{round(image.x0 * _EMU_PER_PT)}</wp:posOffset></wp:positionH>"
        '<wp:positionV relativeFrom="page">'
        f"<wp:posOffset>{round(image.y0 * _EMU_PER_PT)}</wp:posOffset></wp:positionV>"
        "</wp:anchor>"
    )
    extent = inline.find(qn("wp:extent"))
    anchor.append(extent)
    anchor.append(parse_xml(f'<wp:effectExtent {nsdecls("wp")} l="0" t="0" r="0" b="0"/>'))
    anchor.append(parse_xml(f"<wp:wrapNone {nsdecls('wp')}/>"))
    for tag in ("wp:docPr", "wp:cNvGraphicFramePr", "a:graphic"):
        child = inline.find(qn(tag))
        if child is not None:
            anchor.append(child)
    inline.getparent().replace(inline, anchor)
