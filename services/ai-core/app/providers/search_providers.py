from __future__ import annotations

from html.parser import HTMLParser
import os
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

import httpx

from app.providers.base import SearchProvider


class SearchCredentialsError(Exception):
    """Raised when a configured search API provider lacks credentials."""


class SearchUnavailableError(Exception):
    """Raised when a live search provider is unreachable or returns no usable response."""


class _DuckDuckGoHtmlParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.results: list[dict[str, Any]] = []
        self._in_title_link = False
        self._in_snippet = False
        self._current_href = ""
        self._current_title: list[str] = []
        self._current_snippet: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = dict(attrs)
        cls = attr_map.get("class") or ""
        if tag == "a" and "result__a" in cls:
            self._in_title_link = True
            self._current_href = attr_map.get("href") or ""
            self._current_title = []
        elif tag in {"a", "div", "span"} and "result__snippet" in cls:
            self._in_snippet = True
            self._current_snippet = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "a" and self._in_title_link:
            self._in_title_link = False
            title = " ".join("".join(self._current_title).split())
            url = self._decode_ddg_url(self._current_href)
            if title and url:
                self.results.append(
                    {"title": title, "url": url, "snippet": "", "is_demo": False}
                )
        elif self._in_snippet and tag in {"a", "div", "span"}:
            self._in_snippet = False
            snippet = " ".join("".join(self._current_snippet).split())
            if self.results and not self.results[-1]["snippet"]:
                self.results[-1]["snippet"] = snippet

    def handle_data(self, data: str) -> None:
        if self._in_title_link:
            self._current_title.append(data)
        elif self._in_snippet:
            self._current_snippet.append(data)

    @staticmethod
    def _decode_ddg_url(href: str) -> str:
        if href.startswith("//"):
            href = "https:" + href
        parsed = urlparse(href)
        if "duckduckgo.com" in parsed.netloc and parsed.path.startswith("/l/"):
            qs = parse_qs(parsed.query)
            if "uddg" in qs and qs["uddg"]:
                return unquote(qs["uddg"][0])
        if parsed.scheme in {"http", "https"}:
            return href
        return ""


class DuckDuckGoSearchProvider(SearchProvider):
    """Live web search adapter using DuckDuckGo's public HTML endpoint (no API key)."""

    provider_id = "duckduckgo"
    display_name = "DuckDuckGo"

    async def search(self, query: str, limit: int = 10) -> list[dict[str, Any]]:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.post(
                    "https://html.duckduckgo.com/html/",
                    data={"q": query},
                    headers={
                        "User-Agent": "OCTA-Browser/0.0.3",
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    follow_redirects=True,
                )
                if response.status_code != 200:
                    raise SearchUnavailableError(
                        f"DuckDuckGo returned HTTP {response.status_code}"
                    )
                parser = _DuckDuckGoHtmlParser()
                parser.feed(response.text)
                parser.close()
                if not parser.results:
                    raise SearchUnavailableError(
                        "DuckDuckGo returned no parseable search results."
                    )
                return parser.results[:limit]
        except httpx.HTTPError as exc:
            raise SearchUnavailableError(f"DuckDuckGo request failed: {exc}") from exc


class BraveSearchProvider(SearchProvider):
    """Brave Search API adapter (requires OCTA_BRAVE_API_KEY)."""

    provider_id = "brave"
    display_name = "Brave Search API"

    async def search(self, query: str, limit: int = 10) -> list[dict[str, Any]]:
        api_key = os.getenv("OCTA_BRAVE_API_KEY", "").strip()
        if not api_key:
            raise SearchCredentialsError(
                "OCTA_BRAVE_API_KEY is not configured for Brave Search API."
            )
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(
                    "https://api.search.brave.com/res/v1/web/search",
                    params={"q": query, "count": min(limit, 10)},
                    headers={
                        "Accept": "application/json",
                        "X-Subscription-Token": api_key,
                    },
                )
                if response.status_code != 200:
                    raise SearchUnavailableError(
                        f"Brave Search API returned HTTP {response.status_code}"
                    )
                payload = response.json()
                web_items = payload.get("web", {}).get("results", [])
                return [
                    {
                        "title": item.get("title", ""),
                        "url": item.get("url", ""),
                        "snippet": item.get("description", ""),
                        "is_demo": False,
                    }
                    for item in web_items[:limit]
                    if item.get("url")
                ]
        except httpx.HTTPError as exc:
            raise SearchUnavailableError(f"Brave Search request failed: {exc}") from exc


class WikipediaSearchProvider(SearchProvider):
    """Secondary public JSON reference search adapter via MediaWiki API."""

    provider_id = "wikipedia"
    display_name = "Wikipedia Reference API"

    async def search(self, query: str, limit: int = 6) -> list[dict[str, Any]]:
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                response = await client.get(
                    "https://en.wikipedia.org/w/api.php",
                    params={
                        "action": "query",
                        "list": "search",
                        "srsearch": query,
                        "srlimit": min(limit, 6),
                        "format": "json",
                    },
                    headers={
                        "User-Agent": "OCTA-Browser/0.1.0 (https://github.com/Dharun-Vengatesan/Octa-Browser)"
                    },
                )
                if response.status_code != 200:
                    raise SearchUnavailableError(
                        f"Wikipedia API returned HTTP {response.status_code}"
                    )
                payload = response.json()
                items = payload.get("query", {}).get("search", [])
                results: list[dict[str, Any]] = []
                for item in items:
                    title = str(item.get("title", "")).strip()
                    snippet_raw = str(item.get("snippet", ""))
                    # Strip MediaWiki searchmatch span tags safely
                    snippet = (
                        snippet_raw.replace('<span class="searchmatch">', "")
                        .replace("</span>", "")
                    )
                    if title:
                        slug = title.replace(" ", "_")
                        results.append(
                            {
                                "title": f"{title} — Wikipedia",
                                "url": f"https://en.wikipedia.org/wiki/{slug}",
                                "snippet": snippet,
                                "is_demo": False,
                            }
                        )
                return results
        except httpx.HTTPError as exc:
            raise SearchUnavailableError(f"Wikipedia API failed: {exc}") from exc


class DemoSearchProvider(SearchProvider):
    """
    Clearly labelled offline demo adapter used only when live search credentials
    or internet connectivity are unavailable. Never masquerades as live web data.
    """

    provider_id = "demo"
    display_name = "Demo Offline Corpus (Clearly Labelled)"

    CORPUS = [
        {
            "title": "[DEMO] OCTA Local-First Privacy Architecture",
            "url": "https://example.org/octa-demo/privacy-architecture",
            "snippet": (
                "OCTA isolates remote webpages in sandboxed Chromium WebContentsView instances "
                "using the persist:octa-web partition while keeping settings, bookmarks, and "
                "site permissions in local SQLite."
            ),
            "is_demo": True,
        },
        {
            "title": "[DEMO] Ollama Local Language Model Inference",
            "url": "https://example.org/octa-demo/ollama-local-ai",
            "snippet": (
                "Ollama runs quantized open-weights language models locally on 127.0.0.1:11434 "
                "without sending prompts or retrieved webpage text to third-party cloud APIs."
            ),
            "is_demo": True,
        },
        {
            "title": "[DEMO] Evidence-Grounded AI Search & Citation Validation",
            "url": "https://example.org/octa-demo/citation-validation",
            "snippet": (
                "Evidence-grounded search pipelines verify that every cited claim matches "
                "retrieved source passages and explicitly separate factual citations from "
                "AI interpretation or uncertainty."
            ),
            "is_demo": True,
        },
        {
            "title": "[DEMO] Electron WebContentsView Security Hardening",
            "url": "https://example.org/octa-demo/electron-security",
            "snippet": (
                "Modern Electron browsers enforce nodeIntegration: false, contextIsolation: true, "
                "sandbox: true, strict Content Security Policy headers, and IPC sender validation."
            ),
            "is_demo": True,
        },
    ]

    async def search(self, query: str, limit: int = 10) -> list[dict[str, Any]]:
        tokens = [t for t in query.lower().split() if len(t) > 1]
        scored: list[tuple[int, dict[str, Any]]] = []
        for entry in self.CORPUS:
            haystack = f"{entry['title']} {entry['snippet']}".lower()
            hits = sum(1 for tok in tokens if tok in haystack)
            scored.append((hits, dict(entry)))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [pair[1] for pair in scored[:limit]]
