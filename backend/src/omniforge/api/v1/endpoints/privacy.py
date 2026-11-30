"""Privacy metadata inspection, stripping, and session purge endpoints."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, File, Response, UploadFile

from omniforge.services.privacy_service import inspect_metadata, strip_metadata
from omniforge.services.storage import (
    guess_mime,
    job_workspace,
    purge_expired_workspaces,
    save_upload,
)

router = APIRouter(prefix="/privacy", tags=["privacy"])


@router.post("/inspect")
async def inspect_metadata_endpoint(
    file: Annotated[UploadFile, File(...)],
) -> dict[str, Any]:
    """Inspect embedded PDF, EXIF, or media metadata fields."""
    with job_workspace("priv_inspect") as ws:
        src = await save_upload(file, ws, "inspect.bin")
        return await inspect_metadata(src)


@router.post("/strip")
async def strip_metadata_endpoint(
    file: Annotated[UploadFile, File(...)],
) -> Response:
    """Permanently strip metadata from PDFs, images, or media files."""
    with job_workspace("priv_strip") as ws:
        src = await save_upload(file, ws, "strip.bin")
        out = ws / f"{src.stem}_clean{src.suffix}"
        report = await strip_metadata(src, out)
        return Response(
            content=out.read_bytes(),
            media_type=guess_mime(out),
            headers={
                "Content-Disposition": f'attachment; filename="{out.name}"',
                "X-Removed-Fields": str(report["removed_fields"]),
            },
        )


@router.delete("/purge")
async def purge_temp_workspaces() -> dict[str, int]:
    """Immediately delete all temporary workspace directories on the worker."""
    removed = purge_expired_workspaces(max_age_seconds=0)
    return {"removed_workspaces": removed}
