"""Application configuration using Pydantic settings."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration for the FormaKnot (by IWNOTS) backend API."""

    model_config = SettingsConfigDict(
        env_prefix="FORMAKNOT_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "FormaKnot API by IWNOTS"
    version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    max_upload_mb: int = Field(default=500, ge=1, le=2048)
    temp_ttl_seconds: int = Field(default=900, ge=60, le=86400)
    temp_dir: Path = Path("./tmp/formaknot")
    ipc_token: str | None = None
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "tauri://localhost",
            "http://tauri.localhost",
            "https://tauri.localhost",
            "capacitor://localhost",
            "http://localhost",
            "https://localhost",
        ]
    )

    @property
    def max_upload_bytes(self) -> int:
        """Maximum allowed upload payload in bytes."""
        return self.max_upload_mb * 1024 * 1024


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    settings = Settings()
    settings.temp_dir.mkdir(parents=True, exist_ok=True)
    return settings
