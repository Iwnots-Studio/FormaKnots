"""Print Studio worker fallback: render a browser-computed imposition plan."""

from __future__ import annotations

import json
from pathlib import Path

import pymupdf as fitz
import pytest
from fastapi.testclient import TestClient

from omniforge.schemas import PrintPlan
from omniforge.services.print_service import render_plan

W, H = 200.0, 300.0  # source page, pt


def _source(tmp_path: Path, labels: list[str], rotate: int = 0) -> Path:
    doc = fitz.open()
    for label in labels:
        page = doc.new_page(width=W, height=H)
        page.insert_text((10, 30), label, fontsize=18)  # near the top-left (y-down)
        if rotate:
            page.set_rotation(rotate)
    path = tmp_path / "src.pdf"
    doc.save(path)
    doc.close()
    return path


def _words(path: Path, page: int = 0) -> dict[str, fitz.Rect]:
    with fitz.open(path) as doc:
        return {w[4]: fitz.Rect(w[:4]) for w in doc[page].get_text("words")}


def _placement(src: int, x: float, y: float, rotate: int = 0, clip=None, dest_wh=None) -> dict:
    clip = clip or {"x": 0, "y": 0, "w": W, "h": H}
    w, h = dest_wh or ((clip["h"], clip["w"]) if rotate in (90, 270) else (clip["w"], clip["h"]))
    return {"src": src, "clip": clip, "dest": {"x": x, "y": y, "w": w, "h": h}, "rotate": rotate}


def test_two_up_places_pages_left_and_right(tmp_path: Path) -> None:
    src = _source(tmp_path, ["ONE", "TWO"])
    plan = PrintPlan.model_validate(
        {"sheets": [{"w": 2 * W, "h": H, "placements": [_placement(0, 0, 0), _placement(1, W, 0)]}]}
    )
    out = render_plan(src, tmp_path / "out.pdf", plan)
    words = _words(out)
    assert words["ONE"].x0 < W < words["TWO"].x0
    # Same position within each half, top-left as in the source.
    assert words["ONE"].y0 == pytest.approx(words["TWO"].y0, abs=0.5)
    assert words["ONE"].y0 < 40


def test_clockwise_rotation_moves_top_left_to_top_right(tmp_path: Path) -> None:
    src = _source(tmp_path, ["TL"])
    plan = PrintPlan.model_validate({"sheets": [{"w": H, "h": W, "placements": [_placement(0, 0, 0, rotate=90)]}]})
    out = render_plan(src, tmp_path / "rot.pdf", plan)
    tl = _words(out)["TL"]
    assert tl.x0 > H * 0.75 and tl.y1 < W * 0.5


def test_bleed_past_source_edge_is_not_stretched(tmp_path: Path) -> None:
    src = _source(tmp_path, ["MARK"])
    b = 9.0
    plain = PrintPlan.model_validate({"sheets": [{"w": W + 2 * b, "h": H + 2 * b, "placements": [_placement(0, b, b)]}]})
    bled = PrintPlan.model_validate(
        {
            "sheets": [
                {
                    "w": W + 2 * b,
                    "h": H + 2 * b,
                    "placements": [_placement(0, 0, 0, clip={"x": -b, "y": -b, "w": W + 2 * b, "h": H + 2 * b})],
                }
            ]
        }
    )
    a = _words(render_plan(src, tmp_path / "a.pdf", plain))["MARK"]
    c = _words(render_plan(src, tmp_path / "c.pdf", bled))["MARK"]
    assert a.x0 == pytest.approx(c.x0, abs=0.5)
    assert a.y0 == pytest.approx(c.y0, abs=0.5)
    assert a.width == pytest.approx(c.width, abs=0.5)


def test_rotated_source_is_placed_as_displayed(tmp_path: Path) -> None:
    # /Rotate 90: displayed page is 300 x 200 with the label at the top-right.
    src = _source(tmp_path, ["R"], rotate=90)
    plan = PrintPlan.model_validate(
        {"sheets": [{"w": H, "h": W, "placements": [_placement(0, 0, 0, clip={"x": 0, "y": 0, "w": H, "h": W})]}]}
    )
    r = _words(render_plan(src, tmp_path / "r.pdf", plan))["R"]
    assert r.x0 > H * 0.75 and r.y1 < W * 0.5


def test_marks_and_boxes_are_written(tmp_path: Path) -> None:
    src = _source(tmp_path, ["CARD"])
    plan = PrintPlan.model_validate(
        {
            "sheets": [
                {
                    "w": W + 60,
                    "h": H + 60,
                    "placements": [_placement(0, 30, 30)],
                    "marks": [
                        {"kind": "line", "x": 30, "y": H + 40, "x2": 30, "y2": H + 55, "width": 0.25},
                        {"kind": "line", "x": 130, "y": H + 40, "x2": 130, "y2": H + 55, "dash": [3, 2]},
                        {"kind": "target", "x": 130, "y": 12, "r": 6},
                        {"kind": "patch", "x": 40, "y": H + 42, "w": 8, "h": 8, "cmyk": [1, 0, 0, 0]},
                        {"kind": "text", "x": 30, "y": 6, "size": 6, "text": "slug-info"},
                    ],
                    "trim_box": {"x": 30, "y": 30, "w": W, "h": H},
                    "bleed_box": {"x": 27, "y": 27, "w": W + 6, "h": H + 6},
                }
            ]
        }
    )
    out = render_plan(src, tmp_path / "m.pdf", plan)
    with fitz.open(out) as doc:
        page = doc[0]
        assert page.trimbox.width == pytest.approx(W, abs=0.01)
        assert page.bleedbox.width == pytest.approx(W + 6, abs=0.01)
        assert len(page.get_drawings()) >= 4
        assert "slug-info" in page.get_text()


def test_endpoint_renders_and_rejects_bad_plans(client: TestClient, tmp_path: Path) -> None:
    src = _source(tmp_path, ["ONE"]).read_bytes()
    ok = {"sheets": [{"w": W, "h": H, "placements": [_placement(0, 0, 0)]}]}
    r = client.post(
        "/api/v1/pdf/render-plan",
        files={"file": ("src.pdf", src, "application/pdf")},
        data={"plan_json": json.dumps(ok)},
    )
    assert r.status_code == 200, r.text
    assert r.content.startswith(b"%PDF")

    bad_plans = [
        {"sheets": [{"w": W, "h": H, "placements": [_placement(5, 0, 0)]}]},  # page out of range
        {"sheets": [{"w": W, "h": H, "placements": [], "evil": 1}]},  # unknown key
        {"sheets": [{"w": 1e9, "h": H}]},  # absurd sheet size
        {"sheets": []},  # nothing to render
    ]
    for bad in bad_plans:
        r = client.post(
            "/api/v1/pdf/render-plan",
            files={"file": ("src.pdf", src, "application/pdf")},
            data={"plan_json": json.dumps(bad)},
        )
        assert 400 <= r.status_code < 500, (bad, r.status_code)

    nan = '{"sheets":[{"w":NaN,"h":300}]}'
    r = client.post(
        "/api/v1/pdf/render-plan",
        files={"file": ("src.pdf", src, "application/pdf")},
        data={"plan_json": nan},
    )
    assert 400 <= r.status_code < 500
