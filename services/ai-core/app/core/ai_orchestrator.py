from __future__ import annotations

import time

from app.core.citation_engine import CitationEngine
from app.core.provider_manager import ProviderManager
from app.core.query_processor import QueryProcessor
from app.core.retrieval_engine import RetrievalEngine
from app.extraction.webpage_extractor import WebpageExtractor
from app.schemas.search import (
    AISearchRequest,
    AISearchResponse,
    AnswerClaim,
    ExtractedSource,
    SearchDisclosure,
)


class AIOrchestrator:
    """Coordinates OCTA's 8-step evidence-grounded AI search pipeline."""

    def __init__(
        self,
        query_processor: QueryProcessor | None = None,
        retrieval_engine: RetrievalEngine | None = None,
        extractor: WebpageExtractor | None = None,
        citation_engine: CitationEngine | None = None,
        provider_manager: ProviderManager | None = None,
    ) -> None:
        self.query_processor = query_processor or QueryProcessor()
        self.retrieval_engine = retrieval_engine or RetrievalEngine()
        self.extractor = extractor or WebpageExtractor()
        self.citation_engine = citation_engine or CitationEngine()
        self.provider_manager = provider_manager or ProviderManager()

    async def run_search(self, req: AISearchRequest) -> AISearchResponse:
        started = time.perf_counter()
        processed = self.query_processor.analyze(req.query)

        # Offline Mode: never contact external search or cloud providers.
        if req.ai_mode == "offline":
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            offline_msg = (
                "OCTA is currently in Offline Mode. Fresh internet search results and remote "
                "webpage extraction are disabled."
            )
            return AISearchResponse(
                query=req.query,
                normalized_query=processed.normalized_query,
                intent=processed.intent,
                results=[],
                extracted_sources=[],
                claims=[
                    AnswerClaim(
                        text=offline_msg,
                        claim_type="uncertainty",
                        citation_indices=[],
                        verified=True,
                    )
                ],
                summary_markdown=offline_msg,
                uncertainty_note=offline_msg,
                disclosure=SearchDisclosure(
                    ai_mode="offline",
                    ai_provider_used="None (Offline Mode)",
                    inference_location="none",
                    search_provider_used="Disabled (Offline Mode)",
                    search_contacted_external=False,
                    demo_mode=False,
                    warnings=[offline_msg],
                ),
                latency_ms=elapsed_ms,
            )

        # Cloud Mode requires explicit authorization before transmitting retrieved context.
        if req.ai_mode == "cloud" and not req.cloud_authorized:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            auth_msg = (
                "Cloud Mode requires explicit user authorization before sending queries or "
                "webpage content to a cloud AI provider. Switch to Local Mode or authorize Cloud Mode."
            )
            return AISearchResponse(
                query=req.query,
                normalized_query=processed.normalized_query,
                intent=processed.intent,
                results=[],
                extracted_sources=[],
                claims=[
                    AnswerClaim(
                        text=auth_msg,
                        claim_type="uncertainty",
                        citation_indices=[],
                        verified=True,
                    )
                ],
                summary_markdown=auth_msg,
                uncertainty_note=auth_msg,
                disclosure=SearchDisclosure(
                    ai_mode="cloud",
                    ai_provider_used="Blocked (Cloud Authorization Required)",
                    inference_location="none",
                    search_provider_used="Not contacted",
                    search_contacted_external=False,
                    demo_mode=False,
                    warnings=[auth_msg],
                ),
                latency_ms=elapsed_ms,
            )

        # Steps 2-4: Retrieve & rank sources
        search_exec = await self.provider_manager.execute_search(
            query=processed.normalized_query,
            provider_id=req.search_provider,
            max_results=req.max_sources,
            use_demo_fallback=req.use_demo_fallback,
        )
        ranked_results = self.retrieval_engine.rank(
            search_exec.results, processed, max_results=req.max_sources
        )

        # Step 5: Extract readable content from top sources
        extracted_sources = await self.extractor.extract_many(
            ranked_results, max_fetch=min(req.max_sources, 4)
        )

        warnings = list(search_exec.warnings)
        ai_provider_used = "Local Extractive Grounding (Ollama unavailable)"
        inference_location: str = "extractive-local"
        raw_claims: list[AnswerClaim] = []
        uncertainty_note: str | None = None

        # Step 6: Try Local Ollama synthesis if in local or hybrid mode
        if req.ai_mode in {"local", "hybrid"} and extracted_sources:
            ollama = self.provider_manager.get_ollama_provider(
                endpoint=req.ollama_endpoint, model=req.model
            )
            synthesized = await ollama.synthesize_grounded_answer(
                processed.normalized_query, extracted_sources
            )
            if synthesized is not None:
                raw_claims, uncertainty_note = synthesized
                ai_provider_used = f"Ollama ({req.model})"
                inference_location = "local"
            else:
                warnings.append(
                    "Local Ollama model is unavailable; generated extractive source-grounded summary without an LLM (never silently switching to cloud AI)."
                )

        if not raw_claims:
            raw_claims, fallback_uncertainty = self._build_extractive_claims(
                processed.normalized_query, extracted_sources
            )
            uncertainty_note = uncertainty_note or fallback_uncertainty

        # Step 7: Validate citations against actual extracted sources
        validated_claims = self.citation_engine.validate_claims(raw_claims, extracted_sources)

        summary_lines = [
            f"- {c.text}"
            + (
                " " + "".join(f"[{idx}]" for idx in c.citation_indices)
                if c.citation_indices
                else ""
            )
            for c in validated_claims
        ]

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return AISearchResponse(
            query=req.query,
            normalized_query=processed.normalized_query,
            intent=processed.intent,
            results=ranked_results,
            extracted_sources=extracted_sources,
            claims=validated_claims,
            summary_markdown="\n".join(summary_lines),
            uncertainty_note=uncertainty_note,
            disclosure=SearchDisclosure(
                ai_mode=req.ai_mode,
                ai_provider_used=ai_provider_used,
                inference_location=inference_location,  # type: ignore[arg-type]
                search_provider_used=search_exec.provider_used,
                search_contacted_external=search_exec.contacted_external,
                demo_mode=search_exec.demo_mode,
                warnings=warnings,
            ),
            latency_ms=elapsed_ms,
        )

    def _build_extractive_claims(
        self,
        query: str,
        sources: list[ExtractedSource],
    ) -> tuple[list[AnswerClaim], str | None]:
        if not sources:
            msg = f'No external or demo sources were retrieved for "{query}".'
            return [
                AnswerClaim(
                    text=msg,
                    claim_type="uncertainty",
                    citation_indices=[],
                    verified=True,
                )
            ], msg

        claims: list[AnswerClaim] = []
        for src in sources[:3]:
            sentence = (
                src.key_sentences[0]
                if src.key_sentences
                else (src.excerpt[:260] if src.excerpt else src.title)
            )
            if sentence:
                claims.append(
                    AnswerClaim(
                        text=sentence,
                        claim_type="source-grounded",
                        citation_indices=[src.index],
                        verified=False,
                        supporting_quote=sentence,
                    )
                )

        claims.append(
            AnswerClaim(
                text=(
                    f"Retrieved {len(sources)} source(s) relevant to \"{query}\". "
                    "Review the cited pages directly to confirm complete context."
                ),
                claim_type="synthesis",
                citation_indices=[s.index for s in sources[:2]],
                verified=False,
            )
        )

        uncertainty = (
            "Extractive summary generated directly from retrieved passages because local Ollama "
            "inference is not running."
        )
        return claims, uncertainty
