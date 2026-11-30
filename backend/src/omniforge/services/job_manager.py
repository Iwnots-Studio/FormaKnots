"""Background FFmpeg job runner with real-time SSE progress streaming and cancellation."""

from __future__ import annotations

import asyncio
import contextlib
import json
import shutil
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from pathlib import Path

from omniforge.capabilities import detect_capabilities
from omniforge.config import get_settings
from omniforge.exceptions import CapabilityError, ProcessingError, ValidationError
from omniforge.schemas import MediaProcessOptions
from omniforge.services.media_service import (
    build_audio_codec_and_filter_args,
    build_gif_filter,
    build_video_filter_args,
    probe_media,
)


@dataclass
class MediaJobState:
    """Mutable progress state for an active or completed background media job."""

    job_id: str
    workspace: Path
    output_path: Path
    output_filename: str
    original_bytes: int
    duration_sec: float = 1.0
    status: str = "queued"  # queued | running | done | error | cancelled
    progress: float = 0.0
    eta_sec: float | None = None
    error_message: str | None = None
    process: asyncio.subprocess.Process | None = None
    done_event: asyncio.Event = field(default_factory=asyncio.Event)


_JOBS: dict[str, MediaJobState] = {}
_BACKGROUND_TASKS: set[asyncio.Task[None]] = set()


def get_job(job_id: str) -> MediaJobState:
    """Retrieve a tracked job or raise ValidationError if unknown/expired."""
    job = _JOBS.get(job_id)
    if not job:
        raise ValidationError(f"Job {job_id!r} not found or already cleaned up.")
    return job


def cleanup_job(job_id: str) -> None:
    """Delete temp workspace and remove job entry from registry."""
    job = _JOBS.pop(job_id, None)
    if job:
        shutil.rmtree(job.workspace, ignore_errors=True)


async def _run_ffmpeg_with_progress(job: MediaJobState, cmd: list[str]) -> None:
    job.status = "running"
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        job.process = proc

        assert proc.stdout is not None
        last_out_sec = 0.0
        loop_start = asyncio.get_running_loop().time()

        while True:
            raw_line = await proc.stdout.readline()
            if not raw_line:
                break
            line = raw_line.decode("utf-8", errors="replace").strip()
            if line.startswith("out_time_us="):
                val = line.split("=", 1)[1]
                if val.isdigit():
                    last_out_sec = int(val) / 1_000_000.0
                    pct = min(99.0, max(0.0, (last_out_sec / max(0.5, job.duration_sec)) * 100.0))
                    job.progress = round(pct, 1)
                    elapsed = max(0.1, asyncio.get_running_loop().time() - loop_start)
                    if pct > 2.0:
                        est_total = elapsed / (pct / 100.0)
                        job.eta_sec = round(max(0.0, est_total - elapsed), 1)
            elif line == "progress=end":
                job.progress = 100.0
                job.eta_sec = 0.0

        _, stderr_bytes = await proc.communicate()
        if job.status == "cancelled":
            return
        if proc.returncode != 0 or not job.output_path.exists():
            job.status = "error"
            job.error_message = stderr_bytes.decode("utf-8", errors="replace")[-350:]
        else:
            job.progress = 100.0
            job.eta_sec = 0.0
            job.status = "done"
    except asyncio.CancelledError:
        job.status = "cancelled"
    except Exception as exc:
        if job.status != "cancelled":
            job.status = "error"
            job.error_message = str(exc)
    finally:
        job.done_event.set()


async def start_media_job(
    input_bytes: bytes,
    filename: str,
    options: MediaProcessOptions,
) -> MediaJobState:
    """Stage input media, calculate duration, and launch FFmpeg with SSE progress."""
    caps = detect_capabilities()
    if not caps.ffmpeg:
        raise CapabilityError("FFmpeg binary is required for media jobs.")

    settings = get_settings()
    job_id = uuid.uuid4().hex[:12]
    ws = settings.temp_dir / f"sse_media_{job_id}"
    ws.mkdir(parents=True, exist_ok=True)
    out_dir = ws / "out"
    out_dir.mkdir(exist_ok=True)

    safe_name = Path(filename).name or "media.mp4"
    src_path = ws / safe_name
    src_path.write_bytes(input_bytes)
    out_name = f"{src_path.stem}.{options.output_format}"
    out_path = out_dir / out_name

    duration_sec = 5.0
    if caps.ffprobe:
        try:
            info = await probe_media(src_path)
            duration_sec = max(0.5, float(info.get("format", {}).get("duration", 5.0)))
        except ProcessingError:
            pass

    if options.trim_start_sec is not None or options.trim_end_sec is not None:
        start_t = options.trim_start_sec or 0.0
        end_t = options.trim_end_sec or duration_sec
        duration_sec = max(0.5, end_t - start_t)

    trim_args: list[str] = []
    if options.trim_start_sec is not None:
        trim_args.extend(["-ss", f"{options.trim_start_sec:.3f}"])
    if options.trim_end_sec is not None:
        trim_args.extend(["-to", f"{options.trim_end_sec:.3f}"])

    fmt = options.output_format.lower()
    audio_only = fmt in {"mp3", "wav", "m4a", "ogg", "flac", "opus"}
    if audio_only:
        cmd = [
            caps.ffmpeg,
            "-y",
            "-progress",
            "pipe:1",
            "-nostats",
            *trim_args,
            "-i",
            str(src_path),
            "-vn",
            *build_audio_codec_and_filter_args(fmt, options.audio_bitrate_kbps, options),
            str(out_path),
        ]
    elif fmt == "gif":
        vf = build_gif_filter(options)
        cmd = [
            caps.ffmpeg,
            "-y",
            "-progress",
            "pipe:1",
            "-nostats",
            *trim_args,
            "-i",
            str(src_path),
            "-vf",
            vf,
            "-loop",
            "0",
            str(out_path),
        ]
    else:
        vf_args = build_video_filter_args(options)
        v_codec = "libvpx-vp9" if fmt == "webm" else "libx264"
        a_codec = "libopus" if fmt == "webm" else "aac"
        a_sample = ["-ar", str(options.audio_sample_rate)] if options.audio_sample_rate > 0 else []
        a_args = (
            ["-an"]
            if options.mute_audio
            else [*a_sample, "-c:a", a_codec, "-b:a", f"{options.audio_bitrate_kbps}k"]
        )
        cmd = [
            caps.ffmpeg,
            "-y",
            "-progress",
            "pipe:1",
            "-nostats",
            *trim_args,
            "-i",
            str(src_path),
            *vf_args,
            "-c:v",
            v_codec,
            "-crf",
            str(options.crf),
            "-preset",
            "fast",
            *a_args,
            str(out_path),
        ]

    job = MediaJobState(
        job_id=job_id,
        workspace=ws,
        output_path=out_path,
        output_filename=out_name,
        original_bytes=len(input_bytes),
        duration_sec=duration_sec,
    )
    _JOBS[job_id] = job
    task = asyncio.create_task(_run_ffmpeg_with_progress(job, cmd))
    _BACKGROUND_TASKS.add(task)
    task.add_done_callback(_BACKGROUND_TASKS.discard)
    return job


async def cancel_media_job(job_id: str) -> bool:
    """Terminate an active FFmpeg job subprocess immediately."""
    job = get_job(job_id)
    job.status = "cancelled"
    if job.process and job.process.returncode is None:
        with contextlib.suppress(ProcessLookupError):
            job.process.kill()
    job.done_event.set()
    return True


async def stream_job_events(job_id: str) -> AsyncIterator[str]:
    """Yield Server-Sent Events JSON lines until job finishes or cancels."""
    job = get_job(job_id)
    while not job.done_event.is_set():
        payload = {
            "job_id": job.job_id,
            "status": job.status,
            "progress": job.progress,
            "eta_sec": job.eta_sec,
        }
        yield f"data: {json.dumps(payload)}\n\n"
        await asyncio.sleep(0.25)

    final_payload = {
        "job_id": job.job_id,
        "status": job.status,
        "progress": job.progress,
        "eta_sec": 0.0,
        "error": job.error_message,
        "output_bytes": job.output_path.stat().st_size if job.output_path.exists() else 0,
    }
    yield f"data: {json.dumps(final_payload)}\n\n"
