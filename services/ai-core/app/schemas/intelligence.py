from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.assistant import ProviderPreference
from app.schemas.research import (
    ResearchCitation,
    ResearchComparisonRow,
    ResearchSourceInput,
)
from app.schemas.search import AIModeLiteral, AnswerClaim

IntelligenceIntent = Literal[
    "summarize_tabs",
    "compare_tabs",
    "diff_products",
    "research_topic",
    "save_research",
    "chat",
]


class IntelligenceCommandRequest(BaseModel):
    """Natural-language multi-tab OCTA Intelligence command payload."""

    command: str = Field(..., min_length=1, max_length=2000)
    selected_sources: list[ResearchSourceInput] = Field(default_factory=list, max_length=12)
    ai_mode: AIModeLiteral = Field(default="local")
    provider_preference: ProviderPreference = Field(default="auto")
    ollama_endpoint: str = Field(default="http://127.0.0.1:11434")
    local_model: str = Field(default="qwen2.5:1.5b")
    cloud_endpoint: str = Field(default="https://api.openai.com/v1")
    cloud_model: str = Field(default="gpt-4o-mini")
    cloud_api_key: str | None = None
    cloud_authorized: bool = False
    search_provider: str = Field(default="duckduckgo")


class IntelligenceCommandResponse(BaseModel):
    """Structured multi-tab Intelligence response with explicit provenance."""

    intent: IntelligenceIntent
    answer: str
    claims: list[AnswerClaim] = Field(default_factory=list)
    comparison_matrix: list[ResearchComparisonRow] = Field(default_factory=list)
    citations: list[ResearchCitation] = Field(default_factory=list)
    sources_processed: list[str] = Field(default_factory=list)
    provider_used: str
    inference_location: Literal["local", "cloud", "extractive-local", "none"]
    requires_tab_selection: bool = False
    save_recommended: bool = False
    topic_extracted: str | None = None
    warnings: list[str] = Field(default_factory=list)
    latency_ms: int
