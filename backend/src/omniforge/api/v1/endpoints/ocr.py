"""OCR extraction and Searchable PDF API endpoint."""

from __future__ import annotations

import json
from typing import Annotated

from fastapi import APIRouter, File, Form, Response, UploadFile

from omniforge.exceptions import ValidationError
from omniforge.schemas import OcrOptions
from omniforge.services.ocr_service import run_ocr
from omniforge.services.storage import guess_mime, job_workspace, save_upload

router = APIRouter(prefix="/ocr", tags=["ocr"])


@router.post("/extract")
async def ocr_extract_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Extract text (TXT/MD/DOCX) or generate a Searchable PDF via OCR."""
    try:
        opts = OcrOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid OCR options: {exc}") from exc

    ext = "pdf" if opts.output_format == "searchable_pdf" else opts.output_format
    with job_workspace("ocr") as ws:
        src = await save_upload(file, ws, "scan.png")
        out = ws / f"{src.stem}_ocr.{ext}"
        engine = await run_ocr(src, out, opts)
        return Response(
            content=out.read_bytes(),
            media_type=guess_mime(out),
            headers={
                "Content-Disposition": f'attachment; filename="{out.name}"',
                "X-Engine-Used": engine,
            },
        )
