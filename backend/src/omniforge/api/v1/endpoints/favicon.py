"""Favicon and PWA icon pack generator endpoint."""

from __future__ import annotations

import json
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, Response, UploadFile

from omniforge.exceptions import ValidationError
from omniforge.services.favicon_service import generate_favicon_pack
from omniforge.services.storage import job_workspace, save_upload

router = APIRouter(prefix="/favicon", tags=["favicon"])


@router.post("/generate")
async def generate_favicon_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Generate multi-size ICO, PNG app icons, site.webmanifest, and HTML snippet ZIP."""
    try:
        opts: dict[str, Any] = json.loads(options_json)
    except Exception as exc:
        raise ValidationError(f"Invalid favicon options: {exc}") from exc

    with job_workspace("favicon") as ws:
        src = await save_upload(file, ws, "logo.png")
        out_zip = ws / "formaknot_favicon_pack.zip"
        await generate_favicon_pack(
            src,
            out_zip,
            app_name=str(opts.get("app_name", "FormaKnot App")),
            short_name=str(opts.get("short_name", "FormaKnot")),
            theme_color=str(opts.get("theme_color", "#2563EB")),
            background_color=str(opts.get("background_color", "#F8FAFC")),
            upscale_mode=str(opts.get("upscale_mode", "lanczos_sharp")),
        )
        out_bytes = out_zip.read_bytes()
        return Response(
            content=out_bytes,
            media_type="application/zip",
            headers={
                "Content-Disposition": 'attachment; filename="formaknot_favicon_pack.zip"',
                "X-Original-Bytes": str(src.stat().st_size),
                "X-Output-Bytes": str(len(out_bytes)),
                "X-Engine-Used": "pillow-favicon-pack",
            },
        )
