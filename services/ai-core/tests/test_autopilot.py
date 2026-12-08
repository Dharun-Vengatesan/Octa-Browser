from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.agent_orchestrator import AgentOrchestrator, validate_raw_steps
from app.main import create_app
from app.schemas.autopilot import AutopilotPlanRequest, OpenTabSummary


def test_validate_raw_steps_rejects_disallowed_tools_and_unsafe_urls() -> None:
    raw = [
        {"tool": "exec_shell", "command": "rm -rf /"},
        {"tool": "eval_js", "code": "alert(1)"},
        {"tool": "navigate", "url": "file:///C:/Windows/win.ini"},
        {"tool": "open_tab", "url": "javascript:alert(1)"},
        {"tool": "fill", "target": "user_password", "value": "secret"},
        {"tool": "click", "target": "Buy Now"},
        {"tool": "navigate", "url": "https://example.org/docs"},
        {"tool": "scroll", "direction": "down", "amount_px": 99999},
    ]

    validated, rejected = validate_raw_steps(raw)
    assert len(rejected) == 5
    assert [s.tool for s in validated] == ["click", "navigate", "scroll"]
    assert validated[0].requires_confirmation is True
    assert validated[1].url == "https://example.org/docs"
    assert validated[2].amount_px == 2000


@pytest.mark.asyncio
async def test_orchestrator_recovers_from_malformed_llm_json(monkeypatch) -> None:
    async def fake_malformed_plan(self, req):
        return [{"tool": "run_os_command", "value": "calc.exe"}]

    monkeypatch.setattr(AgentOrchestrator, "_plan_with_ollama", fake_malformed_plan)

    orch = AgentOrchestrator()
    res = await orch.create_plan(
        AutopilotPlanRequest(
            instruction="Go to https://example.com and scroll down",
            ai_mode="local",
            open_tabs=[OpenTabSummary(id="1", title="Home", url="octa://home")],
        )
    )
    assert res.planner_used == "Deterministic Local Planner"
    assert [s.tool for s in res.steps] == ["navigate", "scroll"]
    assert any("Rejected disallowed tool" in r for r in res.rejected_steps)


@pytest.mark.asyncio
async def test_orchestrator_parses_multi_step_fill_and_click() -> None:
    orch = AgentOrchestrator()
    res = await orch.create_plan(
        AutopilotPlanRequest(
            instruction="Go to http://127.0.0.1:4000/lab, fill search_box with solar, and click Read More",
            ai_mode="offline",
        )
    )
    assert [s.tool for s in res.steps] == ["navigate", "fill", "click"]
    assert res.steps[1].target == "search_box"
    assert res.steps[1].value == "solar"
    assert res.steps[2].requires_confirmation is False


def test_autopilot_route_requires_launch_token(monkeypatch) -> None:
    monkeypatch.setenv("OCTA_CORE_TOKEN", "autopilot-secret")
    app = create_app()
    client = TestClient(app)

    unauth = client.post("/api/v1/autopilot/plan", json={"instruction": "scroll down"})
    assert unauth.status_code == 401

    auth = client.post(
        "/api/v1/autopilot/plan",
        headers={"X-OCTA-Token": "autopilot-secret"},
        json={"instruction": "scroll down", "ai_mode": "offline"},
    )
    assert auth.status_code == 200
    assert auth.json()["steps"][0]["tool"] == "scroll"
