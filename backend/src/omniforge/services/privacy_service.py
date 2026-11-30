"""Metadata inspection and privacy stripping service for PDFs, images, and media."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

import pikepdf
from PIL import ExifTags, Image, ImageOps

from omniforge.capabilities import detect_capabilities
from omniforge.exceptions import ProcessingError, ValidationError
from omniforge.utils.subprocess_runner import run_command


def _inspect_sync(input_path: Path) -> dict[str, Any]:
    ext = input_path.suffix.lower()
    if ext == ".pdf":
        try:
            with pikepdf.open(input_path) as pdf:
                docinfo = {str(k): str(v) for k, v in pdf.docinfo.items()}
                has_xmp = "/Metadata" in pdf.Root
                return {
                    "file_type": "pdf",
                    "metadata": docinfo,
                    "has_xmp": has_xmp,
                    "field_count": len(docinfo) + (1 if has_xmp else 0),
                }
        except pikepdf.PasswordError as exc:
            raise ValidationError(
                "This PDF is password-protected. Please unlock it first using "
                "Unlock PDF before inspecting metadata.",
                error_code="pdf_password_required",
            ) from exc

    if ext in {".jpg", ".jpeg", ".png", ".webp", ".tiff", ".avif"}:
        with Image.open(input_path) as img:
            exif_dict: dict[str, str] = {}
            raw_exif = img.getexif()
            for tag_id, val in raw_exif.items():
                tag_name = ExifTags.TAGS.get(tag_id, str(tag_id))
                exif_dict[str(tag_name)] = str(val)[:200]
            text_info = {
                str(k): str(v)[:200]
                for k, v in img.info.items()
                if k not in {"icc_profile", "exif"}
            }
            merged = {**text_info, **exif_dict}
            return {
                "file_type": "image",
                "metadata": merged,
                "field_count": len(merged),
            }

    return {"file_type": ext.lstrip(".") or "binary", "metadata": {}, "field_count": 0}


async def inspect_metadata(input_path: Path) -> dict[str, Any]:
    """Extract embedded metadata tags from PDF, image, or audio/video files."""
    ext = input_path.suffix.lower()
    if ext in {".mp4", ".mov", ".mkv", ".webm", ".avi", ".mp3", ".m4a", ".wav", ".ogg", ".flac"}:
        caps = detect_capabilities()
        if caps.ffprobe:
            code, stdout, _ = await run_command(
                [
                    caps.ffprobe,
                    "-v",
                    "quiet",
                    "-print_format",
                    "json",
                    "-show_format",
                    str(input_path),
                ]
            )
            if code == 0 and stdout.strip():
                parsed = json.loads(stdout)
                tags = parsed.get("format", {}).get("tags", {})
                return {
                    "file_type": "media",
                    "metadata": {str(k): str(v) for k, v in tags.items()},
                    "field_count": len(tags),
                }
    return await asyncio.to_thread(_inspect_sync, input_path)


def _strip_sync(input_path: Path, output_path: Path) -> None:
    ext = input_path.suffix.lower()
    if ext == ".pdf":
        try:
            with pikepdf.open(input_path) as pdf:
                for key in list(pdf.docinfo.keys()):
                    del pdf.docinfo[key]
                if "/Metadata" in pdf.Root:
                    del pdf.Root["/Metadata"]
                pdf.save(output_path)
        except pikepdf.PasswordError as exc:
            raise ValidationError(
                "This PDF is password-protected. Please unlock it first using "
                "Unlock PDF before stripping metadata.",
                error_code="pdf_password_required",
            ) from exc
        return

    if ext in {".jpg", ".jpeg", ".png", ".webp", ".tiff", ".bmp", ".avif"}:
        with Image.open(input_path) as img:
            oriented = ImageOps.exif_transpose(img)
            clean = Image.new(oriented.mode, oriented.size)
            clean.paste(oriented)
            fmt = img.format or ("JPEG" if ext in {".jpg", ".jpeg"} else ext.lstrip(".").upper())
            if fmt == "JPEG" and clean.mode not in {"RGB", "L"}:
                clean = clean.convert("RGB")
            clean.save(output_path, format=fmt, quality=95)
        return

    raise ProcessingError(f"Metadata stripping not supported natively for {ext} without FFmpeg.")


async def strip_metadata(input_path: Path, output_path: Path) -> dict[str, Any]:
    """Strip hidden EXIF/PDF/container metadata and return before/after inspection."""
    before = await inspect_metadata(input_path)
    ext = input_path.suffix.lower()

    if ext in {".mp4", ".mov", ".mkv", ".webm", ".avi", ".mp3", ".m4a", ".wav", ".ogg", ".flac"}:
        caps = detect_capabilities()
        if not caps.ffmpeg:
            raise ProcessingError("FFmpeg is required to strip media container metadata.")
        code, _, stderr = await run_command(
            [
                caps.ffmpeg,
                "-y",
                "-i",
                str(input_path),
                "-map_metadata",
                "-1",
                "-c",
                "copy",
                str(output_path),
            ]
        )
        if code != 0 or not output_path.exists():
            raise ProcessingError(f"FFmpeg metadata strip failed: {stderr}")
    else:
        await asyncio.to_thread(_strip_sync, input_path, output_path)

    after = await inspect_metadata(output_path)
    return {
        "before": before,
        "after": after,
        "removed_fields": max(0, int(before["field_count"]) - int(after["field_count"])),
    }
