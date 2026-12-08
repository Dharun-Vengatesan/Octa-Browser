from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.intelligence_service import IntelligenceService
from app.core.security import verify_launch_token
from app.schemas.intelligence import (
    IntelligenceCommandRequest,
    IntelligenceCommandResponse,
)

router = APIRouter()
_intelligence_service = IntelligenceService()


@router.post(
    "/api/v1/intelligence/route",
    response_model=IntelligenceCommandResponse,
    tags=["intelligence"],
)
async def route_intelligence_command(
    payload: IntelligenceCommandRequest,
    _: str = Depends(verify_launch_token),
) -> IntelligenceCommandResponse:
    """
    Route multi-tab OCTA Intelligence commands strictly over explicitly selected
    or user-authorized sources while preserving source attribution.
    """
    return await _intelligence_service.execute(payload)
