from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.ai_orchestrator import AIOrchestrator
from app.core.citation_engine import CitationEngine
from app.core.provider_manager import ProviderManager, SearchExecutionResult
from app.core.query_processor import QueryProcessor
from app.core.retrieval_engine import RetrievalEngine
from app.extraction.webpage_extractor import WebpageExtractor, is_safe_public_url
from app.main import create_app
from app.schemas.search import AISearchRequest, AnswerClaim, ExtractedSource


def test_query_processor_classifies_intents() -> None:
    qp = QueryProcessor()
    q1 = qp.analyze("How does Electron WebContentsView isolate pages?")
    assert q1.intent == "question"
    assert "electron" in q1.keywords
    assert "webcontentsview" in q1.keywords

    q2 = qp.analyze("Ollama vs cloud inference")
    assert q2.intent == "comparison"


def test_retrieval_engine_ranks_and_deduplicates() -> None:
    qp = QueryProcessor()
    engine = RetrievalEngine()
    processed = qp.analyze("sqlite local storage")
    ranked = engine.rank(
        [
            {
                "title": "Unrelated Page",
                "url": "http://example.com/other",
                "snippet": "Cooking recipes.",
            },
            {
                "title": "SQLite Local Storage Guide",
                "url": "https://example.org/sqlite",
                "snippet": "SQLite provides reliable local storage.",
            },
            {
                "title": "Duplicate",
                "url": "https://example.org/sqlite",
                "snippet": "Duplicate entry",
            },
        ],
        processed,
    )
    assert len(ranked) == 2
    assert ranked[0].index == 1
    assert ranked[0].url == "https://example.org/sqlite"


def test_citation_engine_rejects_fabricated_or_ungrounded_citations() -> None:
    engine = CitationEngine()
    sources = [
        ExtractedSource(
            index=1,
            title="OCTA Privacy Architecture",
            url="https://example.org/privacy",
            domain="example.org",
            excerpt="OCTA stores bookmarks and settings locally in SQLite.",
            key_sentences=["OCTA stores bookmarks and settings locally in SQLite."],
            fetch_status="extracted",
        )
    ]

    claims = [
        AnswerClaim(
            text="OCTA stores bookmarks locally in SQLite.",
            claim_type="source-grounded",
            citation_indices=[1, 99],
        ),
        AnswerClaim(
            text="Quantum computers run on Mars servers.",
            claim_type="source-grounded",
            citation_indices=[1],
        ),
    ]

    validated = engine.validate_claims(claims, sources)
    assert validated[0].verified is True
    assert validated[0].citation_indices == [1]
    assert validated[0].supporting_quote is not None

    # Unsupported claim must not keep bogus [1] citation
    assert validated[1].claim_type == "uncertainty"
    assert validated[1].citation_indices == []
    assert validated[1].verified is False


def test_ssrf_guard_blocks_loopback_and_metadata_urls() -> None:
    assert is_safe_public_url("https://developer.mozilla.org/en-US/") is True
    assert is_safe_public_url("http://127.0.0.1:47831/health") is False
    assert is_safe_public_url("http://169.254.169.254/latest/meta-data/") is False
    assert is_safe_public_url("file:///C:/Windows/win.ini") is False


@pytest.mark.asyncio
async def test_orchestrator_offline_and_unauthorized_cloud_modes() -> None:
    orchestrator = AIOrchestrator()

    offline_res = await orchestrator.run_search(
        AISearchRequest(query="local privacy", ai_mode="offline")
    )
    assert offline_res.disclosure.search_contacted_external is False
    assert offline_res.disclosure.inference_location == "none"
    assert offline_res.results == []

    cloud_blocked = await orchestrator.run_search(
        AISearchRequest(query="local privacy", ai_mode="cloud", cloud_authorized=False)
    )
    assert cloud_blocked.disclosure.search_contacted_external is False
    assert "authorization" in cloud_blocked.summary_markdown.lower()


@pytest.mark.asyncio
async def test_orchestrator_demo_fallback_labels_sources_honestly() -> None:
    class OfflineProviderManager(ProviderManager):
        async def execute_search(
            self,
            query: str,
            provider_id: str,
            max_results: int = 5,
            use_demo_fallback: bool = True,
        ) -> SearchExecutionResult:
            items = await self._demo.search(query, limit=max_results)
            return SearchExecutionResult(
                provider_used=self._demo.display_name,
                results=items,
                contacted_external=False,
                demo_mode=True,
                warnings=["Live search disabled in test; using demo adapter."],
            )

    orchestrator = AIOrchestrator(
        provider_manager=OfflineProviderManager(),
        extractor=WebpageExtractor(timeout_seconds=1.0),
    )

    res = await orchestrator.run_search(
        AISearchRequest(
            query="Ollama local inference privacy",
            ai_mode="local",
            ollama_endpoint="http://127.0.0.1:65530",  # unreachable port
        )
    )
    assert res.disclosure.demo_mode is True
    assert res.disclosure.search_contacted_external is False
    assert len(res.results) >= 1
    assert any(c.claim_type == "source-grounded" and c.verified for c in res.claims)


def test_search_endpoint_requires_launch_token(monkeypatch) -> None:
    monkeypatch.setenv("OCTA_CORE_TOKEN", "search-test-token")
    app = create_app()
    client = TestClient(app)

    unauth = client.post("/api/v1/search", json={"query": "sqlite", "ai_mode": "offline"})
    assert unauth.status_code == 401

    auth = client.post(
        "/api/v1/search",
        headers={"X-OCTA-Token": "search-test-token"},
        json={"query": "sqlite", "ai_mode": "offline"},
    )
    assert auth.status_code == 200
    assert auth.json()["disclosure"]["ai_mode"] == "offline"
