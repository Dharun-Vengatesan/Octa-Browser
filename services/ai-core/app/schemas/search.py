from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


AIModeLiteral = Literal["local", "cloud", "hybrid", "offline"]


class AISearchRequest(BaseModel):
    """Input payload for the OCTA evidence-grounded AI search pipeline."""

    query: str = Field(..., min_length=1, max_length=500)
    search_provider: str = Field(default="duckduckgo")
    ai_mode: AIModeLiteral = Field(default="local")
    ollama_endpoint: str = Field(default="http://127.0.0.1:11434")
    model: str = Field(default="qwen2.5:1.5b")
    max_sources: int = Field(default=5, ge=1, le=8)
    cloud_authorized: bool = Field(default=False)
    use_demo_fallback: bool = Field(default=True)


class SearchResultItem(BaseModel):
    """A single traditional search result retrieved by a SearchProvider."""

    index: int
    title: str
    url: str
    snippet: str
    domain: str
    score: float = 0.0
    is_demo: bool = False


class ExtractedSource(BaseModel):
    """Cleaned webpage content or snippet backing citation validation."""

    index: int
    title: str
    url: str
    domain: str
    excerpt: str
    key_sentences: list[str] = Field(default_factory=list)
    fetch_status: Literal["extracted", "snippet-only", "failed", "demo"]
    is_demo: bool = False


class AnswerClaim(BaseModel):
    """A single claim in the AI answer with validated citation metadata."""

    text: str
    claim_type: Literal["source-grounded", "synthesis", "uncertainty"]
    citation_indices: list[int] = Field(default_factory=list)
    verified: bool = False
    supporting_quote: str | None = None


class SearchDisclosure(BaseModel):
    """Transparent runtime disclosure for AI processing and external retrieval."""

    ai_mode: AIModeLiteral
    ai_provider_used: str
    inference_location: Literal["local", "cloud", "extractive-local", "none"]
    search_provider_used: str
    search_contacted_external: bool
    demo_mode: bool
    warnings: list[str] = Field(default_factory=list)


class AISearchResponse(BaseModel):
    """Full response returned to OCTA desktop for AI Search rendering."""

    query: str
    normalized_query: str
    intent: str
    results: list[SearchResultItem]
    extracted_sources: list[ExtractedSource]
    claims: list[AnswerClaim]
    summary_markdown: str
    uncertainty_note: str | None = None
    disclosure: SearchDisclosure
    latency_ms: int
