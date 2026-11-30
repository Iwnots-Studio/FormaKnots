"""Tests for metadata inspection, stripping, and manual workspace purge."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient


def test_privacy_inspect_strip_and_purge(
    client: TestClient,
    sample_pdf: Path,
    sample_image_with_exif: Path,
) -> None:
    with sample_pdf.open("rb") as fh:
        inspect_pdf = client.post(
            "/api/v1/privacy/inspect",
            files={"file": ("sample.pdf", fh, "application/pdf")},
        )
    assert inspect_pdf.status_code == 200
    assert inspect_pdf.json()["field_count"] >= 1

    with sample_pdf.open("rb") as fh:
        stripped_pdf = client.post(
            "/api/v1/privacy/strip",
            files={"file": ("sample.pdf", fh, "application/pdf")},
        )
    assert stripped_pdf.status_code == 200
    assert int(stripped_pdf.headers["X-Removed-Fields"]) >= 1

    re_inspect = client.post(
        "/api/v1/privacy/inspect",
        files={"file": ("clean.pdf", stripped_pdf.content, "application/pdf")},
    )
    assert re_inspect.status_code == 200
    assert re_inspect.json()["field_count"] == 0

    with sample_image_with_exif.open("rb") as fh:
        stripped_img = client.post(
            "/api/v1/privacy/strip",
            files={"file": ("photo.jpg", fh, "image/jpeg")},
        )
    assert stripped_img.status_code == 200
    assert int(stripped_img.headers["X-Removed-Fields"]) >= 1

    purge_res = client.delete("/api/v1/privacy/purge")
    assert purge_res.status_code == 200
    assert "removed_workspaces" in purge_res.json()
