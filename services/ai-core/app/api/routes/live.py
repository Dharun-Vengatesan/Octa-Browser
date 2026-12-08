from __future__ import annotations

from urllib.parse import urlparse
from fastapi import APIRouter, Depends, Query

from app.core.config import get_settings
from app.core.live_service import LiveChatService
from app.core.security import verify_launch_token
from app.providers.ollama_probe import probe_ollama
from app.schemas.live import LiveChatRequest, LiveChatResponse, OllamaStatusResponse

router = APIRouter()
_live_service = LiveChatService()


@router.post("/api/v1/live/chat", response_model=LiveChatResponse, tags=["live"])
async def live_chat(
    payload: LiveChatRequest,
    _: str = Depends(verify_launch_token),
) -> LiveChatResponse:
    """Continuous multi-turn OCTA Live conversation endpoint."""
    return await _live_service.chat(payload)


@router.get("/api/v1/ollama/status", response_model=OllamaStatusResponse, tags=["live"])
async def ollama_status(
    endpoint: str | None = Query(default=None),
    model: str = Query(default="qwen2.5:1.5b"),
    _: str = Depends(verify_launch_token),
) -> OllamaStatusResponse:
    """Check whether local Ollama and the configured model are available."""
    target = endpoint or get_settings().ollama_endpoint
    parsed = urlparse(target)
    if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
        return OllamaStatusResponse(
            ollama_reachable=False,
            endpoint=target,
            configured_model=model,
            model_available=False,
            available_models=[],
        )

    reachable, models = await probe_ollama(target)
    model_available = any(
        m == model or m.split(":")[0] == model.split(":")[0] for m in models
    )
    return OllamaStatusResponse(
        ollama_reachable=reachable,
        endpoint=target,
        configured_model=model,
        model_available=model_available,
        available_models=models,
    )
