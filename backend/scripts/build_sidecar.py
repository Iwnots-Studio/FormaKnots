"""Build script that compiles the FormaKnot FastAPI backend into a Tauri sidecar executable."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path


def _detect_target_triple() -> str:
    try:
        out = subprocess.check_output(["rustc", "-vV"], text=True, stderr=subprocess.STDOUT)
        for line in out.splitlines():
            if line.startswith("host:"):
                return line.split(":", 1)[1].strip()
    except Exception:
        pass
    if sys.platform.startswith("win"):
        return "x86_64-pc-windows-msvc"
    if sys.platform == "darwin":
        return "aarch64-apple-darwin"
    return "x86_64-unknown-linux-gnu"


def main() -> int:
    """Bundle backend sidecar binary + ffmpeg/ffprobe into Tauri binaries folder."""
    backend_dir = Path(__file__).resolve().parent.parent
    repo_root = backend_dir.parent
    entry = backend_dir / "src" / "omniforge" / "sidecar_entry.py"
    dist_dir = backend_dir / "dist_sidecar"
    build_dir = backend_dir / "build_sidecar"
    binaries_dir = repo_root / "apps" / "desktop" / "src-tauri" / "binaries"
    binaries_dir.mkdir(parents=True, exist_ok=True)

    triple = _detect_target_triple()
    ext = ".exe" if sys.platform.startswith("win") else ""
    out_name = f"formaknot-worker-{triple}"

    cmd: list[str] = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onefile",
        "--name",
        out_name,
        "--distpath",
        str(dist_dir),
        "--workpath",
        str(build_dir),
        "--specpath",
        str(build_dir),
        "--paths",
        str(backend_dir / "src"),
        "--collect-all",
        "omniforge",
        "--collect-all",
        "rapidocr_onnxruntime",
        "--collect-submodules",
        "uvicorn",
        "--collect-submodules",
        "fitz",
        "--collect-submodules",
        "pikepdf",
        "--collect-submodules",
        "pillow_heif",
        "--collect-submodules",
        "rembg",
        "--hidden-import",
        "python_multipart",
        "--hidden-import",
        "pypdf",
        "--hidden-import",
        "pdf2docx",
        "--hidden-import",
        "pdfplumber",
        "--hidden-import",
        "reportlab",
        "--hidden-import",
        "docx",
        "--hidden-import",
        "openpyxl",
        "--hidden-import",
        "pptx",
        "--hidden-import",
        "mammoth",
    ]

    sep = ";" if sys.platform.startswith("win") else ":"
    for tool_name in ("ffmpeg", "ffprobe"):
        bin_path = shutil.which(tool_name)
        if bin_path:
            cmd.extend(["--add-binary", f"{bin_path}{sep}bin"])
            print(f"[build_sidecar] Bundling {tool_name}: {bin_path}")

    cmd.append(str(entry))

    print(f"[build_sidecar] Building {out_name}{ext} ...")
    subprocess.run(cmd, cwd=str(backend_dir), check=True)

    built_bin = dist_dir / f"{out_name}{ext}"
    if not built_bin.is_file():
        raise FileNotFoundError(f"Expected sidecar binary at {built_bin}")

    target_bin = binaries_dir / f"{out_name}{ext}"
    shutil.copy2(built_bin, target_bin)
    print(f"[build_sidecar] Ready: {target_bin} ({target_bin.stat().st_size // (1024 * 1024)} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
