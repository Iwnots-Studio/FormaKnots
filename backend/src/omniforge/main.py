"""FastAPI entrypoint with background temp cleanup and structured error handling."""

from __future__ import annotations

import asyncio
import hmac
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from omniforge.api.v1.router import api_router
from omniforge.config import get_settings
from omniforge.exceptions import AppError
from omniforge.services.storage import purge_expired_workspaces


async def _cleanup_loop(interval_seconds: int = 300) -> None:
    while True:
        await asyncio.sleep(interval_seconds)
        purge_expired_workspaces()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Run startup temp sweep and maintain periodic ephemeral workspace cleanup."""
    purge_expired_workspaces()
    task = asyncio.create_task(_cleanup_loop())
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        purge_expired_workspaces(max_age_seconds=0)


def create_app() -> FastAPI:
    """Instantiate and configure the FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.version,
        openapi_url=f"{settings.api_v1_prefix}/openapi.json",
        lifespan=lifespan,
    )

    @app.middleware("http")
    async def verify_ipc_token_and_catch_errors(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        expected = settings.ipc_token
        if (
            expected
            and request.method != "OPTIONS"
            and request.url.path.startswith(settings.api_v1_prefix)
            and not request.url.path.endswith("/health")
        ):
            provided = (
                request.headers.get("X-FormaKnot-Token")
                or request.query_params.get("token")
                or ""
            )
            if not hmac.compare_digest(provided, expected):
                return JSONResponse(
                    status_code=401,
                    content={
                        "error": "unauthorized_ipc",
                        "message": "Security session expired or token missing.",
                        "details": {},
                    },
                )
        try:
            return await call_next(request)
        except AppError as exc:
            return JSONResponse(
                status_code=exc.status_code,
                content={
                    "error": exc.error_code,
                    "message": exc.message,
                    "details": exc.details,
                },
            )
        except Exception as exc:
            msg = str(exc) or "Unexpected processing error."
            if "encrypted" in msg.lower() or "password" in msg.lower():
                return JSONResponse(
                    status_code=400,
                    content={
                        "error": "pdf_password_required",
                        "message": (
                            "This PDF is password-protected. Please unlock it first using "
                            "Unlock PDF before processing."
                        ),
                        "details": {},
                    },
                )
            return JSONResponse(
                status_code=500,
                content={
                    "error": "internal_error",
                    "message": msg,
                    "details": {},
                },
            )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=[
            "Content-Disposition",
            "X-Original-Bytes",
            "X-Output-Bytes",
            "X-Saved-Percent",
            "X-Target-Reached",
            "X-Engine-Used",
            "X-Removed-Fields",
            "X-Pipeline-Report",
        ],
    )

    @app.exception_handler(AppError)
    async def app_error_handler(_request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": exc.error_code,
                "message": exc.message,
                "details": exc.details,
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(_request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=500,
            content={
                "error": "internal_error",
                "message": str(exc) or "Unexpected server processing error.",
                "details": {},
            },
        )

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
