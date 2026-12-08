from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.search import AIModeLiteral, AnswerClaim
from app.schemas.assistant import ProviderPreference


ResearchAction = Literal["summarize", "compare", "qa"]


class ResearchSourceInput(BaseModel):
    """A source attached to a Private Research Workspace session."""

    source_id: str
    tab_id: str | None = None
    title: str
    url: str
    text: str = Field(..., max_length=25000)
    excluded: bool = False


class ResearchComparisonRow(BaseModel):
    """Structured multi-source comparison entry."""

    topic: str
    agreement: str
    differences: str
    citation_indices: list[int] = Field(default_factory=list)


class ResearchCitation(BaseModel):
    """Organized citation entry with supporting claim count."""

    index: int
    title: str
    url: str
    excerpt: str
    supporting_claims_count: int = 0


class ResearchAnalyzeRequest(BaseModel):
    """Payload for multi-source analysis, comparison, and Q&A."""

    session_title: str = Field(default="Untitled Research Session", max_length=200)
    action: ResearchAction = Field(default="summarize")
    prompt: str = Field(..., min_length=1, max_length=2000)
    ai_mode: AIModeLiteral = Field(default="local")
    provider_preference: ProviderPreference = Field(default="auto")
    ollama_endpoint: str = Field(default="http://127.0.0.1:11434")
    local_model: str = Field(default="qwen2.5:1.5b")
    cloud_endpoint: str = Field(default="https://api.openai.com/v1")
    cloud_model: str = Field(default="gpt-4o-mini")
    cloud_api_key: str | None = None
    cloud_authorized: bool = False
    sources: list[ResearchSourceInput] = Field(default_factory=list, max_length=12)


class ResearchAnalyzeResponse(BaseModel):
    """Grounded multi-source research output with organized citations."""

    answer: str
    claims: list[AnswerClaim] = Field(default_factory=list)
    comparison_matrix: list[ResearchComparisonRow] = Field(default_factory=list)
    citations: list[ResearchCitation] = Field(default_factory=list)
    provider_used: str
    inference_location: Literal["local", "cloud", "extractive-local", "none"]
    sources_processed: list[str] = Field(default_factory=list)
    fallback_used: bool = False
    fallback_reason: str | None = None
    requires_user_decision: bool = False
    warnings: list[str] = Field(default_factory=list)
    latency_ms: int
