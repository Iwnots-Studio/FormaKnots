"""Multi-step workflow pipeline orchestration service."""

from __future__ import annotations

import time
import zipfile
from pathlib import Path
from typing import Any

from omniforge.exceptions import ValidationError
from omniforge.schemas import (
    DocumentConvertOptions,
    ImageBgRemoveOptions,
    ImageProcessOptions,
    MediaProcessOptions,
    OcrOptions,
    PdfCompressOptions,
    PdfLayoutOptions,
    PdfPageNumberOptions,
    PdfProtectOptions,
    PdfRepositionOptions,
    PdfUpscaleOptions,
    PdfWatermarkOptions,
    PipelineStep,
    PipelineStepReport,
)
from omniforge.services.archive_service import optimize_archive, pack_files_to_zip
from omniforge.services.bg_remover import remove_background
from omniforge.services.favicon_service import generate_favicon_pack
from omniforge.services.image_service import images_to_pdf, process_image
from omniforge.services.media_service import process_media
from omniforge.services.ocr_service import run_ocr
from omniforge.services.office_service import convert_document, convert_to_pdf
from omniforge.services.pdf_service import (
    add_page_numbers,
    compress_pdf,
    crop_and_nup_pdf,
    merge_pdfs,
    open_fitz_pdf,
    organize_pdf,
    parse_page_ranges,
    pdf_to_images,
    protect_pdf,
    reposition_pdf,
    split_pdf,
    unlock_pdf,
    upscale_pdf,
    watermark_pdf,
)
from omniforge.services.privacy_service import strip_metadata


def _total_size(paths: list[Path]) -> int:
    return sum(p.stat().st_size for p in paths if p.exists())


async def execute_pipeline(
    input_paths: list[Path],
    steps: list[PipelineStep],
    workspace: Path,
) -> tuple[Path, list[PipelineStepReport]]:
    """Run an ordered list of operations sequentially without intermediate downloads.

    Args:
        input_paths: Uploaded source files.
        steps: Ordered workflow pipeline steps.
        workspace: Temporary working directory for intermediate artifacts.

    Returns:
        Tuple of ``(final_output_path, list_of_step_reports)``.
    """
    if not input_paths:
        raise ValidationError("At least one input file is required.")
    if not steps:
        raise ValidationError("Pipeline must contain at least one step.")

    current_files = list(input_paths)
    reports: list[PipelineStepReport] = []

    for idx, step in enumerate(steps, start=1):
        t0 = time.perf_counter()
        in_bytes = _total_size(current_files)
        step_dir = workspace / f"step_{idx}_{step.operation}"
        step_dir.mkdir(parents=True, exist_ok=True)
        params: dict[str, Any] = step.params
        next_files: list[Path] = []
        notes = ""

        if step.operation == "images_to_pdf":
            pdf_inputs = [p for p in current_files if p.suffix.lower() == ".pdf"]
            img_inputs = [p for p in current_files if p.suffix.lower() != ".pdf"]
            combined: list[Path] = list(pdf_inputs)
            if img_inputs:
                compiled_imgs = step_dir / "compiled_images.pdf"
                images_to_pdf(
                    img_inputs,
                    compiled_imgs,
                    page_size=str(params.get("page_size", "A4")),
                    margin_mm=int(params.get("margin_mm", 10)),
                )
                combined.append(compiled_imgs)
            if len(combined) == 1:
                next_files = combined
            else:
                out_pdf = step_dir / "compiled.pdf"
                merge_pdfs(combined, out_pdf)
                next_files = [out_pdf]
            if not img_inputs:
                notes = "pdf pass-through"

        elif step.operation == "to_pdf":
            opts = DocumentConvertOptions(target_format="pdf", **params)
            for src in current_files:
                dest = step_dir / f"{src.stem}.pdf"
                await convert_to_pdf(src, dest, opts)
                next_files.append(dest)

        elif step.operation == "merge_pdf":
            if len(current_files) == 1:
                next_files = current_files
                notes = "Single PDF passed through."
            else:
                out_pdf = step_dir / "merged.pdf"
                merge_pdfs(current_files, out_pdf)
                next_files = [out_pdf]

        elif step.operation == "split_pdf":
            raw_range = str(params.get("page_range", "") or "").strip()
            page_range = None if not raw_range or raw_range.lower() == "all" else raw_range
            every_n = max(1, int(params.get("every_n", 1)))
            for src in current_files:
                parts = split_pdf(src, step_dir, page_range=page_range, every_n=every_n)
                next_files.extend(parts)
            notes = f"parts={len(next_files)}"

        elif step.operation == "organize_pdf":
            rot_deg = int(params.get("rotate_deg", 90)) % 360
            p_range = str(params.get("page_range", "all") or "all").strip()
            for src in current_files:
                doc = open_fitz_pdf(src)
                try:
                    indices = parse_page_ranges(p_range, len(doc))
                finally:
                    doc.close()
                page_order = [i + 1 for i in indices]
                rotations = {p: rot_deg for p in page_order} if rot_deg else {}
                dest = step_dir / f"{src.stem}_organized.pdf"
                organize_pdf(src, dest, page_order=page_order, rotations=rotations)
                next_files.append(dest)
            notes = f"rotate={rot_deg}deg"

        elif step.operation == "compress_pdf":
            opts_comp = PdfCompressOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}_compressed.pdf"
                meta = await compress_pdf(src, dest, opts_comp)
                notes = f"engine={meta.engine_used}, saved={meta.saved_percent}%"
                next_files.append(dest)

        elif step.operation == "upscale_pdf":
            opts_up = PdfUpscaleOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}_upscaled.pdf"
                meta = await upscale_pdf(src, dest, opts_up)
                notes = f"engine={meta.engine_used}"
                next_files.append(dest)

        elif step.operation == "watermark_pdf":
            opts_wm = PdfWatermarkOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}_watermarked.pdf"
                watermark_pdf(src, dest, opts_wm)
                next_files.append(dest)

        elif step.operation == "page_numbers_pdf":
            opts_pn = PdfPageNumberOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}_numbered.pdf"
                add_page_numbers(src, dest, opts_pn)
                next_files.append(dest)

        elif step.operation == "pdf_layout":
            opts_lay = PdfLayoutOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}_layout.pdf"
                crop_and_nup_pdf(src, dest, opts_lay)
                next_files.append(dest)

        elif step.operation == "reposition_pdf":
            opts_repo = PdfRepositionOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}_repositioned.pdf"
                reposition_pdf(src, dest, opts_repo)
                next_files.append(dest)

        elif step.operation == "strip_metadata":
            for src in current_files:
                dest = step_dir / f"{src.stem}_clean{src.suffix}"
                res = await strip_metadata(src, dest)
                notes = f"removed={res['removed_fields']} fields"
                next_files.append(dest)

        elif step.operation == "protect_pdf":
            opts_prot = PdfProtectOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}_protected.pdf"
                protect_pdf(src, dest, opts_prot)
                next_files.append(dest)

        elif step.operation == "unlock_pdf":
            pw = str(params.get("password", ""))
            if not pw:
                raise ValidationError("Password is required for unlock_pdf pipeline step.")
            for src in current_files:
                dest = step_dir / f"{src.stem}_unlocked.pdf"
                unlock_pdf(src, dest, pw)
                next_files.append(dest)

        elif step.operation == "convert_image":
            opts_img = ImageProcessOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}.{opts_img.output_format}"
                await process_image(src, dest, opts_img)
                next_files.append(dest)

        elif step.operation == "remove_background":
            opts_bg = ImageBgRemoveOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}_nobg.{opts_bg.output_format}"
                meta_bg = await remove_background(src, dest, opts_bg)
                notes = f"engine={meta_bg.engine_used}"
                next_files.append(dest)

        elif step.operation == "generate_favicon":
            app_name = str(params.get("app_name", "FormaKnot App"))
            short_name = str(params.get("short_name", "FormaKnot"))
            theme_color = str(params.get("theme_color", "#2563EB"))
            background_color = str(params.get("background_color", "#F8FAFC"))
            for src in current_files:
                dest = step_dir / f"{src.stem}_favicon_pack.zip"
                await generate_favicon_pack(
                    src,
                    dest,
                    app_name=app_name,
                    short_name=short_name,
                    theme_color=theme_color,
                    background_color=background_color,
                )
                next_files.append(dest)

        elif step.operation == "convert_document":
            opts_doc = DocumentConvertOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}.{opts_doc.target_format}"
                engine_doc = await convert_document(src, dest, opts_doc)
                notes = f"engine={engine_doc}"
                next_files.append(dest)

        elif step.operation == "ocr_extract":
            opts_ocr = OcrOptions(**params)
            ext = "pdf" if opts_ocr.output_format == "searchable_pdf" else opts_ocr.output_format
            for src in current_files:
                dest = step_dir / f"{src.stem}_ocr.{ext}"
                engine_ocr = await run_ocr(src, dest, opts_ocr)
                notes = f"engine={engine_ocr}"
                next_files.append(dest)

        elif step.operation == "pdf_to_images":
            fmt = str(params.get("fmt", "png"))
            dpi = int(params.get("dpi", 150))
            page_range = str(params.get("page_range", "all"))
            upscale_factor = float(params.get("upscale_factor", 1.0))
            upscale_mode = str(params.get("upscale_mode", "lanczos_sharp"))
            for src in current_files:
                imgs = pdf_to_images(
                    src,
                    step_dir,
                    fmt=fmt,
                    dpi=dpi,
                    page_range=page_range,
                    upscale_factor=upscale_factor,
                    upscale_mode=upscale_mode,
                )
                next_files.extend(imgs)

        elif step.operation == "process_media":
            opts_media = MediaProcessOptions(**params)
            for src in current_files:
                dest = step_dir / f"{src.stem}_processed.{opts_media.output_format}"
                meta_media = await process_media(src, dest, opts_media)
                notes = f"engine={meta_media.engine_used}"
                next_files.append(dest)

        elif step.operation == "optimize_archive":
            for src in current_files:
                dest = step_dir / f"{src.stem}_optimized.zip"
                info_arc = await optimize_archive(
                    src,
                    dest,
                    step_dir,
                    image_quality=int(params.get("image_quality", 78)),
                    convert_images_to=str(params.get("convert_images_to", "keep")),
                    pdf_mode=str(params.get("pdf_mode", "strong")),
                    strip_metadata=bool(params.get("strip_metadata", True)),
                    upscale_factor=float(params.get("upscale_factor", 1.0)),
                )
                notes = f"entries={info_arc['processed_entries']}"
                next_files.append(dest)

        elif step.operation == "pack_archive":
            raw_name = Path(str(params.get("archive_name", "formaknot_bundle.zip"))).name
            zip_name = raw_name if raw_name.lower().endswith(".zip") else f"{raw_name}.zip"
            out_zip = step_dir / zip_name
            pack_files_to_zip(current_files, out_zip)
            next_files = [out_zip]
            notes = f"bundled={len(current_files)} file(s)"

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        out_bytes = _total_size(next_files)
        reports.append(
            PipelineStepReport(
                step_index=idx,
                operation=step.operation,
                input_bytes=in_bytes,
                output_bytes=out_bytes,
                duration_ms=elapsed_ms,
                notes=notes,
            )
        )
        current_files = next_files

    if len(current_files) == 1:
        return current_files[0], reports

    bundle_path = workspace / "formaknot_pipeline_output.zip"
    with zipfile.ZipFile(bundle_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in current_files:
            zf.write(file_path, arcname=file_path.name)
    return bundle_path, reports
