from __future__ import annotations

import re

from app.core.query_processor import STOPWORDS
from app.schemas.search import AnswerClaim, ExtractedSource


def _content_tokens(text: str) -> set[str]:
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    return {t for t in tokens if len(t) > 2 and t not in STOPWORDS}


class CitationEngine:
    """
    Validates that every cited claim actually corresponds to retrieved sources
    and has lexical support in the cited source text.
    """

    def validate_claims(
        self,
        claims: list[AnswerClaim],
        sources: list[ExtractedSource],
    ) -> list[AnswerClaim]:
        source_by_index = {src.index: src for src in sources}
        validated: list[AnswerClaim] = []

        for claim in claims:
            if claim.claim_type == "uncertainty":
                validated.append(
                    AnswerClaim(
                        text=claim.text,
                        claim_type="uncertainty",
                        citation_indices=[],
                        verified=True,
                    )
                )
                continue

            claim_tokens = _content_tokens(claim.text)
            valid_citations: list[int] = []
            best_quote: str | None = claim.supporting_quote

            for idx in claim.citation_indices:
                src = source_by_index.get(idx)
                if not src:
                    continue

                source_corpus = " ".join([src.title, src.excerpt, *src.key_sentences])
                source_tokens = _content_tokens(source_corpus)
                overlap = claim_tokens & source_tokens

                # Require meaningful lexical overlap (or >=1 token for short claims)
                min_required = 1 if len(claim_tokens) <= 3 else 2
                if len(overlap) >= min_required:
                    valid_citations.append(idx)
                    if not best_quote:
                        best_quote = self._find_best_sentence(claim_tokens, src)

            if valid_citations:
                validated.append(
                    AnswerClaim(
                        text=claim.text,
                        claim_type=claim.claim_type,
                        citation_indices=valid_citations,
                        verified=True,
                        supporting_quote=best_quote,
                    )
                )
            elif claim.claim_type == "synthesis":
                validated.append(
                    AnswerClaim(
                        text=claim.text,
                        claim_type="synthesis",
                        citation_indices=[],
                        verified=False,
                        supporting_quote=None,
                    )
                )
            else:
                # Downgrade unsupported factual claims to uncertainty so OCTA never fabricates citations.
                validated.append(
                    AnswerClaim(
                        text=f"Unverified against retrieved sources: {claim.text}",
                        claim_type="uncertainty",
                        citation_indices=[],
                        verified=False,
                        supporting_quote=None,
                    )
                )

        return validated

    def _find_best_sentence(self, claim_tokens: set[str], src: ExtractedSource) -> str | None:
        candidates = src.key_sentences or ([src.excerpt] if src.excerpt else [])
        best_sentence: str | None = None
        best_score = 0
        for sentence in candidates:
            score = len(claim_tokens & _content_tokens(sentence))
            if score > best_score:
                best_score = score
                best_sentence = sentence
        return best_sentence
