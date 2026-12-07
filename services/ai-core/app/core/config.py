from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class CoreSettings:
    """Runtime settings for the OCTA ai-core FastAPI service."""

    service_name: str = "octa-ai-core"
    version: str = "0.0.1"
    bind_host: str = "127.0.0.1"
    port: int = int(os.getenv("OCTA_CORE_PORT", "47831"))
    launch_token: str = os.getenv("OCTA_CORE_TOKEN", "")
    ai_mode: str = os.getenv("OCTA_AI_MODE", "local")
    ollama_endpoint: str = os.getenv("OCTA_OLLAMA_ENDPOINT", "http://127.0.0.1:11434")
    allowed_origins: tuple[str, ...] = (
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    )


def get_settings() -> CoreSettings:
    """Return runtime settings loaded from process environment variables."""
    return CoreSettings(
        port=int(os.getenv("OCTA_CORE_PORT", "47831")),
        launch_token=os.getenv("OCTA_CORE_TOKEN", ""),
        ai_mode=os.getenv("OCTA_AI_MODE", "local"),
        ollama_endpoint=os.getenv("OCTA_OLLAMA_ENDPOINT", "http://127.0.0.1:11434"),
    )
