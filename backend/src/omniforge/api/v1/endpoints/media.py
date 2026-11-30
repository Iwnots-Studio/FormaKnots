"""Video and audio compression, conversion, and inspection endpoints."""

from __future__ import annotations

import json
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, Response, UploadFile

from omniforge.exceptions import ValidationError
from omniforge.schemas import MediaProcessOptions
from omniforge.services.media_service import probe_media, process_media
from omniforge.services.storage import guess_mime, job_workspace, save_upload

router = APIRouter(prefix="/media", tags=["media"])


@router.post("/inspect")
async def inspect_media_endpoint(
    file: Annotated[UploadFile, File(...)],
) -> dict[str, Any]:
    """Return duration, streams, dimensions, and bitrate of a media file."""
    with job_workspace("media_probe") as ws:
        src = await save_upload(file, ws, "media.mp4")
        return await probe_media(src)


@router.post("/process")
async def process_media_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Compress, trim, or convert video/audio files via FFmpeg."""
    try:
        opts = MediaProcessOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid media processing options: {exc}") from exc

    with job_workspace("media_proc") as ws:
        src = await save_upload(file, ws, "media.mp4")
        out_dir = ws / "out"
        out_dir.mkdir()
        out = out_dir / f"{src.stem}.{opts.output_format}"
        meta = await process_media(src, out, opts)
        return Response(
            content=out.read_bytes(),
            media_type=guess_mime(out),
            headers={
                "Content-Disposition": f'attachment; filename="{out.name}"',
                "X-Original-Bytes": str(meta.original_bytes),
                "X-Output-Bytes": str(meta.output_bytes),
                "X-Saved-Percent": str(meta.saved_percent),
                "X-Target-Reached": (
                    "true" if meta.target_reached else "false"
                )
                if meta.target_reached is not None
                else "na",
                "X-Engine-Used": meta.engine_used,
            },
        )
