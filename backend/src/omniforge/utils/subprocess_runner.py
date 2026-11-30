"""Safe async subprocess execution helpers without shell invocation."""

import asyncio
from pathlib import Path

from omniforge.exceptions import ProcessingError


async def run_command(
    cmd: list[str],
    *,
    cwd: Path | None = None,
    timeout_sec: float = 180.0,
) -> tuple[int, str, str]:
    """Execute an external tool asynchronously with timeout and structured error context.

    Args:
        cmd: Argument vector passed directly without a shell.
        cwd: Optional working directory.
        timeout_sec: Maximum allowed runtime in seconds before termination.

    Returns:
        Tuple of ``(return_code, stdout, stderr)``.

    Raises:
        ProcessingError: When the command fails to spawn or times out.
    """
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            cwd=str(cwd) if cwd else None,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
    except OSError as exc:
        raise ProcessingError(f"Failed to launch subprocess {cmd[0]}: {exc}") from exc

    try:
        stdout_bytes, stderr_bytes = await asyncio.wait_for(
            proc.communicate(),
            timeout=timeout_sec,
        )
    except TimeoutError as exc:
        proc.kill()
        await proc.wait()
        raise ProcessingError(
            f"Subprocess {cmd[0]} timed out after {timeout_sec:.0f}s."
        ) from exc

    stdout = stdout_bytes.decode("utf-8", errors="replace")
    stderr = stderr_bytes.decode("utf-8", errors="replace")
    return proc.returncode or 0, stdout, stderr
