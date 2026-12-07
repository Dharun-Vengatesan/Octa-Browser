from __future__ import annotations

import re
from dataclasses import dataclass

STOPWORDS = {
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "by",
    "for",
    "from",
    "how",
    "in",
    "is",
    "it",
    "of",
    "on",
    "or",
    "that",
    "the",
    "this",
    "to",
    "what",
    "when",
    "where",
    "which",
    "who",
    "why",
    "with",
}


@dataclass(frozen=True)
class ProcessedQuery:
    raw_query: str
    normalized_query: str
    intent: str
    keywords: list[str]


class QueryProcessor:
    """Normalizes user search queries and classifies research intent."""

    def analyze(self, raw_query: str) -> ProcessedQuery:
        normalized = " ".join(raw_query.strip().split())
        lower = normalized.lower()

        if any(tok in lower for tok in (" vs ", "compare", "difference between", "versus")):
            intent = "comparison"
        elif lower.startswith(("what ", "why ", "how ", "when ", "where ", "who ", "is ", "can ")):
            intent = "question"
        elif "." in lower and " " not in lower:
            intent = "navigational"
        else:
            intent = "research"

        tokens = re.findall(r"[a-z0-9]+", lower)
        keywords = [tok for tok in tokens if len(tok) > 1 and tok not in STOPWORDS]
        if not keywords and tokens:
            keywords = tokens

        return ProcessedQuery(
            raw_query=raw_query,
            normalized_query=normalized,
            intent=intent,
            keywords=keywords,
        )
