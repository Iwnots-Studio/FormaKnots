"""Render a browser-computed imposition plan with PyMuPDF (worker fallback for Print Studio)."""

from __future__ import annotations

from pathlib import Path

import pymupdf as fitz

from omniforge.exceptions import ValidationError
from omniforge.schemas import PlanRect, PrintPlan

MAX_TOTAL_PLACEMENTS = 50_000
REGISTRATION = (1.0, 1.0, 1.0, 1.0)  # CMYK: prints on every plate


def _down(r: PlanRect, height: float) -> fitz.Rect:
    """Plan rect (y-up) -> PyMuPDF rect (y-down) on a page of the given height."""
    return fitz.Rect(r.x, height - r.y - r.h, r.x + r.w, height - r.y)


def _sub_dest(inter: fitz.Rect, clip: fitz.Rect, dest: fitz.Rect, rotate: int) -> fitz.Rect:
    """Part of `dest` that the visible part `inter` of `clip` maps to (cw rotation, y-down)."""
    u0 = (inter.x0 - clip.x0) / clip.width
    u1 = (inter.x1 - clip.x0) / clip.width
    v0 = (inter.y0 - clip.y0) / clip.height
    v1 = (inter.y1 - clip.y0) / clip.height
    if rotate == 90:
        nx0, nx1, ny0, ny1 = 1 - v1, 1 - v0, u0, u1
    elif rotate == 180:
        nx0, nx1, ny0, ny1 = 1 - u1, 1 - u0, 1 - v1, 1 - v0
    elif rotate == 270:
        nx0, nx1, ny0, ny1 = v0, v1, 1 - u1, 1 - u0
    else:
        nx0, nx1, ny0, ny1 = u0, u1, v0, v1
    return fitz.Rect(
        dest.x0 + nx0 * dest.width,
        dest.y0 + ny0 * dest.height,
        dest.x0 + nx1 * dest.width,
        dest.y0 + ny1 * dest.height,
    )


def render_plan(src_path: Path, out_path: Path, plan: PrintPlan) -> Path:
    """Draw every sheet of `plan`, placing clipped source pages and printer marks."""
    total = sum(len(s.placements) for s in plan.sheets)
    if total > MAX_TOTAL_PLACEMENTS:
        raise ValidationError(f"Plan too large: {total} placements (max {MAX_TOTAL_PLACEMENTS}).")

    with fitz.open(src_path) as src, fitz.open() as out:
        # Normalise /Rotate so displayed and unrotated coordinates coincide (show_pdf_page
        # ignores the source rotation otherwise).
        for page in src:
            if page.rotation:
                page.remove_rotation()

        for sheet in plan.sheets:
            page = out.new_page(width=sheet.w, height=sheet.h)
            for p in sheet.placements:
                if p.src < 0 or p.clip.w <= 0 or p.clip.h <= 0:
                    continue
                if p.src >= src.page_count:
                    raise ValidationError(f"Plan references page {p.src + 1}, source has {src.page_count}.")
                src_page = src[p.src]
                clip = _down(p.clip, src_page.rect.height)
                inter = clip & src_page.rect
                if inter.is_empty:
                    continue
                dest = _sub_dest(inter, clip, _down(p.dest, sheet.h), p.rotate)
                page.show_pdf_page(dest, src, p.src, clip=inter, rotate=-p.rotate, keep_proportion=False)

            shape = page.new_shape()
            for m in sheet.marks:
                if m.kind == "line":
                    shape.draw_line(fitz.Point(m.x, sheet.h - m.y), fitz.Point(m.x2, sheet.h - m.y2))
                    dashes = f"[{' '.join(f'{d:g}' for d in m.dash)}] 0" if m.dash else None
                    shape.finish(color=REGISTRATION, width=m.width, dashes=dashes)
                elif m.kind == "target":
                    c = fitz.Point(m.x, sheet.h - m.y)
                    shape.draw_circle(c, m.r * 0.6)
                    shape.finish(color=REGISTRATION, width=0.3)
                    shape.draw_circle(c, m.r * 0.3)
                    shape.finish(color=REGISTRATION, fill=REGISTRATION, width=0)
                    shape.draw_line(c - (m.r, 0), c + (m.r, 0))
                    shape.draw_line(c - (0, m.r), c + (0, m.r))
                    shape.finish(color=REGISTRATION, width=0.3)
                elif m.kind == "patch":
                    shape.draw_rect(fitz.Rect(m.x, sheet.h - m.y - m.h, m.x + m.w, sheet.h - m.y))
                    shape.finish(color=None, fill=tuple(min(1.0, max(0.0, v)) for v in m.cmyk), width=0)
            shape.commit()
            for m in sheet.marks:
                if m.kind == "text" and m.text:
                    page.insert_text((m.x, sheet.h - m.y), m.text, fontsize=m.size, color=(0, 0, 0, 1))

            if sheet.bleed_box:
                page.set_bleedbox(_down(sheet.bleed_box, sheet.h) & page.mediabox)
            if sheet.trim_box:
                page.set_trimbox(_down(sheet.trim_box, sheet.h) & page.mediabox)

        out.set_metadata({"producer": "FormaKnot Print Studio (worker)", "creator": "FormaKnot by IWNOTS"})
        out.save(out_path, garbage=3, deflate=True)
    return out_path
