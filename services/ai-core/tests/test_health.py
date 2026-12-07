from __future__ import annotations

import os
from fastapi.testclient import TestClient

from app.main import create_app


def test_public_health_returns_ok() -> None:
    app = create_app()
    client = TestClient(app)

    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "octa-ai-core"
    assert payload["version"] == "0.0.1"


def test_authenticated_health_requires_valid_token(monkeypatch) -> None:
    monkeypatch.setenv("OCTA_CORE_TOKEN", "test-launch-secret-123")
    app = create_app()
    client = TestClient(app)

    missing = client.get("/api/v1/health")
    assert missing.status_code == 401

    wrong = client.get("/api/v1/health", headers={"X-OCTA-Token": "wrong-token"})
    assert wrong.status_code == 401

    valid = client.get(
        "/api/v1/health",
        headers={"X-OCTA-Token": "test-launch-secret-123"},
    )
    assert valid.status_code == 200
    payload = valid.json()
    assert payload["authenticated"] is True
    assert payload["bind_host"] == "127.0.0.1"
    assert payload["ollama_reachable"] is False


def test_authenticated_health_fails_closed_when_token_unconfigured(monkeypatch) -> None:
    monkeypatch.delenv("OCTA_CORE_TOKEN", raising=False)
    app = create_app()
    client = TestClient(app)

    response = client.get("/api/v1/health", headers={"X-OCTA-Token": "anything"})
    assert response.status_code == 503


def test_cors_does_not_allow_arbitrary_origins() -> None:
    app = create_app()
    client = TestClient(app)

    response = client.options(
        "/health",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.headers.get("access-control-allow-origin") != "https://evil.example.com"
    assert response.headers.get("access-control-allow-origin") != "*"

