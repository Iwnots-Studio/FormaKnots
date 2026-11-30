"""Two-way document and structured data conversion endpoints."""

from __future__ import annotations

import json
from typing import Annotated

from fastapi import APIRouter, File, Form, Response, UploadFile

from omniforge.exceptions import ValidationError
from omniforge.schemas import DocumentConvertOptions
from omniforge.services.office_service import convert_document
from omniforge.services.storage import guess_mime, job_workspace, save_upload

router = APIRouter(prefix="/convert", tags=["convert"])


@router.post("/document")
async def convert_document_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form(...)],
) -> Response:
    """Convert documents and data files (PDF, DOCX, XLSX, PPTX, MD, HTML, CSV, JSON, TXT)."""
    try:
        opts = DocumentConvertOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid document conversion options: {exc}") from exc

    with job_workspace("doc_convert") as ws:
        src = await save_upload(file, ws, "document")
        out_dir = ws / "out"
        out_dir.mkdir()
        out = out_dir / f"{src.stem}.{opts.target_format}"
        engine = await convert_document(src, out, opts)
        out_bytes = out.read_bytes()
        return Response(
            content=out_bytes,
            media_type=guess_mime(out),
            headers={
                "Content-Disposition": f'attachment; filename="{out.name}"',
                "X-Original-Bytes": str(src.stat().st_size),
                "X-Output-Bytes": str(len(out_bytes)),
                "X-Engine-Used": engine,
            },
        )
