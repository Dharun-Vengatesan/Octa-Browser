from __future__ import annotations

import os
import re
import time

from app.core.citation_engine import CitationEngine
from app.core.query_processor import STOPWORDS
from app.core.research_service import sanitize_untrusted_source_text
from app.extraction.webpage_extractor import split_sentences
from app.providers.ai_providers import OllamaAIProvider, OpenAICompatibleCloudProvider
from app.schemas.assistant import AssistantRequest, AssistantResponse, SelectedPageContext
from app.schemas.search import AnswerClaim, ExtractedSource


class AssistantService:
    """
    Executes user-authorized webpage summarization and contextual Q&A
    across local Ollama, extractive local fallback, and explicit Cloud AI.
    Never silently switches from local to cloud.
    """

    def __init__(self, citation_engine: CitationEngine | None = None) -> None:
        self.citation_engine = citation_engine or CitationEngine()

    async def analyze(self, req: AssistantRequest) -> AssistantResponse:
        started = time.perf_counter()
        sanitized_pages = [
            p.model_copy(update={"text": sanitize_untrusted_source_text(p.text)[0]})
            for p in req.selected_pages
        ]
        req = req.model_copy(update={"selected_pages": sanitized_pages})
        pages_processed = [p.url for p in req.selected_pages]
        extracted_sources = self._pages_to_extracted_sources(req.selected_pages)

        use_cloud = req.ai_mode == "cloud" or (
            req.ai_mode == "hybrid" and req.provider_preference == "cloud"
        )

        # Enforce explicit authorization before any cloud transmission.
        if use_cloud:
            if not req.cloud_authorized:
                msg = (
                    "Cloud AI processing requires explicit authorization before sending your "
                    "prompt or selected webpage content externally."
                )
                return AssistantResponse(
                    answer=msg,
                    claims=[
                        AnswerClaim(
                            text=msg,
                            claim_type="uncertainty",
                            citation_indices=[],
                            verified=True,
                        )
                    ],
                    provider_used="Blocked (Cloud Authorization Required)",
                    inference_location="none",
                    model_used=req.cloud_model,
                    pages_processed=[],
                    fallback_used=False,
                    fallback_reason=msg,
                    requires_user_decision=True,
                    warnings=[msg],
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )

            api_key = (req.cloud_api_key or os.getenv("OCTA_CLOUD_API_KEY", "")).strip()
            if not api_key:
                msg = (
                    "No Cloud AI API key is configured. Add a key in OCTA Settings or switch "
                    "to Local Mode (Ollama)."
                )
                return AssistantResponse(
                    answer=msg,
                    claims=[
                        AnswerClaim(
                            text=msg,
                            claim_type="uncertainty",
                            citation_indices=[],
                            verified=True,
                        )
                    ],
                    provider_used="Cloud Provider (Unconfigured)",
                    inference_location="none",
                    model_used=req.cloud_model,
                    pages_processed=[],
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
            try:
                answer, raw_claims = await cloud_provider.analyze_selected_pages(
                    req.prompt, req.task, req.selected_pages
                )
                validated = (
                    self.citation_engine.validate_claims(raw_claims, extracted_sources)
                    if extracted_sources
                    else raw_claims
                )
                return AssistantResponse(
                    answer=answer,
                    claims=validated,
                    provider_used=f"Cloud ({req.cloud_endpoint})",
                    inference_location="cloud",
                    model_used=req.cloud_model,
                    pages_processed=pages_processed,
                    fallback_used=False,
                    requires_user_decision=False,
                    warnings=[],
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )
            except Exception as exc:
                msg = f"Cloud AI request failed: {exc}"
                return AssistantResponse(
                    answer=msg,
                    claims=[
                        AnswerClaim(
                            text=msg,
                            claim_type="uncertainty",
                            citation_indices=[],
                            verified=True,
                        )
                    ],
                    provider_used=f"Cloud ({req.cloud_endpoint})",
                    inference_location="none",
                    model_used=req.cloud_model,
                    pages_processed=pages_processed,
                    fallback_used=False,
                    fallback_reason=msg,
                    requires_user_decision=True,
                    warnings=[msg],
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )

        # Local / Hybrid-local / Offline path -> Try local Ollama ONLY (never silently switch to cloud!)
        ollama = OllamaAIProvider(endpoint=req.ollama_endpoint, model=req.local_model)
        ollama_result = await ollama.analyze_selected_pages(
            req.prompt, req.task, req.selected_pages
        )
        if ollama_result is not None:
            answer, raw_claims, actual_model = ollama_result
            validated = (
                self.citation_engine.validate_claims(raw_claims, extracted_sources)
                if extracted_sources
                else raw_claims
            )
            return AssistantResponse(
                answer=answer,
                claims=validated,
                provider_used=f"Ollama ({actual_model})",
                inference_location="local",
                model_used=actual_model,
                pages_processed=pages_processed,
                fallback_used=False,
                requires_user_decision=False,
                warnings=[],
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        # Local Ollama is unavailable: explain clearly and provide honest local extractive analysis
        # for selected pages without ever contacting cloud AI.
        unavailable_reason = (
            f"Local Ollama model '{req.local_model}' at {req.ollama_endpoint} is unavailable. "
            "OCTA did not switch to cloud AI. Start Ollama locally or explicitly authorize Cloud Mode in Settings."
        )

        if not req.selected_pages:
            return AssistantResponse(
                answer=unavailable_reason,
                claims=[
                    AnswerClaim(
                        text=unavailable_reason,
                        claim_type="uncertainty",
                        citation_indices=[],
                        verified=True,
                    )
                ],
                provider_used="Local Ollama Unavailable",
                inference_location="none",
                model_used=req.local_model,
                pages_processed=[],
                fallback_used=False,
                fallback_reason=unavailable_reason,
                requires_user_decision=True,
                warnings=[unavailable_reason],
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        extractive_answer, extractive_claims = self._build_local_extractive_analysis(
            req.prompt, req.task, extracted_sources
        )
        validated_claims = self.citation_engine.validate_claims(
            extractive_claims, extracted_sources
        )
        return AssistantResponse(
            answer=extractive_answer,
            claims=validated_claims,
            provider_used="Local Extractive Analysis (Ollama Offline)",
            inference_location="extractive-local",
            model_used="extractive-fallback",
            pages_processed=pages_processed,
            fallback_used=True,
            fallback_reason=unavailable_reason,
            requires_user_decision=True,
            warnings=[unavailable_reason],
            latency_ms=int((time.perf_counter() - started) * 1000),
        )

    def _pages_to_extracted_sources(
        self, pages: list[SelectedPageContext]
    ) -> list[ExtractedSource]:
        sources: list[ExtractedSource] = []
        for idx, page in enumerate(pages, start=1):
            sentences = split_sentences(page.text, limit=12)
            if not sentences and page.text.strip():
                sentences = [page.text.strip()[:400]]
            sources.append(
                ExtractedSource(
                    index=idx,
                    title=page.title or page.url,
                    url=page.url,
                    domain=page.url,
                    excerpt=page.text[:900],
                    key_sentences=sentences,
                    fetch_status="extracted",
                    is_demo=False,
                )
            )
        return sources

    def _build_local_extractive_analysis(
        self,
        prompt: str,
        task: str,
        sources: list[ExtractedSource],
    ) -> tuple[str, list[AnswerClaim]]:
        query_tokens = {
            t
            for t in re.findall(r"[a-z0-9]+", prompt.lower())
            if len(t) > 2 and t not in STOPWORDS
        }

        scored_sentences: list[tuple[int, int, str]] = []
        for src in sources:
            for sent in src.key_sentences:
                sent_tokens = set(re.findall(r"[a-z0-9]+", sent.lower()))
                overlap = len(query_tokens & sent_tokens)
                scored_sentences.append((overlap, src.index, sent))

        if task == "qa" and query_tokens:
            scored_sentences.sort(key=lambda item: item[0], reverse=True)

        selected = scored_sentences[:4]
        if not selected:
            fallback_msg = (
                "Selected webpage(s) contained insufficient extractable text for extractive analysis."
            )
            return fallback_msg, [
                AnswerClaim(
                    text=fallback_msg,
                    claim_type="uncertainty",
                    citation_indices=[],
                    verified=True,
                )
            ]

        claims = [
            AnswerClaim(
                text=sentence,
                claim_type="source-grounded",
                citation_indices=[src_idx],
                verified=False,
                supporting_quote=sentence,
            )
            for _, src_idx, sentence in selected
        ]
        summary_text = " ".join(sentence for _, _, sentence in selected)
        return summary_text, claims
