from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.ai_orchestrator import AIOrchestrator
from app.core.security import verify_launch_token
from app.schemas.search import AISearchRequest, AISearchResponse

router = APIRouter()
_orchestrator = AIOrchestrator()


@router.post("/api/v1/search", response_model=AISearchResponse, tags=["search"])
async def run_ai_search(
    payload: AISearchRequest,
    _: str = Depends(verify_launch_token),
) -> AISearchResponse:
    """Execute OCTA's evidence-grounded AI search pipeline."""
    return await _orchestrator.run_search(payload)
