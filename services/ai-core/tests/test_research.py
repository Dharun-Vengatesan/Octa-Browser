from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.research_service import ResearchService
from app.main import create_app
from app.schemas.research import ResearchAnalyzeRequest, ResearchSourceInput


@pytest.mark.asyncio
async def test_research_excludes_sensitive_sources_completely() -> None:
    service = ResearchService()
    res = await service.analyze(
        ResearchAnalyzeRequest(
            session_title="Architecture Notes",
            action="summarize",
            prompt="Summarize active sources",
            ai_mode="local",
            ollama_endpoint="http://127.0.0.1:65531",
            sources=[
                ResearchSourceInput(
                    source_id="src-1",
                    title="Public Docs",
                    url="https://example.org/docs",
                    text="OCTA uses Chromium WebContentsView and local SQLite persistence.",
                    excluded=False,
                ),
                ResearchSourceInput(
                    source_id="src-2",
                    title="Sensitive Bank",
                    url="https://example.org/sensitive-bank",
                    text="TOP_SECRET_CREDENTIAL_XYZ must never be summarized.",
                    excluded=True,
                ),
            ],
        )
    )
    assert res.sources_processed == ["https://example.org/docs"]
    assert "TOP_SECRET_CREDENTIAL_XYZ" not in res.answer
    assert len(res.citations) == 1
    assert res.citations[0].url == "https://example.org/docs"


@pytest.mark.asyncio
async def test_research_compare_builds_matrix_and_organized_citations() -> None:
    service = ResearchService()
    res = await service.analyze(
        ResearchAnalyzeRequest(
            session_title="Local vs Cloud",
            action="compare",
            prompt="Compare local Ollama and cloud APIs",
            ai_mode="local",
            ollama_endpoint="http://127.0.0.1:65531",
            sources=[
                ResearchSourceInput(
                    source_id="s1",
                    title="Local Inference",
                    url="https://example.org/local",
                    text="Local inference runs quantized weights on 127.0.0.1 without external API calls.",
                    excluded=False,
                ),
                ResearchSourceInput(
                    source_id="s2",
                    title="Cloud Inference",
                    url="https://example.org/cloud",
                    text="Cloud inference sends prompts over HTTPS to external servers with explicit authorization.",
                    excluded=False,
                ),
            ],
        )
    )
    assert len(res.sources_processed) == 2
    assert len(res.comparison_matrix) >= 3
    assert len(res.citations) == 2
    assert sum(c.supporting_claims_count for c in res.citations) >= 2


@pytest.mark.asyncio
async def test_research_cloud_requires_authorization() -> None:
    service = ResearchService()
    res = await service.analyze(
        ResearchAnalyzeRequest(
            session_title="Cloud Check",
            action="qa",
            prompt="What does source say?",
            ai_mode="cloud",
            cloud_api_key="sk-test",
            cloud_authorized=False,
            sources=[
                ResearchSourceInput(
                    source_id="s1",
                    title="Doc",
                    url="https://example.org/doc",
                    text="Sample content.",
                    excluded=False,
                )
            ],
        )
    )
    assert res.inference_location == "none"
    assert res.sources_processed == []
    assert res.requires_user_decision is True


def test_research_route_requires_launch_token(monkeypatch) -> None:
    monkeypatch.setenv("OCTA_CORE_TOKEN", "research-secret")
    app = create_app()
    client = TestClient(app)

    unauth = client.post(
        "/api/v1/research/analyze",
        json={"prompt": "compare", "sources": []},
    )
    assert unauth.status_code == 401

    auth = client.post(
        "/api/v1/research/analyze",
        headers={"X-OCTA-Token": "research-secret"},
        json={
            "prompt": "summarize",
            "action": "summarize",
            "ai_mode": "local",
            "ollama_endpoint": "http://127.0.0.1:65531",
            "sources": [
                {
                    "source_id": "1",
                    "title": "Source One",
                    "url": "https://example.org/one",
                    "text": "OCTA protects user research sessions locally.",
                    "excluded": False,
                }
            ],
        },
    )
    assert auth.status_code == 200
    assert auth.json()["sources_processed"] == ["https://example.org/one"]
