"""Domain-specific exception hierarchy for FormaKnot processing pipelines."""

from typing import Any


class AppError(Exception):
    """Base exception for all structured application errors."""

    status_code: int = 500
    error_code: str = "internal_error"

    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        error_code: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code
        if error_code is not None:
            self.error_code = error_code
        self.details = details or {}


class ValidationError(AppError):
    """Raised when user inputs, file types, or parameters fail validation."""

    status_code = 400
    error_code = "validation_error"


class CapabilityError(AppError):
    """Raised when a required external binary or optional engine is missing."""

    status_code = 501
    error_code = "capability_unavailable"


class ProcessingError(AppError):
    """Raised when file conversion, compression, or transformation fails."""

    status_code = 422
    error_code = "processing_error"


class TargetUnreachableError(AppError):
    """Raised when strict target size constraints cannot be satisfied cleanly."""

    status_code = 422
    error_code = "target_size_unreachable"
