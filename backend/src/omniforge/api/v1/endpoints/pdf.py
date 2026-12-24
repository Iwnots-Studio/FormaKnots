"""PDF endpoints: compress, merge, split, organize, watermark, studio, redact, and security."""

from __future__ import annotations

import json
import zipfile
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, Response, UploadFile

from omniforge.exceptions import ValidationError
from omniforge.schemas import (
    PdfCompressOptions,
    PdfLayoutOptions,
    PdfPageNumberOptions,
    PdfProtectOptions,
    PdfRedactionBox,
    PdfRepositionOptions,
    PdfUpscaleOptions,
    PdfWatermarkOptions,
    HairlineOptions,
    PreflightOptions,
    PrintPlan,
    RedactSearchOptions,
)
from omniforge.services.pdf_service import (
    add_page_numbers,
    compare_pdfs,
    compress_pdf,
    crop_and_nup_pdf,
    fill_pdf_forms,
    inspect_pdf_forms,
    merge_pdfs,
    organize_pdf,
    pdf_to_images,
    protect_pdf,
    redact_pdf,
    reposition_pdf,
    split_pdf,
    stamp_pdf,
    unlock_pdf,
    upscale_pdf,
    watermark_pdf,
)
from omniforge.services.prepress_service import fix_hairlines, grayscale_pdf, preflight_report, redact_search
from omniforge.services.print_service import render_plan
from omniforge.services.storage import job_workspace, save_upload

router = APIRouter(prefix="/pdf", tags=["pdf"])


def _binary_response(
    content: bytes,
    filename: str,
    media_type: str,
    extra_headers: dict[str, str] | None = None,
) -> Response:
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        **(extra_headers or {}),
    }
    return Response(content=content, media_type=media_type, headers=headers)


def _zip_files(paths: list[Path], zip_path: Path) -> bytes:
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in paths:
            zf.write(p, arcname=p.name)
    return zip_path.read_bytes()


@router.post("/compress")
async def compress_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Compress a PDF using basic, strong, target_size, or custom parameters."""
    try:
        opts = PdfCompressOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid compression options: {exc}") from exc

    with job_workspace("pdf_compress") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_compressed.pdf"
        meta = await compress_pdf(src, out, opts)
        return _binary_response(
            out.read_bytes(),
            out.name,
            "application/pdf",
            {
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


@router.post("/merge")
async def merge_pdf_endpoint(
    files: Annotated[list[UploadFile], File(...)],
) -> Response:
    """Merge two or more PDFs in uploaded order."""
    with job_workspace("pdf_merge") as ws:
        saved = [await save_upload(f, ws, f"part_{i}.pdf") for i, f in enumerate(files, start=1)]
        out = ws / "merged.pdf"
        merge_pdfs(saved, out)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/split")
async def split_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    page_range: Annotated[str | None, Form()] = None,
    every_n: Annotated[int | None, Form()] = None,
) -> Response:
    """Split PDF by explicit page range or fixed page intervals."""
    with job_workspace("pdf_split") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out_dir = ws / "parts"
        out_dir.mkdir()
        parts = split_pdf(src, out_dir, page_range=page_range, every_n=every_n)
        if len(parts) == 1:
            return _binary_response(parts[0].read_bytes(), parts[0].name, "application/pdf")
        bundle = _zip_files(parts, ws / f"{src.stem}_split.zip")
        return _binary_response(bundle, f"{src.stem}_split.zip", "application/zip")


@router.post("/organize")
async def organize_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    page_order_json: Annotated[str, Form(...)],
    rotations_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Reorder, remove, and rotate pages inside a PDF."""
    try:
        order: list[int] = json.loads(page_order_json)
        raw_rot: dict[str, int] = json.loads(rotations_json)
        rotations = {int(k): int(v) for k, v in raw_rot.items()}
    except Exception as exc:
        raise ValidationError(f"Invalid page order or rotations payload: {exc}") from exc

    with job_workspace("pdf_organize") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_organized.pdf"
        organize_pdf(src, out, page_order=order, rotations=rotations)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/watermark")
async def watermark_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form(...)],
) -> Response:
    """Apply a customized text watermark to selected PDF pages."""
    try:
        opts = PdfWatermarkOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid watermark options: {exc}") from exc

    with job_workspace("pdf_watermark") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_watermarked.pdf"
        watermark_pdf(src, out, opts)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/studio-export")
async def studio_export_endpoint(
    file: Annotated[UploadFile, File(...)],
    annotations_json: Annotated[str, Form()] = "[]",
    redactions_json: Annotated[str, Form()] = "[]",
    page_order_json: Annotated[str | None, Form()] = None,
    rotations_json: Annotated[str, Form()] = "{}",
    stamp_files: Annotated[list[UploadFile] | None, File()] = None,
) -> Response:
    """Apply studio edits (reorder/rotate, text & eSign stamps, and permanent redactions)."""
    try:
        annotations: list[dict[str, Any]] = json.loads(annotations_json)
        redactions = [PdfRedactionBox(**item) for item in json.loads(redactions_json)]
        page_order: list[int] | None = (
            json.loads(page_order_json) if page_order_json else None
        )
        rotations = {int(k): int(v) for k, v in json.loads(rotations_json).items()}
    except Exception as exc:
        raise ValidationError(f"Invalid studio payload: {exc}") from exc

    with job_workspace("pdf_studio") as ws:
        current = await save_upload(file, ws, "input.pdf")
        if page_order is not None:
            organized = ws / "step_organized.pdf"
            organize_pdf(current, organized, page_order=page_order, rotations=rotations)
            current = organized

        stamp_map: dict[str, Path] = {}
        for sf in stamp_files or []:
            key = Path(sf.filename or "stamp.png").name
            stamp_map[key] = await save_upload(sf, ws, key)

        if annotations:
            stamped = ws / "step_stamped.pdf"
            stamp_pdf(current, stamped, annotations, stamp_map)
            current = stamped

        if redactions:
            redacted = ws / "step_redacted.pdf"
            redact_pdf(current, redacted, redactions)
            current = redacted

        out_name = f"{Path(file.filename or 'document').stem}_edited.pdf"
        return _binary_response(current.read_bytes(), out_name, "application/pdf")


@router.post("/protect")
async def protect_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form(...)],
) -> Response:
    """Encrypt a PDF with AES-256 password protection."""
    try:
        opts = PdfProtectOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid protection options: {exc}") from exc

    with job_workspace("pdf_protect") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_protected.pdf"
        protect_pdf(src, out, opts)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/unlock")
async def unlock_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    password: Annotated[str, Form(...)],
) -> Response:
    """Decrypt a password-protected PDF."""
    with job_workspace("pdf_unlock") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_unlocked.pdf"
        unlock_pdf(src, out, password)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/to-images")
async def pdf_to_images_endpoint(
    file: Annotated[UploadFile, File(...)],
    fmt: Annotated[str, Form()] = "png",
    dpi: Annotated[int, Form()] = 150,
    page_range: Annotated[str, Form()] = "all",
    upscale_factor: Annotated[float, Form()] = 1.0,
    upscale_mode: Annotated[str, Form()] = "lanczos_sharp",
) -> Response:
    """Export PDF pages as individual image or ZIP bundle with optional upscaling."""
    with job_workspace("pdf_images") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out_dir = ws / "images"
        out_dir.mkdir()
        imgs = pdf_to_images(
            src,
            out_dir,
            fmt=fmt,
            dpi=dpi,
            page_range=page_range,
            upscale_factor=upscale_factor,
            upscale_mode=upscale_mode,
        )
        if len(imgs) == 1:
            mime = f"image/{'jpeg' if fmt.lower() in {'jpg', 'jpeg'} else fmt.lower()}"
            return _binary_response(imgs[0].read_bytes(), imgs[0].name, mime)
        bundle = _zip_files(imgs, ws / f"{src.stem}_pages.zip")
        return _binary_response(bundle, f"{src.stem}_pages.zip", "application/zip")


@router.post("/upscale")
async def upscale_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Upscale PDF pages and enhance scan clarity via OpenCV + PyMuPDF."""
    try:
        opts = PdfUpscaleOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid PDF upscale options: {exc}") from exc

    with job_workspace("pdf_upscale") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_upscaled.pdf"
        meta = await upscale_pdf(src, out, opts)
        return _binary_response(
            out.read_bytes(),
            out.name,
            "application/pdf",
            {
                "X-Original-Bytes": str(meta.original_bytes),
                "X-Output-Bytes": str(meta.output_bytes),
                "X-Saved-Percent": str(meta.saved_percent),
                "X-Engine-Used": meta.engine_used,
            },
        )


@router.post("/page-numbers")
async def page_numbers_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Add formatted page numbers across all pages of a PDF."""
    try:
        opts = PdfPageNumberOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid page number options: {exc}") from exc

    with job_workspace("pdf_nums") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_numbered.pdf"
        add_page_numbers(src, out, opts)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/layout")
async def layout_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Crop margins and/or impose 2-up / 4-up booklet pages."""
    try:
        opts = PdfLayoutOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid layout options: {exc}") from exc

    with job_workspace("pdf_layout") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_layout.pdf"
        crop_and_nup_pdf(src, out, opts)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/render-plan")
async def render_plan_endpoint(
    file: Annotated[UploadFile, File(...)],
    plan_json: Annotated[str, Form()],
) -> Response:
    """Render a Print Studio imposition plan (computed in the browser) onto new sheets."""
    try:
        plan = PrintPlan.model_validate_json(plan_json)
    except Exception as exc:
        raise ValidationError(f"Invalid print plan: {exc}") from exc

    with job_workspace("pdf_render_plan") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_imposed.pdf"
        render_plan(src, out, plan)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/redact-search")
async def redact_search_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Find words and sensitive patterns and remove them permanently (true redaction)."""
    try:
        opts = RedactSearchOptions.model_validate_json(options_json)
    except Exception as exc:
        raise ValidationError(f"Invalid redaction options: {exc}") from exc

    with job_workspace("pdf_redact_search") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_redacted.pdf"
        count = redact_search(src, out, opts)
        return _binary_response(out.read_bytes(), out.name, "application/pdf", {"X-FormaKnot-Redactions": str(count)})


@router.post("/preflight")
async def preflight_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Printer-style preflight report as JSON."""
    try:
        opts = PreflightOptions.model_validate_json(options_json)
    except Exception as exc:
        raise ValidationError(f"Invalid preflight options: {exc}") from exc
    with job_workspace("pdf_preflight") as ws:
        src = await save_upload(file, ws, "input.pdf")
        report = preflight_report(src, opts)
        return Response(content=json.dumps(report), media_type="application/json")


@router.post("/fix-hairlines")
async def fix_hairlines_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Raise stroke widths below the printable minimum."""
    try:
        opts = HairlineOptions.model_validate_json(options_json)
    except Exception as exc:
        raise ValidationError(f"Invalid hairline options: {exc}") from exc
    with job_workspace("pdf_hairlines") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_lines-fixed.pdf"
        count = fix_hairlines(src, out, opts.min_pt)
        return _binary_response(out.read_bytes(), out.name, "application/pdf", {"X-FormaKnot-Lines-Fixed": str(count)})


@router.post("/grayscale")
async def grayscale_endpoint(file: Annotated[UploadFile, File(...)]) -> Response:
    """Convert colours to grayscale with Ghostscript (text and vectors stay vector)."""
    with job_workspace("pdf_gray") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_gray.pdf"
        await grayscale_pdf(src, out)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/reposition")
async def reposition_pdf_endpoint(
    file: Annotated[UploadFile, File(...)],
    options_json: Annotated[str, Form()] = "{}",
) -> Response:
    """Shift, scale, rotate, align, or re-center PDF page content inside target sheets."""
    try:
        opts = PdfRepositionOptions(**json.loads(options_json))
    except Exception as exc:
        raise ValidationError(f"Invalid reposition options: {exc}") from exc

    with job_workspace("pdf_reposition") as ws:
        src = await save_upload(file, ws, "input.pdf")
        out = ws / f"{src.stem}_repositioned.pdf"
        reposition_pdf(src, out, opts)
        return _binary_response(out.read_bytes(), out.name, "application/pdf")


@router.post("/compare")
async def compare_pdf_endpoint(
    file_a: Annotated[UploadFile, File(...)],
    file_b: Annotated[UploadFile, File(...)],
) -> dict[str, Any]:
    """Compare two PDFs page-by-page returning text diffs and pixel diff highlights."""
    with job_workspace("pdf_compare") as ws:
        pa = await save_upload(file_a, ws, "a.pdf")
        pb = await save_upload(file_b, ws, "b.pdf")
        return compare_pdfs(pa, pb)


@router.post("/forms/inspect")
async def inspect_pdf_forms_endpoint(
    file: Annotated[UploadFile, File(...)],
) -> dict[str, Any]:
    """Inspect interactive AcroForm fields in a PDF."""
    with job_workspace("pdf_forms_in") as ws:
        src = await save_upload(file, ws, "form.pdf")
        fields = inspect_pdf_forms(src)
        return {"field_count": len(fields), "fields": fields}


@router.post("/forms/fill")
async def fill_pdf_forms_endpoint(
    file: Annotated[UploadFile, File(...)],
    values_json: Annotated[str, Form(...)],
    flatten: Annotated[bool, Form()] = False,
) -> Response:
    """Populate AcroForm fields and optionally flatten widgets."""
    try:
        values: dict[str, Any] = json.loads(values_json)
    except Exception as exc:
        raise ValidationError(f"Invalid form values JSON: {exc}") from exc

    with job_workspace("pdf_forms_fill") as ws:
        src = await save_upload(file, ws, "form.pdf")
        out = ws / f"{src.stem}_filled.pdf"
        updated = fill_pdf_forms(src, out, values, flatten=flatten)
        return _binary_response(
            out.read_bytes(),
            out.name,
            "application/pdf",
            {"X-Engine-Used": f"pymupdf-forms({updated})"},
        )
