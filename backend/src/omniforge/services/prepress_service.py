"""Prepress and document-hygiene operations that need PyMuPDF (worker side)."""

from __future__ import annotations

import re
from pathlib import Path

import pymupdf as fitz

from omniforge.exceptions import ValidationError
from omniforge.schemas import PreflightOptions, RedactSearchOptions

_PRESETS: dict[str, re.Pattern[str]] = {
    "emails": re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"),
    # Indonesian mobiles (+62 / 62 / 08…) and common international formats; single line only.
    "phones": re.compile(r"(?<!\d)(?:\+?\d{1,3}[ .-]?)?(?:\(?\d{2,4}\)?[ .-]?)\d{3,4}[ .-]?\d{3,5}(?!\d)"),
    "idnums": re.compile(r"(?<!\d)\d{16}(?!\d)"),
    "cards": re.compile(r"(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)"),
}


def _luhn_ok(digits: str) -> bool:
    nums = [int(c) for c in digits if c.isdigit()]
    if not 13 <= len(nums) <= 19:
        return False
    total = 0
    for i, n in enumerate(reversed(nums)):
        if i % 2:
            n *= 2
            if n > 9:
                n -= 9
        total += n
    return total % 10 == 0


def _matches(text: str, opts: RedactSearchOptions) -> set[str]:
    found: set[str] = {t for t in (s.strip() for s in opts.terms) if t and len(t) <= 200}
    for name in opts.presets:
        for m in _PRESETS[name].finditer(text):
            s = m.group(0).strip()
            if "\n" in s:
                continue
            if name == "phones" and sum(c.isdigit() for c in s) < 9:
                continue
            if name == "cards" and not _luhn_ok(s):
                continue
            found.add(s)
    return found


def redact_search(src: Path, out: Path, opts: RedactSearchOptions) -> int:
    """Redact every occurrence of the terms and preset patterns. Returns the number of areas removed."""
    if not opts.terms and not opts.presets:
        raise ValidationError("Add at least one word to find, or turn on a preset.")
    fill = (0, 0, 0) if opts.fill == "black" else (1, 1, 1)
    count = 0
    with fitz.open(src) as doc:
        if doc.needs_pass:
            raise ValidationError("This PDF is password-protected. Unlock it first.")
        for page in doc:
            hits = 0
            for needle in _matches(page.get_text("text"), opts):
                for rect in page.search_for(needle):
                    page.add_redact_annot(rect, fill=fill)
                    hits += 1
            if hits:
                page.apply_redactions()
                count += hits
        doc.save(out, garbage=3, deflate=True)
    return count


# --------------------------------------------------------------------------- preflight
_PT_TO_MM = 25.4 / 72.0
_SEPARATION = re.compile(r"/Separation\s*/([^\s/\[\]<>()]+)")


def preflight_report(src: Path, opts: PreflightOptions) -> dict:
    """Printer-style checks: bleed, image resolution and colour, fonts, hairlines, spot colours."""
    issues: list[dict] = []
    pages: list[dict] = []
    fonts: dict[str, dict] = {}
    spots: set[str] = set()
    rgb_pages: set[int] = set()
    transparency = False
    with fitz.open(src) as doc:
        if doc.needs_pass:
            raise ValidationError("This PDF is password-protected. Unlock it first.")
        sizes: set[tuple[int, int]] = set()
        for page in doc:
            n = page.number + 1
            media, trim = page.mediabox, page.trimbox
            bleed = max(0.0, min(trim.x0 - media.x0, trim.y0 - media.y0, media.x1 - trim.x1, media.y1 - trim.y1) * _PT_TO_MM)
            w_mm, h_mm = round(trim.width * _PT_TO_MM, 1), round(trim.height * _PT_TO_MM, 1)
            sizes.add((round(w_mm), round(h_mm)))
            min_ppi: float | None = None
            for img in page.get_images(full=True):
                xref, smask, iw, ih, _bpc, cs = img[0], img[1], img[2], img[3], img[4], img[5]
                if smask:
                    transparency = True
                if "RGB" in str(cs).upper():
                    rgb_pages.add(n)
                for rect in page.get_image_rects(xref):
                    if rect.width > 1 and rect.height > 1:
                        ppi = min(iw / (rect.width / 72.0), ih / (rect.height / 72.0))
                        min_ppi = ppi if min_ppi is None else min(min_ppi, ppi)
            hair = sum(
                1
                for d in page.get_drawings()
                if d.get("type") in ("s", "fs") and d.get("width") is not None and d["width"] < opts.min_line_pt
            )
            for f in page.get_fonts(full=True):
                base = str(f[3])
                name = base.split("+", 1)[-1] or str(f[4])
                fonts.setdefault(name, {"name": name, "embedded": f[1] not in ("n/a", ""), "subset": "+" in base[:8]})
            if opts.want_bleed_mm > 0 and bleed + 0.05 < opts.want_bleed_mm:
                issues.append({"severity": "error", "page": n, "message": f"Bleed is {bleed:.1f} mm, {opts.want_bleed_mm:g} mm needed."})
            if min_ppi is not None and min_ppi < opts.min_ppi:
                sev = "error" if min_ppi < opts.min_ppi * 0.6 else "warn"
                issues.append({"severity": sev, "page": n, "message": f"Image at {min_ppi:.0f} ppi, below {opts.min_ppi:.0f} ppi; it may print soft."})
            if hair:
                issues.append({"severity": "warn", "page": n, "message": f"{hair} lines thinner than {opts.min_line_pt:g} pt may not print."})
            if page.rotation:
                issues.append({"severity": "info", "page": n, "message": f"Page carries a {page.rotation}° rotation flag."})
            pages.append(
                {
                    "index": page.number,
                    "width_mm": w_mm,
                    "height_mm": h_mm,
                    "rotation": page.rotation,
                    "bleed_mm": round(bleed, 1),
                    "min_ppi": None if min_ppi is None else round(min_ppi, 1),
                    "hairlines": hair,
                }
            )
        for xref in range(1, doc.xref_length()):
            try:
                spots.update(_SEPARATION.findall(doc.xref_object(xref, compressed=False)))
            except Exception:  # noqa: BLE001 - unreadable objects are simply skipped
                continue
    if len(sizes) > 1:
        issues.append({"severity": "warn", "message": "Pages have different sizes."})
    missing = sorted(f["name"] for f in fonts.values() if not f["embedded"])
    if missing:
        issues.append({"severity": "error", "message": f"Fonts not embedded: {', '.join(missing)}."})
    if rgb_pages:
        issues.append({"severity": "info", "message": f"RGB images on pages {', '.join(map(str, sorted(rgb_pages)))} will be converted to CMYK by the printer."})
    if transparency:
        issues.append({"severity": "info", "message": "Transparency is used; ask your printer whether it should be flattened."})
    spot_list = sorted(s for s in spots if s not in ("All", "None"))
    return {"engine": "worker", "pages": pages, "fonts": sorted(fonts.values(), key=lambda f: f["name"]), "spot_colors": spot_list, "issues": issues}


# --------------------------------------------------------------------------- hairlines
def _thicken(stream_owner, pdf, min_pt: float) -> int:
    import pikepdf

    changed = 0
    ops = []
    for operands, op in pikepdf.parse_content_stream(stream_owner):
        if str(op) == "w" and operands and float(operands[0]) < min_pt:
            operands = [min_pt]
            changed += 1
        ops.append(pikepdf.ContentStreamInstruction(operands, op))
    if changed:
        data = pikepdf.unparse_content_stream(ops)
        if isinstance(stream_owner, pikepdf.Page):
            stream_owner.obj.Contents = pdf.make_stream(data)
        else:
            stream_owner.write(data)
    return changed


def fix_hairlines(src: Path, out: Path, min_pt: float) -> int:
    """Raise every stroke width below `min_pt` (page and form XObject content). Returns lines changed."""
    import pikepdf

    total = 0
    try:
        pdf = pikepdf.open(src)
    except pikepdf.PasswordError as exc:
        raise ValidationError("This PDF is password-protected. Unlock it first.") from exc
    with pdf:
        seen: set[tuple[int, int]] = set()
        for page in pdf.pages:
            total += _thicken(page, pdf, min_pt)
            xobjects = page.obj.get("/Resources", {}).get("/XObject", {})
            for _, xo in xobjects.items():
                key = xo.objgen
                if key in seen or xo.get("/Subtype") != "/Form":
                    continue
                seen.add(key)
                total += _thicken(xo, pdf, min_pt)
        pdf.save(out)
    return total


# --------------------------------------------------------------------------- grayscale
async def grayscale_pdf(src: Path, out: Path) -> Path:
    """Convert to DeviceGray with Ghostscript, keeping text and vectors as they are."""
    from omniforge.capabilities import detect_capabilities
    from omniforge.exceptions import CapabilityError, ProcessingError
    from omniforge.utils.subprocess_runner import run_command

    gs = detect_capabilities().ghostscript
    if not gs:
        raise CapabilityError("Ghostscript is not installed on this worker.")
    code, _out, err = await run_command(
        [
            gs,
            "-dSAFER",
            "-dBATCH",
            "-dNOPAUSE",
            "-sDEVICE=pdfwrite",
            "-sColorConversionStrategy=Gray",
            "-dProcessColorModel=/DeviceGray",
            "-dCompatibilityLevel=1.5",
            f"-sOutputFile={out}",
            str(src),
        ],
        timeout_sec=300,
    )
    if code != 0 or not out.exists():
        raise ProcessingError(f"Ghostscript could not convert this PDF: {err[-300:]}")
    return out
