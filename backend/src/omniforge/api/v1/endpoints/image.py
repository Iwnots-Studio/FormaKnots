"""Image conversion, resizing, compression, and images-to-PDF endpoints."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, File, Form, Response, UploadFile

from omniforge.exceptions import ValidationError
from omniforge.schemas import (
    CompressionResultMeta,
    ImageBgRefineOptions,
    ImageBgRemoveOptions,
    ImageProcessOptions,
)
from omniforge.services.bg_remover import refine_background, remove_background
from omniforge.services.image_service import images_to_pdf, process_image
from omniforge.services.storage import guess_mime, job_workspace, save_upload

router = APIRouter(prefix="/image", tags=["image"])


def _image_meta_headers(out: Path, meta: CompressionResultMeta) -> dict[str, str]:
    return {
        "Content-Disposition": f'attachment; filename="{out.name}"',
        "X-Original-Bytes": str(meta.original_bytes),
        "X-Output-Bytes": str(meta.output_bytes),
        "X-Saved-Percent": str(meta.saved_percent),
        "X-Target-Reached": (
            ("true" if meta.target_reached else "false")
            if meta.target_reached is not None
            else "na"
        ),
        "X-Engine-Used": meta.engine_used,
    }


@router.post("/process")
async def process_image_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Convert, resize, strip EXIF, or compress an image (with optional target size)."""
    try:
        opts = ImageProcessOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid image processing options: {exc}") from exc

    with job_workspace("image_proc") as ws:
        src = await save_upload(file, ws, "image.png")
        out_dir = ws / "out"
        out_dir.mkdir()
        out = out_dir / f"{src.stem}.{opts.output_format}"
        meta = await process_image(src, out, opts)
        return Response(
            content=out.read_bytes(),
            media_type=guess_mime(out),
            headers=_image_meta_headers(out, meta),
        )


@router.post("/remove-bg")
async def remove_background_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Remove or replace image background using AI neural segmentation or OpenCV GrabCut."""
    try:
        opts = ImageBgRemoveOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid background removal options: {exc}") from exc

    with job_workspace("image_nobg") as ws:
        src = await save_upload(file, ws, "image.png")
        out_dir = ws / "out"
        out_dir.mkdir()
        out = out_dir / f"{src.stem}_nobg.{opts.output_format}"
        meta = await remove_background(src, out, opts)
        return Response(
            content=out.read_bytes(),
            media_type=guess_mime(out),
            headers=_image_meta_headers(out, meta),
        )


@router.post("/refine-bg")
async def refine_background_endpoint(
    file: Annotated[UploadFile, File(...)],
    mask_file: Annotated[UploadFile, File(...)],
    keep_mask_file: Annotated[UploadFile | None, File()] = None,
    erase_mask_file: Annotated[UploadFile | None, File()] = None,
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Apply interactive restore/remove masks or GrabCut edge snapping over an original image."""
    try:
        opts = ImageBgRefineOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid background refine options: {exc}") from exc

    with job_workspace("image_refine_bg") as ws:
        src = await save_upload(file, ws, "image.png")
        mask = await save_upload(mask_file, ws, "mask.png")
        keep = (
            await save_upload(keep_mask_file, ws, "keep_mask.png")
            if keep_mask_file is not None
            else None
        )
        erase = (
            await save_upload(erase_mask_file, ws, "erase_mask.png")
            if erase_mask_file is not None
            else None
        )
        out_dir = ws / "out"
        out_dir.mkdir()
        out = out_dir / f"{src.stem}_refined.{opts.output_format}"
        meta = await refine_background(
            src, mask, out, opts, keep_mask_path=keep, erase_mask_path=erase
        )
        return Response(
            content=out.read_bytes(),
            media_type=guess_mime(out),
            headers=_image_meta_headers(out, meta),
        )


@router.post("/to-pdf")
async def images_to_pdf_endpoint(
    files: Annotated[list[UploadFile], File(...)],
    page_size: Annotated[str, Form()] = "A4",
    margin_mm: Annotated[int, Form()] = 10,
) -> Response:
    """Combine one or more images into a paginated PDF document."""
    with job_workspace("imgs_to_pdf") as ws:
        saved = [await save_upload(f, ws, f"img_{i}.png") for i, f in enumerate(files, start=1)]
        out = ws / "images_combined.pdf"
        images_to_pdf(saved, out, page_size=page_size, margin_mm=margin_mm)
        return Response(
            content=out.read_bytes(),
            media_type="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="images_combined.pdf"'},
        )
