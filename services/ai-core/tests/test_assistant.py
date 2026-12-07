from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.assistant_service import AssistantService
from app.main import create_app
from app.providers.ai_providers import OllamaAIProvider, OpenAICompatibleCloudProvider
from app.schemas.assistant import AssistantRequest, SelectedPageContext
from app.schemas.search import AnswerClaim


@pytest.mark.asyncio
async def test_local_mode_never_silently_switches_to_cloud_when_ollama_down() -> None:
    service = AssistantService()
    res = await service.analyze(
        AssistantRequest(
            prompt="Summarize the solar page",
            task="summarize",
            ai_mode="local",
            ollama_endpoint="http://127.0.0.1:65531",
            cloud_api_key="should-never-be-used",
            cloud_authorized=True,
            selected_pages=[
                SelectedPageContext(
                    tab_id="tab-1",
                    title="Helios-9 Report",
                    url="https://example.org/helios",
                    text="Helios-9 efficiency reached 41.2 percent in laboratory tests. Local storage remained offline.",
                )
            ],
        )
    )
    assert res.inference_location == "extractive-local"
    assert res.fallback_used is True
    assert res.requires_user_decision is True
    assert res.pages_processed == ["https://example.org/helios"]
    assert "41.2" in res.answer


@pytest.mark.asyncio
async def test_hybrid_local_preference_does_not_fallback_to_cloud() -> None:
    service = AssistantService()
    res = await service.analyze(
        AssistantRequest(
            prompt="Explain key points",
            task="key_points",
            ai_mode="hybrid",
            provider_preference="local",
            ollama_endpoint="http://127.0.0.1:65531",
            cloud_api_key="cloud-secret",
            cloud_authorized=True,
            selected_pages=[],
        )
    )
    assert res.inference_location == "none"
    assert res.requires_user_decision is True
    assert "did not switch to cloud" in res.answer.lower()


@pytest.mark.asyncio
async def test_cloud_mode_blocks_without_authorization_and_works_when_authorized(monkeypatch) -> None:
    service = AssistantService()

    blocked = await service.analyze(
        AssistantRequest(
            prompt="Summarize",
            task="summarize",
            ai_mode="cloud",
            cloud_api_key="fake-key",
            cloud_authorized=False,
            selected_pages=[
                SelectedPageContext(
                    tab_id="tab-1",
                    title="Doc",
                    url="https://example.org/doc",
                    text="Sensitive page text.",
                )
            ],
        )
    )
    assert blocked.inference_location == "none"
    assert blocked.pages_processed == []
    assert blocked.requires_user_decision is True

    async def fake_cloud_analyze(self, prompt, task, pages):
        return (
            "Cloud summary of Doc.",
            [
                AnswerClaim(
                    text="Doc describes sensitive page text.",
                    claim_type="source-grounded",
                    citation_indices=[1],
                )
            ],
        )

    monkeypatch.setattr(
        OpenAICompatibleCloudProvider, "analyze_selected_pages", fake_cloud_analyze
    )

    allowed = await service.analyze(
        AssistantRequest(
            prompt="Summarize",
            task="summarize",
            ai_mode="cloud",
            cloud_api_key="fake-key",
            cloud_authorized=True,
            selected_pages=[
                SelectedPageContext(
                    tab_id="tab-1",
                    title="Doc",
                    url="https://example.org/doc",
                    text="Doc describes sensitive page text in detail.",
                )
            ],
        )
    )
    assert allowed.inference_location == "cloud"
    assert allowed.pages_processed == ["https://example.org/doc"]
    assert allowed.claims[0].verified is True


@pytest.mark.asyncio
async def test_local_mode_uses_ollama_when_available(monkeypatch) -> None:
    async def fake_ollama_analyze(self, prompt, task, pages):
        return (
            "Ollama summary of selected page.",
            [
                AnswerClaim(
                    text="OCTA isolates tabs via WebContentsView.",
                    claim_type="source-grounded",
                    citation_indices=[1],
                )
            ],
            "llama3.2:3b",
        )

    monkeypatch.setattr(OllamaAIProvider, "analyze_selected_pages", fake_ollama_analyze)
    service = AssistantService()
    res = await service.analyze(
        AssistantRequest(
            prompt="How are tabs isolated?",
            task="qa",
            ai_mode="local",
            selected_pages=[
                SelectedPageContext(
                    tab_id="tab-1",
                    title="OCTA Arch",
                    url="https://example.org/arch",
                    text="OCTA isolates tabs via WebContentsView on Chromium.",
                )
            ],
        )
    )
    assert res.inference_location == "local"
    assert res.provider_used == "Ollama (llama3.2:3b)"
    assert res.fallback_used is False
    assert res.claims[0].verified is True


def test_assistant_routes_require_launch_token(monkeypatch) -> None:
    monkeypatch.setenv("OCTA_CORE_TOKEN", "assistant-secret")
    app = create_app()
    client = TestClient(app)

    unauth = client.post("/api/v1/assistant", json={"prompt": "hi"})
    assert unauth.status_code == 401

    auth = client.post(
        "/api/v1/assistant",
        headers={"X-OCTA-Token": "assistant-secret"},
        json={"prompt": "hi", "ai_mode": "local", "ollama_endpoint": "http://127.0.0.1:65531"},
    )
    assert auth.status_code == 200
    assert auth.json()["requires_user_decision"] is True

    models_unauth = client.get("/api/v1/ollama/models")
    assert models_unauth.status_code == 401

    models_auth = client.get(
        "/api/v1/ollama/models?endpoint=http://127.0.0.1:65531",
        headers={"X-OCTA-Token": "assistant-secret"},
    )
    assert models_auth.status_code == 200
    assert models_auth.json()["reachable"] is False
