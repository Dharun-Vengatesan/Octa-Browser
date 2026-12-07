from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field


class PublicHealthResponse(BaseModel):
    """Minimal unauthenticated liveness payload."""

    status: Literal["ok"]
    service: str
    version: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class AuthenticatedHealthResponse(BaseModel):
    """Detailed runtime health payload for authenticated desktop callers."""

    status: Literal["ok"]
    service: str
    version: str
    bind_host: str
    port: int
    authenticated: bool
    ai_mode: str
    ollama_reachable: bool
    ollama_models: list[str] = Field(default_factory=list)
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
