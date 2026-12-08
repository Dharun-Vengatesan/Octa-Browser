from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.search import AIModeLiteral, AnswerClaim


AssistantTaskType = Literal["summarize", "qa", "key_points", "explain"]
ProviderPreference = Literal["auto", "local", "cloud"]


class SelectedPageContext(BaseModel):
    """Explicitly user-selected webpage content authorized for AI analysis."""

    tab_id: str
    title: str
    url: str
    text: str = Field(..., max_length=20000)


class AssistantRequest(BaseModel):
    """Request payload for OCTA AI Assistant analysis and contextual Q&A."""

    prompt: str = Field(..., min_length=1, max_length=2000)
    task: AssistantTaskType = Field(default="qa")
    ai_mode: AIModeLiteral = Field(default="local")
    provider_preference: ProviderPreference = Field(default="auto")
    ollama_endpoint: str = Field(default="http://127.0.0.1:11434")
    local_model: str = Field(default="qwen2.5:1.5b")
    cloud_endpoint: str = Field(default="https://api.openai.com/v1")
    cloud_model: str = Field(default="gpt-4o-mini")
    cloud_api_key: str | None = Field(default=None)
    cloud_authorized: bool = Field(default=False)
    selected_pages: list[SelectedPageContext] = Field(default_factory=list, max_length=6)


class AssistantResponse(BaseModel):
    """Grounded AI Assistant response with explicit provider & fallback transparency."""

    answer: str
    claims: list[AnswerClaim] = Field(default_factory=list)
    provider_used: str
    inference_location: Literal["local", "cloud", "extractive-local", "none"]
    model_used: str
    pages_processed: list[str] = Field(default_factory=list)
    fallback_used: bool = False
    fallback_reason: str | None = None
    requires_user_decision: bool = False
    warnings: list[str] = Field(default_factory=list)
    latency_ms: int
