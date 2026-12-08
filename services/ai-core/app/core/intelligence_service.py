from __future__ import annotations

import re
import time

from app.core.ai_orchestrator import AIOrchestrator
from app.core.research_service import ResearchService
from app.schemas.intelligence import (
    IntelligenceCommandRequest,
    IntelligenceCommandResponse,
    IntelligenceIntent,
)
from app.schemas.research import (
    ResearchAnalyzeRequest,
    ResearchCitation,
)
from app.schemas.search import AISearchRequest, AnswerClaim

_WORD_NUMBERS = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
}


def classify_intelligence_command(command: str) -> tuple[IntelligenceIntent, str, int]:
    """
    Deterministically classify multi-tab OCTA Intelligence commands so tab routing
    never depends on cloud or offline LLMs.
    """
    cleaned = command.strip()
    lower = cleaned.lower()

    if ("save" in lower or "export" in lower) and (
        "research" in lower or "summary" in lower or "notes" in lower
    ):
        return ("save_research", cleaned, 3)

    if any(
        k in lower
        for k in (
            "difference",
            "differences",
            "diff ",
            "product page",
            "products",
            "price",
            "specs",
        )
    ) and ("between" in lower or "these" in lower or "product" in lower or "tabs" in lower or "sites" in lower):
        return ("diff_products", cleaned, 2)

    if "compare" in lower and any(
        k in lower for k in ("website", "websites", "tab", "tabs", "page", "pages", "source", "sources", "these")
    ):
        return ("compare_tabs", cleaned, 2)

    if "summarize" in lower and any(
        k in lower for k in ("selected tab", "selected tabs", "my tabs", "all tabs", "selected pages", "selected websites")
    ):
        return ("summarize_tabs", cleaned, 3)

    topic_match = re.search(
        r"(?i)^research\s+(?:this\s+topic\s*[:\-]?\s*)?(.+?)(?:\s+using\s+(three|two|four|five|\d+)\s+(?:websites?|sites?|sources?))?$",
        cleaned,
    )
    if topic_match and ("research" in lower or "using three" in lower or "websites" in lower):
        raw_topic = (topic_match.group(1) or "").strip()
        raw_count = (topic_match.group(2) or "3").lower()
        count = _WORD_NUMBERS.get(raw_count, int(raw_count) if raw_count.isdigit() else 3)
        count = max(1, min(5, count))
        topic = raw_topic or "selected topic"
        return ("research_topic", topic, count)

    return ("chat", cleaned, 3)


class IntelligenceService:
    """
    Unified multi-tab Intelligence engine coordinating ResearchService and AIOrchestrator
    with strict per-tab user authorization and source URL attribution.
    """

    def __init__(
        self,
        research_service: ResearchService | None = None,
        search_orchestrator: AIOrchestrator | None = None,
    ) -> None:
        self.research_service = research_service or ResearchService()
        self.search_orchestrator = search_orchestrator or AIOrchestrator()

    async def execute(
        self, req: IntelligenceCommandRequest
    ) -> IntelligenceCommandResponse:
        started = time.perf_counter()
        intent, topic_or_prompt, requested_count = classify_intelligence_command(
            req.command
        )
        included = [s for s in req.selected_sources if not s.excluded]

        if intent == "research_topic":
            search_res = await self.search_orchestrator.run_search(
                AISearchRequest(
                    query=topic_or_prompt,
                    ai_mode=req.ai_mode,
                    search_provider=req.search_provider,
                    max_sources=requested_count,
                    ollama_endpoint=req.ollama_endpoint,
                    local_model=req.local_model,
                    cloud_endpoint=req.cloud_endpoint,
                    cloud_model=req.cloud_model,
                    cloud_api_key=req.cloud_api_key,
                    cloud_authorized=req.cloud_authorized,
                )
            )
            citations = [
                ResearchCitation(
                    index=src.index,
                    title=src.title,
                    url=src.url,
                    excerpt=src.excerpt[:280],
                    supporting_claims_count=sum(
                        1
                        for c in search_res.claims
                        if c.verified and src.index in c.citation_indices
                    ),
                )
                for src in search_res.extracted_sources[:requested_count]
            ]
            sources_processed = [c.url for c in citations]
            return IntelligenceCommandResponse(
                intent=intent,
                answer=search_res.summary_markdown,
                claims=search_res.claims,
                comparison_matrix=[],
                citations=citations,
                sources_processed=sources_processed,
                provider_used=search_res.disclosure.ai_provider_used,
                inference_location=search_res.disclosure.inference_location,
                requires_tab_selection=False,
                save_recommended=False,
                topic_extracted=topic_or_prompt,
                warnings=search_res.disclosure.warnings,
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        if intent in ("compare_tabs", "diff_products") and len(included) < 2:
            msg = (
                "Select at least two non-excluded browser tabs to compare or diff. "
                "OCTA never silently reads unselected tabs."
            )
            return IntelligenceCommandResponse(
                intent=intent,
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
                sources_processed=[],
                provider_used="Tab Permission Gate",
                inference_location="none",
                requires_tab_selection=True,
                save_recommended=False,
                warnings=[msg],
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        if intent in ("summarize_tabs", "save_research", "chat") and len(included) == 0:
            msg = (
                "No browser tabs or research sources are currently selected. "
                "Explicitly select tabs before OCTA reads or summarizes their contents."
            )
            return IntelligenceCommandResponse(
                intent=intent,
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
                sources_processed=[],
                provider_used="Tab Permission Gate",
                inference_location="none",
                requires_tab_selection=True,
                save_recommended=intent == "save_research",
                warnings=[msg],
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        action = "compare" if intent in ("compare_tabs", "diff_products") else (
            "summarize" if intent in ("summarize_tabs", "save_research") else "qa"
        )
        research_res = await self.research_service.analyze(
            ResearchAnalyzeRequest(
                session_title="OCTA Intelligence Active Selection",
                action=action,
                prompt=req.command,
                ai_mode=req.ai_mode,
                provider_preference=req.provider_preference,
                ollama_endpoint=req.ollama_endpoint,
                local_model=req.local_model,
                cloud_endpoint=req.cloud_endpoint,
                cloud_model=req.cloud_model,
                cloud_api_key=req.cloud_api_key,
                cloud_authorized=req.cloud_authorized,
                sources=included,
            )
        )

        return IntelligenceCommandResponse(
            intent=intent,
            answer=research_res.answer,
            claims=research_res.claims,
            comparison_matrix=research_res.comparison_matrix,
            citations=research_res.citations,
            sources_processed=research_res.sources_processed,
            provider_used=research_res.provider_used,
            inference_location=research_res.inference_location,
            requires_tab_selection=False,
            save_recommended=intent == "save_research",
            warnings=research_res.warnings,
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
