from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app
from app.providers.ollama_probe import probe_ollama


def test_default_bind_host_is_loopback_only() -> None:
    cfg = get_settings()
    assert cfg.bind_host == "127.0.0.1"


def test_interactive_api_docs_disabled() -> None:
    app = create_app()
    client = TestClient(app)
    assert client.get("/docs").status_code == 404
    assert client.get("/redoc").status_code == 404


@pytest.mark.asyncio
async def test_ollama_probe_refuses_non_loopback_hosts() -> None:
    reachable, models = await probe_ollama("http://192.168.1.99:11434")
    assert reachable is False
    assert models == []

    reachable_ext, models_ext = await probe_ollama("https://ollama.example.com")
    assert reachable_ext is False
    assert models_ext == []


def test_all_protected_v1_endpoints_reject_missing_token(monkeypatch) -> None:
    monkeypatch.setenv("OCTA_CORE_TOKEN", "strict-launch-token")
    app = create_app()
    client = TestClient(app)

    assert client.get("/api/v1/health").status_code == 401
    assert client.get("/api/v1/ollama/models").status_code == 401
    assert client.post("/api/v1/search", json={"query": "test"}).status_code == 401
    assert client.post("/api/v1/assistant", json={"prompt": "test"}).status_code == 401
    assert client.post("/api/v1/research/analyze", json={"prompt": "test"}).status_code == 401
    assert client.post("/api/v1/autopilot/plan", json={"instruction": "test"}).status_code == 401
    assert client.post("/api/v1/intelligence/route", json={"command": "test"}).status_code == 401
    assert client.get("/api/v1/voice/status").status_code == 401
    assert client.post("/api/v1/voice/transcribe", json={"audio_base64": "AAAA"}).status_code == 401
    assert client.post("/api/v1/voice/synthesize", json={"text": "hi"}).status_code == 401
