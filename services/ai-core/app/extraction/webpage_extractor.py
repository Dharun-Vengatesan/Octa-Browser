from __future__ import annotations

import asyncio
from html.parser import HTMLParser
import ipaddress
import re
from urllib.parse import urlparse

import httpx
import trafilatura

from app.schemas.search import ExtractedSource, SearchResultItem

MAX_HTML_BYTES = 256 * 1024
SKIP_TAGS = {"script", "style", "noscript", "svg", "nav", "footer", "header"}


class _ReadableTextParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._skip_depth = 0
        self.chunks: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in SKIP_TAGS:
            self._skip_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0:
            cleaned = " ".join(data.split())
            if cleaned:
                self.chunks.append(cleaned)


def extract_text_from_html(html: str) -> str:
    """Extract clean article/page text using Trafilatura, falling back to HTMLParser."""
    try:
        extracted = trafilatura.extract(
            html,
            include_comments=False,
            include_tables=True,
            favor_precision=True,
        )
        if extracted and extracted.strip():
            return " ".join(extracted.split())
    except Exception:
        pass

    parser = _ReadableTextParser()
    parser.feed(html)
    parser.close()
    return " ".join(parser.chunks)


def split_sentences(text: str, limit: int = 6) -> list[str]:
    raw = re.split(r"(?<=[.!?])\s+", text.strip())
    sentences = [s.strip() for s in raw if len(s.strip()) >= 25]
    return sentences[:limit]


def is_safe_public_url(url: str) -> bool:
    """Guard against non-HTTP(S) schemes and cloud metadata / loopback SSRF targets."""
    try:
        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            return False
        host = parsed.hostname.lower()
        if host in {"localhost", "metadata.google.internal"}:
            return False
        try:
            ip = ipaddress.ip_address(host)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                return False
        except ValueError:
            pass
        return True
    except ValueError:
        return False


class WebpageExtractor:
    """Extracts readable text and key sentences from retrieved web pages."""

    def __init__(self, timeout_seconds: float = 3.5) -> None:
        self.timeout_seconds = timeout_seconds

    async def extract_one(
        self,
        result: SearchResultItem,
        client: httpx.AsyncClient,
    ) -> ExtractedSource:
        if result.is_demo:
            sentences = split_sentences(result.snippet) or ([result.snippet] if result.snippet else [])
            return ExtractedSource(
                index=result.index,
                title=result.title,
                url=result.url,
                domain=result.domain,
                excerpt=result.snippet[:600],
                key_sentences=sentences,
                fetch_status="demo",
                is_demo=True,
            )

        if not is_safe_public_url(result.url):
            sentences = split_sentences(result.snippet) or ([result.snippet] if result.snippet else [])
            return ExtractedSource(
                index=result.index,
                title=result.title,
                url=result.url,
                domain=result.domain,
                excerpt=result.snippet[:600],
                key_sentences=sentences,
                fetch_status="snippet-only",
                is_demo=False,
            )

        try:
            response = await client.get(
                result.url,
                follow_redirects=True,
                headers={
                    "User-Agent": "OCTA-Browser/0.1.0 (https://github.com/Dharun-Vengatesan/Octa-Browser)"
                },
            )
            content_type = response.headers.get("content-type", "").lower()
            if response.status_code != 200 or "html" not in content_type:
                sentences = split_sentences(result.snippet) or (
                    [result.snippet] if result.snippet else []
                )
                return ExtractedSource(
                    index=result.index,
                    title=result.title,
                    url=result.url,
                    domain=result.domain,
                    excerpt=result.snippet[:600],
                    key_sentences=sentences,
                    fetch_status="snippet-only",
                    is_demo=False,
                )

            raw_html = response.text[:MAX_HTML_BYTES]
            text = extract_text_from_html(raw_html)
            sentences = split_sentences(text, limit=6)
            if not sentences and result.snippet:
                sentences = [result.snippet]

            excerpt = (text[:750] + "...") if len(text) > 750 else text
            if not excerpt:
                excerpt = result.snippet[:600]

            return ExtractedSource(
                index=result.index,
                title=result.title,
                url=result.url,
                domain=result.domain,
                excerpt=excerpt,
                key_sentences=sentences,
                fetch_status="extracted" if text else "snippet-only",
                is_demo=False,
            )
        except (httpx.HTTPError, ValueError):
            sentences = split_sentences(result.snippet) or ([result.snippet] if result.snippet else [])
            return ExtractedSource(
                index=result.index,
                title=result.title,
                url=result.url,
                domain=result.domain,
                excerpt=result.snippet[:600],
                key_sentences=sentences,
                fetch_status="snippet-only",
                is_demo=False,
            )

    async def extract_many(
        self,
        results: list[SearchResultItem],
        max_fetch: int = 4,
    ) -> list[ExtractedSource]:
        targets = results[:max_fetch]
        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            extracted = await asyncio.gather(
                *(self.extract_one(item, client) for item in targets)
            )
        return list(extracted)
