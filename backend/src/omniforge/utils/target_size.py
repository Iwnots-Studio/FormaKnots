"""Deterministic target-size optimization utilities using binary search."""

from collections.abc import Callable


def find_best_under_target(
    render_fn: Callable[[int], bytes],
    target_bytes: int,
    low: int,
    high: int,
    max_iters: int = 7,
) -> tuple[bytes, int, bool]:
    """Binary-search an integer quality/scale parameter to satisfy ``<= target_bytes``.

    Assumes monotonically non-decreasing output byte size as the parameter increases.

    Args:
        render_fn: Callable receiving candidate integer parameter and returning encoded bytes.
        target_bytes: Desired upper byte bound.
        low: Minimum acceptable quality/scale value.
        high: Maximum quality/scale value.
        max_iters: Maximum binary-search iterations to perform.

    Returns:
        Tuple of ``(output_bytes, applied_parameter, target_reached)``.
    """
    best_under_data: bytes | None = None
    best_under_param = low
    smallest_data: bytes | None = None
    smallest_param = low

    lo = low
    hi = high
    iters = 0

    while lo <= hi and iters < max_iters:
        mid = (lo + hi) // 2
        candidate = render_fn(mid)
        size = len(candidate)

        if smallest_data is None or size < len(smallest_data):
            smallest_data = candidate
            smallest_param = mid

        if size <= target_bytes:
            best_under_data = candidate
            best_under_param = mid
            lo = mid + 1
        else:
            hi = mid - 1
        iters += 1

    if best_under_data is not None:
        return best_under_data, best_under_param, True

    # Ensure lowest bound was actually tested when initial mid overshoot occurred.
    low_candidate = render_fn(low)
    if len(low_candidate) <= target_bytes:
        return low_candidate, low, True

    if smallest_data is None or len(low_candidate) < len(smallest_data):
        return low_candidate, low, False
    return smallest_data, smallest_param, False
