"""Version 1 API router aggregation."""

from fastapi import APIRouter

from omniforge.api.v1.endpoints import (
    archive,
    convert,
    favicon,
    health,
    image,
    jobs,
    media,
    ocr,
    pdf,
    pipeline,
    privacy,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(pdf.router)
api_router.include_router(image.router)
api_router.include_router(convert.router)
api_router.include_router(media.router)
api_router.include_router(ocr.router)
api_router.include_router(privacy.router)
api_router.include_router(pipeline.router)
api_router.include_router(archive.router)
api_router.include_router(favicon.router)
api_router.include_router(jobs.router)
