"""Archive inspection, creation, and ZIP/TAR batch optimizer API endpoints."""

from __future__ import annotations

import json
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, Response, UploadFile

from omniforge.exceptions import ValidationError
from omniforge.services.archive_service import inspect_archive, optimize_archive, pack_files_to_zip
from omniforge.services.storage import job_workspace, save_upload

router = APIRouter(prefix="/archive", tags=["archive"])


@router.post("/inspect")
async def inspect_archive_endpoint(
    file: Annotated[UploadFile, File(...)],
) -> dict[str, Any]:
    """List files and uncompressed byte sizes inside a ZIP or TAR archive."""
    with job_workspace("arch_inspect") as ws:
        src = await save_upload(file, ws, "archive.zip")
        return await inspect_archive(src)


@router.post("/pack")
async def pack_archive_endpoint(
    files: Annotated[list[UploadFile], File(...)],
) -> Response:
    """Bundle multiple uploaded files into a compressed ZIP archive."""
    with job_workspace("arch_pack") as ws:
        saved = [await save_upload(f, ws, f"file_{i}.bin") for i, f in enumerate(files, start=1)]
        out = ws / "formaknot_bundle.zip"
        pack_files_to_zip(saved, out)
        out_bytes = out.read_bytes()
        return Response(
            content=out_bytes,
            media_type="application/zip",
            headers={
                "Content-Disposition": 'attachment; filename="formaknot_bundle.zip"',
                "X-Output-Bytes": str(len(out_bytes)),
                "X-Engine-Used": "python-zipfile",
            },
        )


@router.post("/optimize")
async def optimize_archive_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Extract archive, optimize contained images/PDFs, and repackage as ZIP."""
    try:
        opts: dict[str, Any] = json.loads(options_json)
    except Exception as exc:
        raise ValidationError(f"Invalid archive options: {exc}") from exc

    with job_workspace("arch_opt") as ws:
        src = await save_upload(file, ws, "archive.zip")
        out_dir = ws / "out"
        out_dir.mkdir()
        out_zip = out_dir / f"{src.stem}_optimized.zip"
        stats = await optimize_archive(
            src,
            out_zip,
            ws,
            image_quality=int(opts.get("image_quality", 78)),
            convert_images_to=str(opts.get("convert_images_to", "keep")),
            pdf_mode=str(opts.get("pdf_mode", "strong")),
            strip_metadata=bool(opts.get("strip_metadata", True)),
            upscale_factor=float(opts.get("upscale_factor", 1.0)),
            upscale_mode=str(opts.get("upscale_mode", "lanczos_sharp")),
        )
        return Response(
            content=out_zip.read_bytes(),
            media_type="application/zip",
            headers={
                "Content-Disposition": f'attachment; filename="{out_zip.name}"',
                "X-Original-Bytes": str(stats["original_bytes"]),
                "X-Output-Bytes": str(stats["output_bytes"]),
                "X-Saved-Percent": str(stats["saved_percent"]),
                "X-Engine-Used": f"archive-opt({stats['optimized_files']}/{stats['total_files']})",
            },
        )
