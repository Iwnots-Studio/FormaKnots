"""Packaged desktop sidecar launcher for the FormaKnot by IWNOTS FastAPI engine."""

from __future__ import annotations

import argparse
import os
import socket
import sys
from pathlib import Path

import uvicorn


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the FormaKnot FastAPI desktop sidecar.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host address")
    parser.add_argument("--port", type=int, default=0, help="TCP port (0 = auto ephemeral port)")
    parser.add_argument(
        "--port-file",
        type=Path,
        default=None,
        help="Optional path to write the bound listening port atomically",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=None,
        help="Writable user AppData directory for temporary workspaces",
    )
    parser.add_argument(
        "--ipc-token",
        default=None,
        help="Shared secret token required in X-FormaKnot-Token header",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> None:
    """Configure runtime env overrides, bind socket, and start Uvicorn."""
    args = _parse_args(argv)

    if args.data_dir:
        temp_root = Path(args.data_dir) / "tmp"
        temp_root.mkdir(parents=True, exist_ok=True)
        os.environ["FORMAKNOT_TEMP_DIR"] = str(temp_root)
        os.environ.setdefault("U2NET_HOME", str(Path(args.data_dir) / "models" / "u2net"))

    if args.ipc_token:
        os.environ["FORMAKNOT_IPC_TOKEN"] = str(args.ipc_token)

    from omniforge.config import get_settings
    from omniforge.main import create_app

    get_settings.cache_clear()
    app = create_app()

    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind((args.host, args.port))
    bound_port = sock.getsockname()[1]

    if args.port_file:
        args.port_file.parent.mkdir(parents=True, exist_ok=True)
        tmp_port_file = args.port_file.with_suffix(".tmp")
        tmp_port_file.write_text(str(bound_port), encoding="utf-8")
        tmp_port_file.replace(args.port_file)

    print(f"FORMAKNOT_SIDECAR_PORT={bound_port}", flush=True)

    config = uvicorn.Config(
        app,
        host=args.host,
        port=bound_port,
        log_level="warning",
        access_log=False,
    )
    server = uvicorn.Server(config)
    try:
        server.run(sockets=[sock])
    finally:
        sock.close()


if __name__ == "__main__":
    main(sys.argv[1:])
