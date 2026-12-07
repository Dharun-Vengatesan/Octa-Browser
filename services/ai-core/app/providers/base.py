from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any


class AIProvider(ABC):
    """Base abstraction for local and optional cloud AI providers."""

    provider_id: str
    is_local: bool

    @abstractmethod
    async def check_availability(self) -> bool:
        """Return whether the provider is currently reachable without loading models."""


class SearchProvider(ABC):
    """Base abstraction for configurable web search providers."""

    provider_id: str
    display_name: str

    @abstractmethod
    async def search(self, query: str, limit: int = 10) -> list[dict[str, Any]]:
        """Retrieve search results for the given query."""
