from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.research_service import ResearchService
from app.core.security import verify_launch_token
from app.schemas.research import ResearchAnalyzeRequest, ResearchAnalyzeResponse

router = APIRouter()
_research_service = ResearchService()


@router.post(
    "/api/v1/research/analyze",
    response_model=ResearchAnalyzeResponse,
    tags=["research"],
)
async def analyze_research_session(
    payload: ResearchAnalyzeRequest,
    _: str = Depends(verify_launch_token),
) -> ResearchAnalyzeResponse:
    """Execute multi-source research summarization, comparison, or Q&A."""
    return await _research_service.analyze(payload)
