"""Favicon & PWA app icon pack generator producing ICO, PNG sizes, and site.webmanifest."""

from __future__ import annotations

import asyncio
import json
import zipfile
from pathlib import Path

from PIL import Image

from omniforge.exceptions import ProcessingError
from omniforge.services.upscaler import upscale_pil_image


def _generate_favicon_pack_sync(
    input_path: Path,
    output_zip: Path,
    *,
    app_name: str,
    short_name: str,
    theme_color: str,
    background_color: str,
    upscale_mode: str = "lanczos_sharp",
) -> None:
    try:
        with Image.open(input_path) as raw:
            base = raw.convert("RGBA")
    except Exception as exc:
        raise ProcessingError(f"Unable to open icon source image: {exc}") from exc

    # Center-crop to square canvas to prevent skewed icons
    side = min(base.width, base.height)
    left = (base.width - side) // 2
    top = (base.height - side) // 2
    square = base.crop((left, top, left + side, top + side))

    # Enhance small source icons cleanly up to 512px before downsampling variants
    if square.width < 512:
        square = upscale_pil_image(
            square,
            target_size=(512, 512),
            mode=upscale_mode,
            sharpen_amount=0.55,
            max_dim=512,
        )

    out_dir = output_zip.parent / "_favicon_assets"
    out_dir.mkdir(exist_ok=True)

    ico_path = out_dir / "favicon.ico"
    square.resize((256, 256), Image.Resampling.LANCZOS).save(
        ico_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)]
    )

    png_specs = {
        "favicon-16x16.png": 16,
        "favicon-32x32.png": 32,
        "apple-touch-icon.png": 180,
        "android-chrome-192x192.png": 192,
        "android-chrome-512x512.png": 512,
    }
    generated_paths: list[Path] = [ico_path]
    for filename, px in png_specs.items():
        dest = out_dir / filename
        square.resize((px, px), Image.Resampling.LANCZOS).save(dest, format="PNG", optimize=True)
        generated_paths.append(dest)

    manifest = {
        "name": app_name,
        "short_name": short_name,
        "icons": [
            {
                "src": "/android-chrome-192x192.png",
                "sizes": "192x192",
                "type": "image/png",
            },
            {
                "src": "/android-chrome-512x512.png",
                "sizes": "512x512",
                "type": "image/png",
            },
        ],
        "theme_color": theme_color,
        "background_color": background_color,
        "display": "standalone",
    }
    manifest_path = out_dir / "site.webmanifest"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    generated_paths.append(manifest_path)

    html_snippet = "\n".join(
        [
            '<link rel="icon" href="/favicon.ico" sizes="any" />',
            '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />',
            '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />',
            '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
            '<link rel="manifest" href="/site.webmanifest" />',
            f'<meta name="theme-color" content="{theme_color}" />',
        ]
    )
    snippet_path = out_dir / "head-tags.html"
    snippet_path.write_text(html_snippet, encoding="utf-8")
    generated_paths.append(snippet_path)

    with zipfile.ZipFile(output_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for asset in generated_paths:
            zf.write(asset, arcname=asset.name)


async def generate_favicon_pack(
    input_path: Path,
    output_zip: Path,
    *,
    app_name: str = "FormaKnot App",
    short_name: str = "FormaKnot",
    theme_color: str = "#2563EB",
    background_color: str = "#F8FAFC",
    upscale_mode: str = "lanczos_sharp",
) -> None:
    """Create a ZIP bundle containing multi-size ICO, PNG, PWA manifest, and HTML tags."""
    await asyncio.to_thread(
        _generate_favicon_pack_sync,
        input_path,
        output_zip,
        app_name=app_name,
        short_name=short_name,
        theme_color=theme_color,
        background_color=background_color,
        upscale_mode=upscale_mode,
    )
