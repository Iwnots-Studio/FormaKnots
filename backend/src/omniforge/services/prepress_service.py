"""Prepress and document-hygiene operations that need PyMuPDF (worker side)."""

from __future__ import annotations

import re
from pathlib import Path

import pymupdf as fitz

from omniforge.exceptions import ValidationError
from omniforge.schemas import RedactSearchOptions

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
