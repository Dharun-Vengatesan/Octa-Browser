from __future__ import annotations

from dataclasses import dataclass

from app.providers.ai_providers import OllamaAIProvider
from app.providers.search_providers import (
    BraveSearchProvider,
    DemoSearchProvider,
    DuckDuckGoSearchProvider,
    SearchCredentialsError,
    SearchUnavailableError,
    WikipediaSearchProvider,
)


@dataclass
class SearchExecutionResult:
    provider_used: str
    results: list[dict]
    contacted_external: bool
    demo_mode: bool
    warnings: list[str]


class ProviderManager:
    """Selects and executes SearchProvider and AIProvider instances without silent cloud switching."""

    def __init__(self) -> None:
        self._ddg = DuckDuckGoSearchProvider()
        self._brave = BraveSearchProvider()
        self._wiki = WikipediaSearchProvider()
        self._demo = DemoSearchProvider()

    def get_ollama_provider(self, endpoint: str, model: str) -> OllamaAIProvider:
        return OllamaAIProvider(endpoint=endpoint, model=model)

    async def execute_search(
        self,
        query: str,
        provider_id: str,
        max_results: int = 5,
        use_demo_fallback: bool = True,
    ) -> SearchExecutionResult:
        warnings: list[str] = []

        if provider_id == "brave":
            try:
                items = await self._brave.search(query, limit=max_results)
                return SearchExecutionResult(
                    provider_used=self._brave.display_name,
                    results=items,
                    contacted_external=True,
                    demo_mode=False,
                    warnings=warnings,
                )
            except (SearchCredentialsError, SearchUnavailableError) as exc:
                warnings.append(str(exc))

        if provider_id in {"duckduckgo", "startpage", "google"}:
            if provider_id in {"startpage", "google"}:
                warnings.append(
                    f"Direct API adapter for '{provider_id}' is not configured; using DuckDuckGo retrieval adapter instead."
                )
            try:
                items = await self._ddg.search(query, limit=max_results)
                return SearchExecutionResult(
                    provider_used=self._ddg.display_name,
                    results=items,
                    contacted_external=True,
                    demo_mode=False,
                    warnings=warnings,
                )
            except SearchUnavailableError as exc:
                warnings.append(str(exc))

        # Secondary public reference fallback (Wikipedia API) before demo fallback
        try:
            wiki_items = await self._wiki.search(query, limit=max_results)
            if wiki_items:
                warnings.append(
                    "Primary web search returned no results; retrieved Wikipedia reference pages."
                )
                return SearchExecutionResult(
                    provider_used=self._wiki.display_name,
                    results=wiki_items,
                    contacted_external=True,
                    demo_mode=False,
                    warnings=warnings,
                )
        except SearchUnavailableError as exc:
            warnings.append(str(exc))

        if use_demo_fallback:
            demo_items = await self._demo.search(query, limit=max_results)
            warnings.append(
                "Live web search is unavailable; displaying clearly labelled offline demo results."
            )
            return SearchExecutionResult(
                provider_used=self._demo.display_name,
                results=demo_items,
                contacted_external=False,
                demo_mode=True,
                warnings=warnings,
            )

        return SearchExecutionResult(
            provider_used="None",
            results=[],
            contacted_external=False,
            demo_mode=False,
            warnings=warnings,
        )
