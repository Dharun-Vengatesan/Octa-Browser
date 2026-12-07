from __future__ import annotations

from urllib.parse import urlparse
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from app.core.assistant_service import AssistantService
from app.core.config import get_settings
from app.core.security import verify_launch_token
from app.providers.ollama_probe import probe_ollama
from app.schemas.assistant import AssistantRequest, AssistantResponse

router = APIRouter()
_assistant_service = AssistantService()


class OllamaModelsResponse(BaseModel):
    reachable: bool
    endpoint: str
    models: list[str] = Field(default_factory=list)


@router.post("/api/v1/assistant", response_model=AssistantResponse, tags=["assistant"])
async def run_assistant(
    payload: AssistantRequest,
    _: str = Depends(verify_launch_token),
) -> AssistantResponse:
    """Run OCTA AI Assistant analysis strictly on user-selected pages."""
    return await _assistant_service.analyze(payload)


@router.get(
    "/api/v1/ollama/models",
    response_model=OllamaModelsResponse,
    tags=["assistant"],
)
async def list_ollama_models(
    endpoint: str | None = Query(default=None),
    _: str = Depends(verify_launch_token),
) -> OllamaModelsResponse:
    """List locally available Ollama models without loading model weights."""
    target = endpoint or get_settings().ollama_endpoint
    parsed = urlparse(target)
    if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
        return OllamaModelsResponse(reachable=False, endpoint=target, models=[])
    reachable, models = await probe_ollama(target)
    return OllamaModelsResponse(reachable=reachable, endpoint=target, models=models)
