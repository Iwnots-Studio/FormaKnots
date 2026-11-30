"""Ephemeral job workspace management and automatic TTL cleanup."""

import mimetypes
import shutil
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from fastapi import UploadFile

from omniforge.config import get_settings
from omniforge.exceptions import ValidationError

_KNOWN_MIMES: dict[str, str] = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
    ".tiff": "image/tiff",
    ".ico": "image/x-icon",
    ".svg": "image/svg+xml",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".avi": "video/x-msvideo",
    ".mkv": "video/x-matroska",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
    ".opus": "audio/opus",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".epub": "application/epub+zip",
    ".tar": "application/x-tar",
    ".gz": "application/gzip",
    ".tgz": "application/gzip",
    ".csv": "text/csv",
    ".json": "application/json",
    ".md": "text/markdown",
    ".html": "text/html",
    ".txt": "text/plain",
    ".zip": "application/zip",
}


def guess_mime(path: Path) -> str:
    """Return deterministic MIME type regardless of OS registry mappings."""
    ext = path.suffix.lower()
    if ext in _KNOWN_MIMES:
        return _KNOWN_MIMES[ext]
    guessed, _ = mimetypes.guess_type(path.name)
    return guessed or "application/octet-stream"


def sanitize_filename(name: str | None, fallback: str = "file.bin") -> str:
    """Return a safe single-segment filename stripped of traversal characters."""
    if not name:
        return fallback
    cleaned = Path(name).name.strip().replace("\x00", "")
    return cleaned or fallback


@contextmanager
def job_workspace(prefix: str = "job") -> Iterator[Path]:
    """Create a scoped temporary directory and automatically clean it on exit.

    Args:
        prefix: Identifier prefix for easy inspection in temp storage.

    Yields:
        Path to the created temporary workspace directory.
    """
    settings = get_settings()
    settings.temp_dir.mkdir(parents=True, exist_ok=True)
    workspace = settings.temp_dir / f"{prefix}_{uuid.uuid4().hex[:12]}"
    workspace.mkdir(parents=True, exist_ok=True)
    try:
        yield workspace
    finally:
        shutil.rmtree(workspace, ignore_errors=True)


async def save_upload(upload: UploadFile, dest_dir: Path, fallback_name: str = "input.bin") -> Path:
    """Persist an uploaded file safely into a workspace while enforcing size caps.

    Args:
        upload: Incoming FastAPI ``UploadFile``.
        dest_dir: Target workspace directory.
        fallback_name: Name used if client sends an empty filename.

    Returns:
        Path to the saved file on disk.

    Raises:
        ValidationError: If file is empty or exceeds ``max_upload_bytes``.
    """
    settings = get_settings()
    safe_name = sanitize_filename(upload.filename, fallback_name)
    target = dest_dir / safe_name
    # Avoid collisions inside multi-file batch uploads
    if target.exists():
        stem = target.stem
        suffix = target.suffix
        target = dest_dir / f"{stem}_{uuid.uuid4().hex[:6]}{suffix}"

    total = 0
    chunk_size = 1024 * 1024
    with target.open("wb") as handle:
        while chunk := await upload.read(chunk_size):
            total += len(chunk)
            if total > settings.max_upload_bytes:
                raise ValidationError(
                    f"File {safe_name} exceeds maximum upload size of {settings.max_upload_mb} MB."
                )
            handle.write(chunk)

    if total == 0:
        raise ValidationError(f"Uploaded file {safe_name} is empty.")
    return target


def purge_expired_workspaces(max_age_seconds: int | None = None) -> int:
    """Delete leftover temporary workspaces older than ``max_age_seconds``.

    Args:
        max_age_seconds: Override age cutoff; defaults to ``settings.temp_ttl_seconds``.

    Returns:
        Number of deleted temporary directories.
    """
    settings = get_settings()
    if not settings.temp_dir.exists():
        return 0

    cutoff = time.time() - (
        max_age_seconds if max_age_seconds is not None else settings.temp_ttl_seconds
    )
    removed = 0
    for child in settings.temp_dir.iterdir():
        if not child.is_dir():
            continue
        try:
            if max_age_seconds == 0 or child.stat().st_mtime < cutoff:
                shutil.rmtree(child, ignore_errors=True)
                removed += 1
        except OSError:
            continue
    return removed
