"""Tests for FFmpeg video/audio inspection, compression, GIF, and audio extraction."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient


def test_media_inspect_compress_and_audio_extract(
    client: TestClient, sample_video: Path
) -> None:
    with sample_video.open("rb") as fh:
        probe_res = client.post(
            "/api/v1/media/inspect",
            files={"file": ("clip.mp4", fh, "video/mp4")},
        )
    assert probe_res.status_code == 200
    assert float(probe_res.json()["format"]["duration"]) > 1.0

    with sample_video.open("rb") as fh:
        mp3_res = client.post(
            "/api/v1/media/process",
            files={"file": ("clip.mp4", fh, "video/mp4")},
            data={
                "options_json": json.dumps(
                    {"output_format": "mp3", "audio_bitrate_kbps": 96}
                )
            },
        )
    assert mp3_res.status_code == 200
    assert len(mp3_res.content) > 1000

    with sample_video.open("rb") as fh:
        gif_res = client.post(
            "/api/v1/media/process",
            files={"file": ("clip.mp4", fh, "video/mp4")},
            data={"options_json": json.dumps({"output_format": "gif", "fps": 8})},
        )
    assert gif_res.status_code == 200
    assert gif_res.content[:6] in {b"GIF87a", b"GIF89a"}
