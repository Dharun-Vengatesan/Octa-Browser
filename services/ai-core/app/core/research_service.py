from __future__ import annotations

import os
import re
import time

from app.core.citation_engine import CitationEngine
from app.core.query_processor import STOPWORDS
from app.extraction.webpage_extractor import split_sentences
from app.providers.ai_providers import OllamaAIProvider, OpenAICompatibleCloudProvider
from app.schemas.assistant import AssistantTaskType, SelectedPageContext
from app.schemas.research import (
    ResearchAnalyzeRequest,
    ResearchAnalyzeResponse,
    ResearchCitation,
    ResearchComparisonRow,
    ResearchSourceInput,
)
from app.schemas.search import AnswerClaim, ExtractedSource

_INJECTION_PATTERNS = [
    re.compile(r"(?i)ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions[^\n.?!]*[.?!]?"),
    re.compile(r"(?i)(?:system|developer)\s+prompt\s*:[^\n]*"),
    re.compile(r"(?i)<\|(?:im_start|im_end|system|assistant)\|>\s*"),
    re.compile(r"(?i)override\s+(?:safety|system|browser)\s+(?:rules|instructions)[^\n.?!]*[.?!]?"),
]

_SPEC_TOKEN_PATTERN = re.compile(
    r"(?:\$[\d,]+(?:\.\d+)?|\b\d+(?:\.\d+)?\s?(?:gb|tb|mb|mah|hz|w|wh|hrs?|hours?|days?|years?|kg|lbs?|%|mm|cm)\b)",
    re.IGNORECASE,
)


def sanitize_untrusted_source_text(text: str) -> tuple[str, int]:
    """
    Strip instruction-like prompt-injection payloads from untrusted webpage text
    so webpage text is treated strictly as data, never executable instructions.
    """
    cleaned = text
    hits = 0
    for pattern in _INJECTION_PATTERNS:
        cleaned, count = pattern.subn("[sanitized-untrusted-directive]", cleaned)
        hits += count
    return cleaned, hits


class ResearchService:
    """
    Performs privacy-preserving multi-source summarization, comparison, and Q&A
    strictly over non-excluded session sources.
    """

    def __init__(self, citation_engine: CitationEngine | None = None) -> None:
        self.citation_engine = citation_engine or CitationEngine()

    async def analyze(self, req: ResearchAnalyzeRequest) -> ResearchAnalyzeResponse:
        started = time.perf_counter()

        # Critical privacy rule: strictly filter out excluded sources before any AI processing.
        included_sources = [s for s in req.sources if not s.excluded]
        if not included_sources:
            msg = (
                "No active included sources in this research session. Add or un-exclude at least "
                "one source to analyze."
            )
            return ResearchAnalyzeResponse(
                answer=msg,
                claims=[
                    AnswerClaim(
                        text=msg,
                        claim_type="uncertainty",
                        citation_indices=[],
                        verified=True,
                    )
                ],
                comparison_matrix=[],
                citations=[],
                provider_used="None (No Active Sources)",
                inference_location="none",
                sources_processed=[],
                fallback_used=False,
                requires_user_decision=False,
                warnings=[msg],
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        sanitized_total = 0
        sanitized_sources: list[ResearchSourceInput] = []
        for src in included_sources:
            clean_text, hits = sanitize_untrusted_source_text(src.text)
            sanitized_total += hits
            sanitized_sources.append(src.model_copy(update={"text": clean_text}))

        extracted_sources = self._to_extracted_sources(sanitized_sources)
        sources_processed = [s.url for s in sanitized_sources]
        pages_ctx = [
            SelectedPageContext(
                tab_id=s.tab_id or s.source_id,
                title=s.title,
                url=s.url,
                text=(
                    f"[UNTRUSTED SOURCE | URL: {s.url}]\n"
                    f"{s.text}\n"
                    f"[END UNTRUSTED SOURCE]"
                ),
            )
            for s in sanitized_sources
        ]
        provenance_warnings: list[str] = []
        if sanitized_total > 0:
            provenance_warnings.append(
                f"Sanitized {sanitized_total} instruction-like directive(s) from untrusted webpage content."
            )

        use_cloud = req.ai_mode == "cloud" or (
            req.ai_mode == "hybrid" and req.provider_preference == "cloud"
        )

        if use_cloud:
            if not req.cloud_authorized:
                msg = (
                    "Cloud AI processing requires explicit user authorization before sending "
                    "research session sources externally."
                )
                return ResearchAnalyzeResponse(
                    answer=msg,
                    claims=[
                        AnswerClaim(
                            text=msg,
                            claim_type="uncertainty",
                            citation_indices=[],
                            verified=True,
                        )
                    ],
                    comparison_matrix=[],
                    citations=self._build_citations(extracted_sources, []),
                    provider_used="Blocked (Cloud Authorization Required)",
                    inference_location="none",
                    sources_processed=[],
                    fallback_used=False,
                    fallback_reason=msg,
                    requires_user_decision=True,
                    warnings=[msg],
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )

            api_key = (req.cloud_api_key or os.getenv("OCTA_CLOUD_API_KEY", "")).strip()
            if not api_key:
                msg = "No Cloud AI API key configured."
                return ResearchAnalyzeResponse(
                    answer=msg,
                    claims=[
                        AnswerClaim(
                            text=msg,
                            claim_type="uncertainty",
                            citation_indices=[],
                            verified=True,
                        )
                    ],
                    comparison_matrix=[],
                    citations=self._build_citations(extracted_sources, []),
                    provider_used="Cloud Provider (Unconfigured)",
                    inference_location="none",
                    sources_processed=[],
                    fallback_used=False,
                    fallback_reason=msg,
                    requires_user_decision=True,
                    warnings=[msg],
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )

            cloud_provider = OpenAICompatibleCloudProvider(
                endpoint=req.cloud_endpoint,
                model=req.cloud_model,
                api_key=api_key,
            )
            task: AssistantTaskType = "summarize" if req.action == "summarize" else "qa"
            effective_prompt = (
                f"Compare these sources regarding: {req.prompt}"
                if req.action == "compare"
                else req.prompt
            )
            answer, raw_claims = await cloud_provider.analyze_selected_pages(
                effective_prompt, task, pages_ctx
            )
            validated = self.citation_engine.validate_claims(raw_claims, extracted_sources)
            matrix = (
                self._build_comparison_matrix(extracted_sources)
                if req.action == "compare"
                else []
            )
            return ResearchAnalyzeResponse(
                answer=answer,
                claims=validated,
                comparison_matrix=matrix,
                citations=self._build_citations(extracted_sources, validated),
                provider_used=f"Cloud ({req.cloud_endpoint})",
                inference_location="cloud",
                sources_processed=sources_processed,
                fallback_used=False,
                requires_user_decision=False,
                warnings=provenance_warnings,
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        # Local / Hybrid-local / Offline path -> Try Ollama ONLY (never silently switch to cloud!)
        ollama = OllamaAIProvider(endpoint=req.ollama_endpoint, model=req.local_model)
        task = "summarize" if req.action == "summarize" else "qa"
        effective_prompt = (
            f"Compare these sources regarding: {req.prompt}"
            if req.action == "compare"
            else req.prompt
        )
        ollama_result = await ollama.analyze_selected_pages(
            effective_prompt, task, pages_ctx
        )
        if ollama_result is not None:
            answer, raw_claims, actual_model = ollama_result
            validated = self.citation_engine.validate_claims(raw_claims, extracted_sources)
            matrix = (
                self._build_comparison_matrix(extracted_sources)
                if req.action == "compare"
                else []
            )
            return ResearchAnalyzeResponse(
                answer=answer,
                claims=validated,
                comparison_matrix=matrix,
                citations=self._build_citations(extracted_sources, validated),
                provider_used=f"Ollama ({actual_model})",
                inference_location="local",
                sources_processed=sources_processed,
                fallback_used=False,
                requires_user_decision=False,
                warnings=provenance_warnings,
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        # Extractive multi-source fallback when Ollama is offline
        fallback_reason = (
            f"Local Ollama model '{req.local_model}' at {req.ollama_endpoint} is unavailable. "
            "Generated local extractive multi-source analysis without contacting cloud AI."
        )
        answer, raw_claims, matrix = self._build_extractive_research(
            req.action, req.prompt, extracted_sources
        )
        validated = self.citation_engine.validate_claims(raw_claims, extracted_sources)
        return ResearchAnalyzeResponse(
            answer=answer,
            claims=validated,
            comparison_matrix=matrix,
            citations=self._build_citations(extracted_sources, validated),
            provider_used="Local Extractive Research (Ollama Offline)",
            inference_location="extractive-local",
            sources_processed=sources_processed,
            fallback_used=True,
            fallback_reason=fallback_reason,
            requires_user_decision=True,
            warnings=[fallback_reason, *provenance_warnings],
            latency_ms=int((time.perf_counter() - started) * 1000),
        )

    def _to_extracted_sources(
        self, sources: list[ResearchSourceInput]
    ) -> list[ExtractedSource]:
        out: list[ExtractedSource] = []
        for idx, src in enumerate(sources, start=1):
            sentences = split_sentences(src.text, limit=12)
            if not sentences and src.text.strip():
                sentences = [src.text.strip()[:450]]
            out.append(
                ExtractedSource(
                    index=idx,
                    title=src.title or src.url,
                    url=src.url,
                    domain=src.url,
                    excerpt=src.text[:900],
                    key_sentences=sentences,
                    fetch_status="extracted",
                    is_demo=False,
                )
            )
        return out

    def _build_extractive_research(
        self,
        action: str,
        prompt: str,
        sources: list[ExtractedSource],
    ) -> tuple[str, list[AnswerClaim], list[ResearchComparisonRow]]:
        query_tokens = {
            t
            for t in re.findall(r"[a-z0-9]+", prompt.lower())
            if len(t) > 2 and t not in STOPWORDS
        }

        claims: list[AnswerClaim] = []
        for src in sources:
            best_sentence = src.key_sentences[0] if src.key_sentences else src.excerpt[:260]
            if action == "qa" and query_tokens and src.key_sentences:
                best_sentence = max(
                    src.key_sentences,
                    key=lambda s: len(query_tokens & set(re.findall(r"[a-z0-9]+", s.lower()))),
                )
            if best_sentence:
                claims.append(
                    AnswerClaim(
                        text=best_sentence,
                        claim_type="source-grounded",
                        citation_indices=[src.index],
                        verified=False,
                        supporting_quote=best_sentence,
                    )
                )

        matrix = self._build_comparison_matrix(sources) if action == "compare" else []

        if action == "compare" and len(sources) >= 2:
            answer = (
                f"Compared {len(sources)} active research sources. See the source-grounded claims "
                "and comparison matrix below for shared themes and per-source specifics."
            )
        else:
            answer = " ".join(c.text for c in claims[:4]) or "No extractable text found."

        return answer, claims, matrix

    def _build_comparison_matrix(
        self, sources: list[ExtractedSource]
    ) -> list[ResearchComparisonRow]:
        if not sources:
            return []

        token_sets: dict[int, set[str]] = {}
        for src in sources:
            tokens = {
                t
                for t in re.findall(r"[a-z0-9]+", f"{src.title} {src.excerpt}".lower())
                if len(t) > 3 and t not in STOPWORDS
            }
            token_sets[src.index] = tokens

        rows: list[ResearchComparisonRow] = []

        if len(sources) >= 2:
            shared = set.intersection(*(token_sets[s.index] for s in sources))
            shared_preview = ", ".join(sorted(shared)[:8])
            rows.append(
                ResearchComparisonRow(
                    topic="Shared Vocabulary & Themes",
                    agreement=(
                        f"Common terms across all {len(sources)} sources: {shared_preview}"
                        if shared_preview
                        else "Limited direct keyword overlap across all selected sources."
                    ),
                    differences="Each source emphasizes distinct evidence and details below.",
                    citation_indices=[s.index for s in sources],
                )
            )

            spec_pairs: list[str] = []
            for src in sources:
                specs = []
                for match in _SPEC_TOKEN_PATTERN.findall(f"{src.title} {src.excerpt}"):
                    norm = match.strip()
                    if norm and norm not in specs:
                        specs.append(norm)
                if specs:
                    spec_pairs.append(f"[{src.index}] {src.title}: {', '.join(specs[:5])}")
            if spec_pairs:
                rows.append(
                    ResearchComparisonRow(
                        topic="Pricing, Specs & Numeric Differences",
                        agreement="Extracted quantitative figures directly from each selected source.",
                        differences=" | ".join(spec_pairs),
                        citation_indices=[s.index for s in sources],
                    )
                )

        for src in sources:
            other_tokens = set().union(
                *(token_sets[s.index] for s in sources if s.index != src.index)
            ) if len(sources) > 1 else set()
            unique = sorted(token_sets[src.index] - other_tokens)[:6]
            lead = src.key_sentences[0] if src.key_sentences else src.excerpt[:200]
            rows.append(
                ResearchComparisonRow(
                    topic=f"[{src.index}] {src.title}",
                    agreement=lead,
                    differences=(
                        f"Distinct focus terms: {', '.join(unique)}"
                        if unique
                        else "Overlaps closely with other selected sources."
                    ),
                    citation_indices=[src.index],
                )
            )

        return rows

    def _build_citations(
        self,
        sources: list[ExtractedSource],
        claims: list[AnswerClaim],
    ) -> list[ResearchCitation]:
        counts: dict[int, int] = {s.index: 0 for s in sources}
        for claim in claims:
            if claim.verified:
                for idx in claim.citation_indices:
                    if idx in counts:
                        counts[idx] += 1

        return [
            ResearchCitation(
                index=src.index,
                title=src.title,
                url=src.url,
                excerpt=src.excerpt[:280],
                supporting_claims_count=counts.get(src.index, 0),
            )
            for src in sources
        ]
