"""Real-time SSE progress streaming and cancellation endpoints for media jobs."""

from __future__ import annotations

import json
from typing import Annotated

from fastapi import APIRouter, File, Form, Response, UploadFile
from fastapi.responses import StreamingResponse

from omniforge.exceptions import ProcessingError, ValidationError
from omniforge.schemas import MediaProcessOptions
from omniforge.services.job_manager import (
    cancel_media_job,
    cleanup_job,
    get_job,
    start_media_job,
    stream_job_events,
)
from omniforge.services.storage import guess_mime

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.post("/media")
async def create_media_job_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> dict[str, str]:
    """Start an async FFmpeg job and return its ``job_id`` for SSE tracking."""
    try:
        opts = MediaProcessOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid media job options: {exc}") from exc

    raw = await file.read()
    if not raw:
        raise ValidationError("Uploaded media file is empty.")
    job = await start_media_job(raw, file.filename or "media.mp4", opts)
    return {"job_id": job.job_id}


@router.get("/{job_id}/events")
async def stream_media_job_events(job_id: str) -> StreamingResponse:
    """Stream real-time FFmpeg progress percentages and ETA via SSE."""
    get_job(job_id)
    return StreamingResponse(stream_job_events(job_id), media_type="text/event-stream")


@router.post("/{job_id}/cancel")
async def cancel_media_job_endpoint(job_id: str) -> dict[str, bool]:
    """Cancel an active FFmpeg background job."""
    await cancel_media_job(job_id)
    return {"cancelled": True}


@router.get("/{job_id}/download")
async def download_media_job_endpoint(job_id: str) -> Response:
    """Download completed media job artifact and immediately purge workspace."""
    job = get_job(job_id)
    if job.status != "done" or not job.output_path.exists():
        raise ProcessingError(f"Job {job_id} is not ready (status={job.status}).")
    out_bytes = job.output_path.read_bytes()
    out_name = job.output_filename
    orig_bytes = job.original_bytes
    mime = guess_mime(job.output_path)
    cleanup_job(job_id)
    saved_pct = (
        round(max(0, orig_bytes - len(out_bytes)) / orig_bytes * 100.0, 2)
        if orig_bytes > 0
        else 0.0
    )
    return Response(
        content=out_bytes,
        media_type=mime,
        headers={
            "Content-Disposition": f'attachment; filename="{out_name}"',
            "X-Original-Bytes": str(orig_bytes),
            "X-Output-Bytes": str(len(out_bytes)),
            "X-Saved-Percent": str(saved_pct),
            "X-Engine-Used": "ffmpeg-sse-worker",
        },
    )
