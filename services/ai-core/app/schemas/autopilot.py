from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.search import AIModeLiteral


AutopilotToolName = Literal[
    "open_tab",
    "switch_tab",
    "close_tab",
    "navigate",
    "back",
    "forward",
    "reload",
    "scroll",
    "click",
    "fill",
    "find_in_page",
    "extract_context",
    "screenshot",
]


class OpenTabSummary(BaseModel):
    id: str
    title: str
    url: str


class AutopilotPlanRequest(BaseModel):
    instruction: str = Field(..., min_length=1, max_length=1000)
    active_tab_id: str | None = None
    active_tab_url: str | None = None
    active_tab_title: str | None = None
    open_tabs: list[OpenTabSummary] = Field(default_factory=list, max_length=25)
    ai_mode: AIModeLiteral = Field(default="local")
    ollama_endpoint: str = Field(default="http://127.0.0.1:11434")
    model: str = Field(default="qwen2.5:1.5b")


class AutopilotPlannedStep(BaseModel):
    step_index: int
    tool: AutopilotToolName
    description: str
    url: str | None = None
    tab_id: str | None = None
    direction: Literal["up", "down", "top", "bottom"] | None = None
    amount_px: int | None = None
    target: str | None = None
    value: str | None = None
    requires_confirmation: bool = False
    confirmation_reason: str | None = None


class AutopilotPlanResponse(BaseModel):
    instruction: str
    planner_used: str
    steps: list[AutopilotPlannedStep] = Field(default_factory=list)
    rejected_steps: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    latency_ms: int
