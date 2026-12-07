from __future__ import annotations

from urllib.parse import urlparse

from app.core.query_processor import ProcessedQuery
from app.schemas.search import SearchResultItem


class RetrievalEngine:
    """Deduplicates and ranks retrieved search results against the processed query."""

    def rank(
        self,
        raw_results: list[dict],
        processed_query: ProcessedQuery,
        max_results: int = 5,
    ) -> list[SearchResultItem]:
        seen_urls: set[str] = set()
        scored: list[tuple[float, SearchResultItem]] = []

        for item in raw_results:
            url = str(item.get("url", "")).strip()
            title = str(item.get("title", "")).strip()
            snippet = str(item.get("snippet", "")).strip()
            if not url or url in seen_urls:
                continue

            parsed = urlparse(url)
            if parsed.scheme not in {"http", "https"}:
                continue

            seen_urls.add(url)
            domain = parsed.hostname or ""
            haystack = f"{title} {snippet} {domain}".lower()

            keyword_hits = sum(1 for kw in processed_query.keywords if kw in haystack)
            score = float(keyword_hits) * 2.0
            if parsed.scheme == "https":
                score += 0.5
            if snippet:
                score += 0.25

            scored.append(
                (
                    score,
                    SearchResultItem(
                        index=0,
                        title=title or domain or url,
                        url=url,
                        snippet=snippet,
                        domain=domain,
                        score=round(score, 2),
                        is_demo=bool(item.get("is_demo", False)),
                    ),
                )
            )

        scored.sort(key=lambda pair: pair[0], reverse=True)
        top = [pair[1] for pair in scored[:max_results]]
        for idx, result in enumerate(top, start=1):
            result.index = idx
        return top
