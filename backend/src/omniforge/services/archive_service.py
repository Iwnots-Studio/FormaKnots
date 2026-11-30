"""Archive inspection, creation, extraction, and batch image/PDF optimization service."""

from __future__ import annotations

import asyncio
import tarfile
import zipfile
from pathlib import Path
from typing import Any

from omniforge.exceptions import ValidationError
from omniforge.schemas import ImageProcessOptions, PdfCompressOptions, PdfUpscaleOptions
from omniforge.services.image_service import process_image
from omniforge.services.pdf_service import compress_pdf, upscale_pdf

_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp", ".tiff"}


def _safe_extract_zip(archive_path: Path, extract_dir: Path) -> list[Path]:
    extracted: list[Path] = []
    base = extract_dir.resolve()
    with zipfile.ZipFile(archive_path, "r") as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            rel = Path(info.filename)
            if rel.is_absolute() or ".." in rel.parts:
                continue
            dest = (base / rel).resolve()
            if not str(dest).startswith(str(base)):
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info, "r") as src_fh, dest.open("wb") as out_fh:
                out_fh.write(src_fh.read())
            extracted.append(dest)
    return extracted


def _safe_extract_tar(archive_path: Path, extract_dir: Path) -> list[Path]:
    extracted: list[Path] = []
    base = extract_dir.resolve()
    with tarfile.open(archive_path, "r:*") as tf:
        for member in tf.getmembers():
            if not member.isfile():
                continue
            rel = Path(member.name)
            if rel.is_absolute() or ".." in rel.parts:
                continue
            dest = (base / rel).resolve()
            if not str(dest).startswith(str(base)):
                continue
            src_fh = tf.extractfile(member)
            if src_fh is None:
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            with src_fh, dest.open("wb") as out_fh:
                out_fh.write(src_fh.read())
            extracted.append(dest)
    return extracted


def _inspect_archive_sync(archive_path: Path) -> list[dict[str, Any]]:
    ext = archive_path.suffix.lower()
    entries: list[dict[str, Any]] = []
    if ext == ".zip":
        with zipfile.ZipFile(archive_path, "r") as zf:
            for info in zf.infolist():
                if not info.is_dir():
                    entries.append(
                        {
                            "name": info.filename,
                            "size": info.file_size,
                            "compressed_size": info.compress_size,
                        }
                    )
        return entries
    if ext in {".tar", ".gz", ".tgz", ".bz2", ".xz"} or archive_path.name.endswith(".tar.gz"):
        with tarfile.open(archive_path, "r:*") as tf:
            for m in tf.getmembers():
                if m.isfile():
                    entries.append({"name": m.name, "size": m.size, "compressed_size": m.size})
        return entries
    raise ValidationError(f"Unsupported archive format: {archive_path.name}")


async def inspect_archive(archive_path: Path) -> dict[str, Any]:
    """Return file listing and byte totals inside a ZIP or TAR archive."""
    entries = await asyncio.to_thread(_inspect_archive_sync, archive_path)
    return {
        "file_count": len(entries),
        "total_uncompressed_bytes": sum(int(e["size"]) for e in entries),
        "entries": entries[:200],
    }


def pack_files_to_zip(input_paths: list[Path], output_zip: Path) -> None:
    """Create a compressed ZIP archive containing all uploaded files."""
    if not input_paths:
        raise ValidationError("At least one file is required to create an archive.")
    with zipfile.ZipFile(output_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for p in input_paths:
            zf.write(p, arcname=p.name)


async def optimize_archive(
    archive_path: Path,
    output_zip: Path,
    workspace: Path,
    *,
    image_quality: int = 78,
    convert_images_to: str = "keep",
    pdf_mode: str = "strong",
    strip_metadata: bool = True,
    upscale_factor: float = 1.0,
    upscale_mode: str = "lanczos_sharp",
) -> dict[str, Any]:
    """Extract a ZIP/TAR archive, optimize all images & PDFs inside, and repack into ZIP."""
    ext = archive_path.suffix.lower()
    extract_dir = workspace / "extracted"
    out_dir = workspace / "optimized"
    extract_dir.mkdir(exist_ok=True)
    out_dir.mkdir(exist_ok=True)

    if ext == ".zip":
        files = await asyncio.to_thread(_safe_extract_zip, archive_path, extract_dir)
    elif ext in {".tar", ".gz", ".tgz"} or archive_path.name.endswith(".tar.gz"):
        files = await asyncio.to_thread(_safe_extract_tar, archive_path, extract_dir)
    else:
        raise ValidationError("Archive optimizer supports .zip, .tar, .tar.gz, and .tgz files.")

    if not files:
        raise ValidationError("Archive contains no extractable files.")

    optimized_count = 0
    original_total = archive_path.stat().st_size

    with zipfile.ZipFile(output_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for src in files:
            rel = src.relative_to(extract_dir)
            suffix = src.suffix.lower()
            target_path = out_dir / rel
            target_path.parent.mkdir(parents=True, exist_ok=True)

            if suffix in _IMAGE_EXTS:
                fmt = (
                    suffix.lstrip(".")
                    if convert_images_to == "keep"
                    else convert_images_to.lower()
                )
                if fmt == "jpeg":
                    fmt = "jpg"
                target_img = target_path.with_suffix(f".{fmt}")
                opts = ImageProcessOptions(
                    output_format=fmt,  # type: ignore[arg-type]
                    mode="custom",
                    quality=image_quality,
                    strip_exif=strip_metadata,
                    upscale_factor=upscale_factor,
                    upscale_mode=upscale_mode,  # type: ignore[arg-type]
                )
                await process_image(src, target_img, opts)
                zf.write(target_img, arcname=str(rel.with_suffix(f".{fmt}")))
                optimized_count += 1
            elif suffix == ".pdf" and pdf_mode != "none":
                if pdf_mode == "upscale":
                    eff_scale = upscale_factor if upscale_factor > 1.0 else 2.0
                    up_opts = PdfUpscaleOptions(
                        scale_factor=max(1.5, min(3.0, eff_scale)),
                        upscale_mode=upscale_mode,  # type: ignore[arg-type]
                    )
                    await upscale_pdf(src, target_path, up_opts)
                else:
                    mode_val = pdf_mode if pdf_mode in {"basic", "strong"} else "strong"
                    pdf_opts = PdfCompressOptions(
                        mode=mode_val,  # type: ignore[arg-type]
                        strip_metadata=strip_metadata,
                    )
                    await compress_pdf(src, target_path, pdf_opts)
                zf.write(target_path, arcname=str(rel))
                optimized_count += 1
            else:
                zf.write(src, arcname=str(rel))

    output_bytes = output_zip.stat().st_size
    saved = max(0, original_total - output_bytes)
    pct = round((saved / original_total) * 100.0, 2) if original_total > 0 else 0.0
    return {
        "original_bytes": original_total,
        "output_bytes": output_bytes,
        "saved_percent": pct,
        "total_files": len(files),
        "optimized_files": optimized_count,
    }
