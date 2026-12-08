from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.core.config import get_settings
from app.core.security import verify_launch_token
from app.providers.ollama_probe import probe_ollama
from app.schemas.health import AuthenticatedHealthResponse, PublicHealthResponse

router = APIRouter()


@router.get("/health", response_model=PublicHealthResponse, tags=["health"])
async def public_health() -> PublicHealthResponse:
    """Minimal liveness probe exposing no sensitive system or user state."""
    settings = get_settings()
    return PublicHealthResponse(
        status="ok",
        service=settings.service_name,
        version=settings.version,
    )


@router.get(
    "/api/v1/health",
    response_model=AuthenticatedHealthResponse,
    tags=["health"],
)
async def authenticated_health(
    check_ollama: bool = Query(default=False),
    ollama_endpoint: str | None = Query(default=None),
    _: str = Depends(verify_launch_token),
) -> AuthenticatedHealthResponse:
    """Authenticated system health endpoint for the OCTA Electron main process."""
    settings = get_settings()
    ollama_reachable = False
    ollama_models: list[str] = []

    if check_ollama:
        target = ollama_endpoint or settings.ollama_endpoint
        ollama_reachable, ollama_models = await probe_ollama(target)

    return AuthenticatedHealthResponse(
        status="ok",
        service=settings.service_name,
        version=settings.version,
        bind_host=settings.bind_host,
        port=settings.port,
        authenticated=True,
        ai_mode=settings.ai_mode,
        ollama_reachable=ollama_reachable,
        ollama_models=ollama_models,
    )
