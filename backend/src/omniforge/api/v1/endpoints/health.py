"""Health and capability reporting endpoints."""

from fastapi import APIRouter

from omniforge.capabilities import detect_capabilities
from omniforge.config import get_settings
from omniforge.schemas import HealthResponse

router = APIRouter(tags=["system"])


@router.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Return service liveness and application version."""
    settings = get_settings()
    return HealthResponse(status="healthy", version=settings.version)


@router.get("/capabilities")
async def get_capabilities() -> dict[str, object]:
    """Return detected native binaries and Python conversion capabilities."""
    return detect_capabilities().to_dict()
