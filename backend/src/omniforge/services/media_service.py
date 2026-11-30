"""Video and audio compression, transcoding, trimming, and GIF generation via FFmpeg."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

from omniforge.capabilities import detect_capabilities
from omniforge.exceptions import CapabilityError, ProcessingError, ValidationError
from omniforge.schemas import CompressionResultMeta, MediaProcessOptions
from omniforge.utils.subprocess_runner import run_command

_AUDIO_ONLY_FORMATS = {"mp3", "wav", "m4a", "ogg", "flac", "opus"}


async def probe_media(input_path: Path) -> dict[str, Any]:
    """Inspect duration, streams, dimensions, and bitrate via ``ffprobe``."""
    caps = detect_capabilities()
    if not caps.ffprobe:
        raise CapabilityError("ffprobe binary is not available on this host.")
    code, stdout, stderr = await run_command(
        [
            caps.ffprobe,
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(input_path),
        ]
    )
    if code != 0 or not stdout.strip():
        raise ProcessingError(f"Unable to inspect media file: {stderr}")
    data: dict[str, Any] = json.loads(stdout)
    return data


def build_video_filter_args(options: MediaProcessOptions) -> list[str]:
    """Build FFmpeg ``-vf`` args supporting upscaling (1.5x-4x, 1440p, 2160p) and downscaling."""
    v_filters: list[str] = []
    if options.upscale_factor > 1.0:
        f = options.upscale_factor
        v_filters.append(f"scale=trunc(iw*{f}/2)*2:trunc(ih*{f}/2)*2:flags=lanczos")
        if options.upscale_sharpen:
            v_filters.append("unsharp=5:5:0.75:3:3:0.35")
    elif options.resolution == "2160p":
        v_filters.append("scale=-2:2160:flags=lanczos")
        if options.upscale_sharpen:
            v_filters.append("unsharp=5:5:0.65:3:3:0.30")
    elif options.resolution == "1440p":
        v_filters.append("scale=-2:1440:flags=lanczos")
        if options.upscale_sharpen:
            v_filters.append("unsharp=5:5:0.65:3:3:0.30")
    else:
        presets = {
            "1080p": "scale=-2:min(1080\\,ih):flags=lanczos",
            "720p": "scale=-2:min(720\\,ih)",
            "480p": "scale=-2:min(480\\,ih)",
            "360p": "scale=-2:min(360\\,ih)",
        }
        if options.resolution in presets:
            v_filters.append(presets[options.resolution])
        elif options.resolution == "custom" and (options.custom_width or options.custom_height):
            w = options.custom_width or -2
            h = options.custom_height or -2
            v_filters.append(f"scale={w}:{h}:flags=lanczos")
        elif options.mode == "small":
            v_filters.append("scale=-2:min(720\\,ih)")
        elif options.mode == "whatsapp":
            v_filters.append("scale=-2:min(480\\,ih)")

    if options.fps:
        v_filters.append(f"fps={options.fps}")
    return ["-vf", ",".join(v_filters)] if v_filters else []


def build_gif_filter(options: MediaProcessOptions) -> str:
    """Build palette-optimized GIF filter supporting resolution upscaling."""
    fps = options.fps or 12
    base_width = options.custom_width or 480
    width = min(1920, max(64, round(base_width * max(1.0, options.upscale_factor))))
    sharpen = (
        ",unsharp=5:5:0.65:3:3:0.30"
        if options.upscale_sharpen and options.upscale_factor > 1.0
        else ""
    )
    return (
        f"fps={fps},scale={width}:-1:flags=lanczos{sharpen},"
        "split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse"
    )


def build_audio_codec_and_filter_args(
    fmt: str, bitrate_kbps: int, options: MediaProcessOptions
) -> list[str]:
    """Combine codec flags with optional Hi-Res sample rate upsampling and clarity EQ."""
    args: list[str] = []
    if options.audio_enhance:
        args.extend(["-af", "highpass=f=30,treble=g=2.5:f=4000,loudnorm=I=-14:TP=-1.5:LRA=11"])
    if options.audio_sample_rate > 0:
        args.extend(["-ar", str(options.audio_sample_rate)])
    args.extend(_audio_codec_args(fmt, bitrate_kbps))
    return args


def _audio_codec_args(fmt: str, bitrate_kbps: int) -> list[str]:
    if fmt == "mp3":
        return ["-c:a", "libmp3lame", "-b:a", f"{bitrate_kbps}k"]
    if fmt == "wav":
        return ["-c:a", "pcm_s16le"]
    if fmt == "m4a":
        return ["-c:a", "aac", "-b:a", f"{bitrate_kbps}k"]
    if fmt == "ogg":
        return ["-c:a", "libvorbis", "-b:a", f"{bitrate_kbps}k"]
    if fmt == "opus":
        return ["-c:a", "libopus", "-b:a", f"{bitrate_kbps}k"]
    if fmt == "flac":
        return ["-c:a", "flac"]
    return ["-c:a", "aac", "-b:a", f"{bitrate_kbps}k"]


async def process_media(
    input_path: Path,
    output_path: Path,
    options: MediaProcessOptions,
) -> CompressionResultMeta:
    """Compress or transcode video/audio with presets, target size, or custom controls."""
    caps = detect_capabilities()
    if not caps.ffmpeg:
        raise CapabilityError("FFmpeg binary is required for video and audio processing.")

    original_bytes = input_path.stat().st_size
    fmt = options.output_format.lower()

    trim_args: list[str] = []
    if options.trim_start_sec is not None:
        trim_args.extend(["-ss", f"{options.trim_start_sec:.3f}"])
    if options.trim_end_sec is not None:
        if options.trim_start_sec is not None and options.trim_end_sec <= options.trim_start_sec:
            raise ValidationError("trim_end_sec must be greater than trim_start_sec.")
        trim_args.extend(["-to", f"{options.trim_end_sec:.3f}"])

    if fmt in _AUDIO_ONLY_FORMATS:
        bitrate = options.audio_bitrate_kbps
        if options.mode == "target_size" and options.target_bytes and caps.ffprobe:
            info = await probe_media(input_path)
            duration = max(1.0, float(info.get("format", {}).get("duration", 10.0)))
            if options.trim_start_sec is not None or options.trim_end_sec is not None:
                start_t = options.trim_start_sec or 0.0
                end_t = options.trim_end_sec or duration
                duration = max(1.0, end_t - start_t)
            calc_kbps = int((options.target_bytes * 8) / duration / 1000 * 0.92)
            bitrate = max(32, min(320, calc_kbps))

        cmd = [
            caps.ffmpeg,
            "-y",
            *trim_args,
            "-i",
            str(input_path),
            "-vn",
            *build_audio_codec_and_filter_args(fmt, bitrate, options),
            str(output_path),
        ]
        code, _, stderr = await run_command(cmd, timeout_sec=300.0)
        if code != 0 or not output_path.exists():
            raise ProcessingError(f"FFmpeg audio conversion failed: {stderr[-400:]}")
        out_bytes = output_path.stat().st_size
        saved = max(0, original_bytes - out_bytes)
        pct = round((saved / original_bytes) * 100.0, 2) if original_bytes > 0 else 0.0
        engine = (
            "ffmpeg_audio_upsampler"
            if options.audio_sample_rate > 0 or options.audio_enhance
            else "ffmpeg_audio"
        )
        return CompressionResultMeta(
            original_bytes=original_bytes,
            output_bytes=out_bytes,
            saved_bytes=saved,
            saved_percent=pct,
            target_reached=(out_bytes <= options.target_bytes) if options.target_bytes else None,
            applied_quality=bitrate,
            engine_used=engine,
        )

    if fmt == "gif":
        fps = options.fps or 12
        vf = build_gif_filter(options)
        cmd = [
            caps.ffmpeg,
            "-y",
            *trim_args,
            "-i",
            str(input_path),
            "-vf",
            vf,
            "-loop",
            "0",
            str(output_path),
        ]
        code, _, stderr = await run_command(cmd, timeout_sec=300.0)
        if code != 0 or not output_path.exists():
            raise ProcessingError(f"FFmpeg GIF export failed: {stderr[-400:]}")
        out_bytes = output_path.stat().st_size
        saved = max(0, original_bytes - out_bytes)
        pct = round((saved / original_bytes) * 100.0, 2) if original_bytes > 0 else 0.0
        return CompressionResultMeta(
            original_bytes=original_bytes,
            output_bytes=out_bytes,
            saved_bytes=saved,
            saved_percent=pct,
            target_reached=None,
            applied_quality=fps,
            engine_used="ffmpeg_gif",
        )

    # Video output formats
    crf = options.crf
    audio_kbps = options.audio_bitrate_kbps
    if options.mode == "small":
        crf = 28
        audio_kbps = 96
    elif options.mode == "whatsapp":
        crf = 30
        audio_kbps = 64

    vf_args = build_video_filter_args(options)

    v_codec = "libvpx-vp9" if fmt == "webm" else "libx264"
    a_codec = "libopus" if fmt == "webm" else "aac"
    a_sample = ["-ar", str(options.audio_sample_rate)] if options.audio_sample_rate > 0 else []
    a_args = (
        ["-an"]
        if options.mute_audio
        else [*a_sample, "-c:a", a_codec, "-b:a", f"{audio_kbps}k"]
    )

    applied_metric = crf
    if options.mode == "target_size" and options.target_bytes and caps.ffprobe:
        info = await probe_media(input_path)
        duration = max(1.0, float(info.get("format", {}).get("duration", 10.0)))
        if options.trim_start_sec is not None or options.trim_end_sec is not None:
            start_t = options.trim_start_sec or 0.0
            end_t = options.trim_end_sec or duration
            duration = max(1.0, end_t - start_t)
        total_kbps = (options.target_bytes * 8.0) / duration / 1000.0 * 0.90
        effective_audio = (
            0
            if options.mute_audio
            else min(audio_kbps, max(32, int(total_kbps * 0.2)))
        )
        video_kbps = max(64, int(math.floor(total_kbps - effective_audio)))
        applied_metric = video_kbps
        a_args = (
            ["-an"]
            if options.mute_audio
            else ["-c:a", a_codec, "-b:a", f"{effective_audio}k"]
        )
        v_quality_args = [
            "-c:v",
            v_codec,
            "-b:v",
            f"{video_kbps}k",
            "-maxrate",
            f"{int(video_kbps * 1.3)}k",
            "-bufsize",
            f"{int(video_kbps * 2)}k",
            "-preset",
            "fast",
        ]
    elif options.video_bitrate_kbps:
        applied_metric = options.video_bitrate_kbps
        v_quality_args = [
            "-c:v",
            v_codec,
            "-b:v",
            f"{options.video_bitrate_kbps}k",
            "-preset",
            "fast",
        ]
    else:
        v_quality_args = ["-c:v", v_codec, "-crf", str(crf), "-preset", "fast"]

    extra_mp4 = ["-movflags", "+faststart", "-pix_fmt", "yuv420p"] if fmt in {"mp4", "mov"} else []
    cmd = [
        caps.ffmpeg,
        "-y",
        *trim_args,
        "-i",
        str(input_path),
        *vf_args,
        *v_quality_args,
        *a_args,
        *extra_mp4,
        str(output_path),
    ]
    code, _, stderr = await run_command(cmd, timeout_sec=300.0)
    if code != 0 or not output_path.exists():
        raise ProcessingError(f"FFmpeg video processing failed: {stderr[-400:]}")

    out_bytes = output_path.stat().st_size
    saved = max(0, original_bytes - out_bytes)
    pct = round((saved / original_bytes) * 100.0, 2) if original_bytes > 0 else 0.0
    engine_name = (
        "ffmpeg_video_upscaler"
        if options.upscale_factor > 1.0 or options.resolution in {"1440p", "2160p"}
        else "ffmpeg_video"
    )
    return CompressionResultMeta(
        original_bytes=original_bytes,
        output_bytes=out_bytes,
        saved_bytes=saved,
        saved_percent=pct,
        target_reached=(out_bytes <= options.target_bytes) if options.target_bytes else None,
        applied_quality=applied_metric,
        engine_used=engine_name,
    )
