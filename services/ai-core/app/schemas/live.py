from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.assistant import SelectedPageContext
from app.schemas.search import AIModeLiteral


class ChatMessageItem(BaseModel):
    """Single message in a continuous OCTA Live conversation."""

    role: Literal["user", "assistant", "system"]
    content: str = Field(..., min_length=1, max_length=12000)


class LiveChatRequest(BaseModel):
    """Multi-turn chat request for OCTA Live."""

    conversation_id: str = Field(..., min_length=1)
    message: str = Field(..., min_length=1, max_length=4000)
    history: list[ChatMessageItem] = Field(default_factory=list, max_length=40)
    ai_mode: AIModeLiteral = Field(default="local")
    ollama_endpoint: str = Field(default="http://127.0.0.1:11434")
    model: str = Field(default="qwen2.5:1.5b")
    max_context_chars: int = Field(default=6000, ge=500, le=24000)
    selected_pages: list[SelectedPageContext] = Field(default_factory=list, max_length=6)


class LiveChatResponse(BaseModel):
    """Multi-turn chat response from OCTA Live."""

    conversation_id: str
    reply: str
    model_used: str
    ollama_reachable: bool
    model_available: bool
    inference_location: Literal["local", "extractive-local", "none"]
    pages_processed: list[str] = Field(default_factory=list)
    fallback_used: bool = False
    fallback_reason: str | None = None
    latency_ms: int


class OllamaStatusResponse(BaseModel):
    """Availability status for local Ollama service and configured model."""

    ollama_reachable: bool
    endpoint: str
    configured_model: str
    model_available: bool
    available_models: list[str] = Field(default_factory=list)
