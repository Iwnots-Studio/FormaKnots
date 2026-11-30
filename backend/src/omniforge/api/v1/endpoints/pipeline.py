"""Multi-step workflow pipeline execution endpoint."""

from __future__ import annotations

import json
from typing import Annotated

from fastapi import APIRouter, File, Form, Response, UploadFile

from omniforge.exceptions import ValidationError
from omniforge.schemas import PipelineStep
from omniforge.services.pipeline_service import execute_pipeline
from omniforge.services.storage import guess_mime, job_workspace, save_upload

router = APIRouter(prefix="/pipeline", tags=["pipeline"])


@router.post("/execute")
async def execute_pipeline_endpoint(
    files: Annotated[list[UploadFile], File(...)],
    steps_json: Annotated[str, Form(...)],
) -> Response:
    """Execute an ordered chain of FormaKnot steps and stream the final artifact."""
    try:
        raw_steps = json.loads(steps_json)
        steps = [PipelineStep(**s) for s in raw_steps]
    except Exception as exc:
        raise ValidationError(f"Invalid pipeline steps payload: {exc}") from exc

    with job_workspace("pipeline") as ws:
        saved = [await save_upload(f, ws, f"input_{i}.bin") for i, f in enumerate(files, start=1)]
        final_path, reports = await execute_pipeline(saved, steps, ws)
        report_json = json.dumps([r.model_dump() for r in reports])
        return Response(
            content=final_path.read_bytes(),
            media_type=guess_mime(final_path),
            headers={
                "Content-Disposition": f'attachment; filename="{final_path.name}"',
                "X-Pipeline-Report": report_json,
            },
        )
