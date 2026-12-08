from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.agent_orchestrator import AgentOrchestrator
from app.core.security import verify_launch_token
from app.schemas.autopilot import AutopilotPlanRequest, AutopilotPlanResponse

router = APIRouter()
_orchestrator = AgentOrchestrator()


@router.post(
    "/api/v1/autopilot/plan",
    response_model=AutopilotPlanResponse,
    tags=["autopilot"],
)
async def create_autopilot_plan(
    payload: AutopilotPlanRequest,
    _: str = Depends(verify_launch_token),
) -> AutopilotPlanResponse:
    """Convert natural-language instruction into validated browser tool steps."""
    return await _orchestrator.create_plan(payload)
