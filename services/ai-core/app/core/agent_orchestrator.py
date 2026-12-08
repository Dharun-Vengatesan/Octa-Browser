from __future__ import annotations

import json
import re
import time
from urllib.parse import urlparse

import httpx

from app.providers.ollama_probe import probe_ollama
from app.schemas.autopilot import (
    AutopilotPlanRequest,
    AutopilotPlanResponse,
    AutopilotPlannedStep,
    AutopilotToolName,
    OpenTabSummary,
)

ALLOWED_TOOLS: set[str] = {
    "open_tab",
    "switch_tab",
    "close_tab",
    "navigate",
    "back",
    "forward",
    "reload",
    "scroll",
    "click",
    "fill",
    "find_in_page",
    "extract_context",
    "screenshot",
}

SENSITIVE_TARGETS = (
    "buy",
    "purchase",
    "checkout",
    "pay ",
    "pay now",
    "place order",
    "confirm payment",
    "delete account",
    "send message",
    "submit",
    "transfer",
)

SENSITIVE_FIELDS = (
    "password",
    "passcode",
    "pin",
    "cvv",
    "cvc",
    "card",
    "ssn",
    "secret",
    "token",
    "otp",
)


def is_safe_http_url(raw_url: str) -> bool:
    try:
        parsed = urlparse(raw_url.strip())
        return parsed.scheme in {"http", "https"} and bool(parsed.hostname)
    except ValueError:
        return False


def validate_raw_steps(
    raw_steps: object,
) -> tuple[list[AutopilotPlannedStep], list[str]]:
    """
    Strictly validates AI-generated or parsed tool calls.
    Drops unknown tools, arbitrary JS/shell commands, and non-HTTP(S) URLs.
    """
    if not isinstance(raw_steps, list):
        return [], ["Planner returned non-list steps payload."]

    validated: list[AutopilotPlannedStep] = []
    rejected: list[str] = []

    for item in raw_steps[:10]:
        if not isinstance(item, dict):
            rejected.append("Skipped non-object step.")
            continue

        tool = str(item.get("tool", "")).strip()
        if tool not in ALLOWED_TOOLS:
            rejected.append(f"Rejected disallowed tool '{tool}'.")
            continue

        url = str(item.get("url")).strip() if item.get("url") else None
        if tool in {"navigate", "open_tab"}:
            if not url or not is_safe_http_url(url):
                rejected.append(f"Rejected '{tool}' with unsafe or missing URL '{url}'.")
                continue

        raw_target = (
            item.get("target")
            or item.get("field")
            or item.get("selector")
            or item.get("element")
            or item.get("label")
        )
        raw_value = item.get("value") if item.get("value") is not None else item.get("text")
        target = str(raw_target).strip()[:160] if raw_target else None
        value = str(raw_value).strip()[:1000] if raw_value is not None else None

        if tool in {"fill", "click"} and not target:
            rejected.append(f"Rejected '{tool}' missing required target.")
            continue

        if tool == "fill" and target:
            lower_target = target.lower()
            if any(pat in lower_target for pat in SENSITIVE_FIELDS):
                rejected.append(
                    f"Blocked 'fill' targeting sensitive field '{target}'."
                )
                continue

        requires_confirmation = False
        confirmation_reason: str | None = None
        if tool == "click" and target:
            lower_target = target.lower()
            for pat in SENSITIVE_TARGETS:
                if pat in lower_target:
                    requires_confirmation = True
                    confirmation_reason = (
                        f"Click target '{target}' matches sensitive action '{pat.strip()}'."
                    )
                    break

        direction = item.get("direction")
        if direction not in {"up", "down", "top", "bottom"}:
            direction = "down" if tool == "scroll" else None

        raw_amount = item.get("amount_px")
        amount_px: int | None = None
        if tool == "scroll":
            if isinstance(raw_amount, int):
                amount_px = max(100, min(raw_amount, 2000))
            else:
                amount_px = 500

        description = str(item.get("description", "")).strip() or f"Execute {tool}"
        validated.append(
            AutopilotPlannedStep(
                step_index=len(validated),
                tool=tool,  # type: ignore[arg-type]
                description=description[:200],
                url=url,
                tab_id=str(item.get("tab_id")).strip() if item.get("tab_id") else None,
                direction=direction,  # type: ignore[arg-type]
                amount_px=amount_px,
                target=target,
                value=value,
                requires_confirmation=requires_confirmation,
                confirmation_reason=confirmation_reason,
            )
        )

    return validated, rejected


class AgentOrchestrator:
    """
    Converts natural-language Autopilot instructions into validated, sequential
    browser tool plans using local Ollama (with deterministic fallback when offline).
    """

    async def create_plan(self, req: AutopilotPlanRequest) -> AutopilotPlanResponse:
        started = time.perf_counter()
        warnings: list[str] = []
        rejected_all: list[str] = []

        raw_fallback = self._deterministic_fallback_plan(
            req.instruction, req.open_tabs, req.active_tab_id
        )
        fallback_validated, fallback_rejected = validate_raw_steps(raw_fallback)

        if req.ai_mode != "offline":
            llm_steps = await self._plan_with_ollama(req)
            if llm_steps is not None:
                validated, rejected = validate_raw_steps(llm_steps)
                rejected_all.extend(rejected)
                if validated and len(validated) >= len(fallback_validated):
                    return AutopilotPlanResponse(
                        instruction=req.instruction,
                        planner_used=f"Ollama ({req.model})",
                        steps=validated,
                        rejected_steps=rejected_all,
                        warnings=warnings,
                        latency_ms=int((time.perf_counter() - started) * 1000),
                    )
                warnings.extend(rejected)
                warnings.append(
                    "Ollama output was incomplete; falling back to deterministic local planner."
                )

        rejected_all.extend(fallback_rejected)
        if not fallback_validated and not fallback_rejected:
            warnings.append(
                "Could not infer a structured browser action from the instruction. Try phrasing like 'go to https://example.com and scroll down'."
            )
        else:
            warnings.append(
                "Planned with deterministic local rule engine (Ollama offline or incomplete)."
            )

        return AutopilotPlanResponse(
            instruction=req.instruction,
            planner_used="Deterministic Local Planner",
            steps=fallback_validated,
            rejected_steps=rejected_all,
            warnings=warnings,
            latency_ms=int((time.perf_counter() - started) * 1000),
        )

    async def _plan_with_ollama(self, req: AutopilotPlanRequest) -> list[dict] | None:
        parsed = urlparse(req.ollama_endpoint)
        if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
            return None

        reachable, models = await probe_ollama(req.ollama_endpoint)
        if not reachable or not models:
            return None

        selected_model = req.model if req.model in models else models[0]
        tabs_desc = "\n".join(f"- id={t.id} title={t.title} url={t.url}" for t in req.open_tabs[:10])
        prompt = (
            "Convert the user's browser instruction into a JSON array of validated tool steps.\n"
            "Allowed tools ONLY: open_tab, switch_tab, close_tab, navigate, back, forward, reload, "
            "scroll, click, fill, find_in_page, extract_context, screenshot.\n"
            "NEVER invent shell, code-execution, or file:// tools.\n"
            'Always include exact keys: navigate={"tool":"navigate","url":"https://..."}, '
            'fill={"tool":"fill","target":"field_name","value":"text"}, '
            'click={"tool":"click","target":"Button Text"}, '
            'scroll={"tool":"scroll","direction":"down","amount_px":500}.\n'
            'Return strict JSON: {"steps":[...]}\n'
            f"Active tab: {req.active_tab_url or 'octa://home'}\n"
            f"Open tabs:\n{tabs_desc}\n\n"
            f"User instruction: {req.instruction}"
        )

        try:
            async with httpx.AsyncClient(timeout=18.0) as client:
                response = await client.post(
                    f"{req.ollama_endpoint.rstrip('/')}/api/chat",
                    json={
                        "model": selected_model,
                        "messages": [{"role": "user", "content": prompt}],
                        "stream": False,
                        "format": "json",
                        "options": {"temperature": 0.1, "num_predict": 450},
                    },
                )
                if response.status_code != 200:
                    return None
                content = response.json().get("message", {}).get("content", "")
                parsed_json = json.loads(content)
                steps = parsed_json.get("steps")
                return steps if isinstance(steps, list) else None
        except (httpx.HTTPError, ValueError, KeyError):
            return None

    def _deterministic_fallback_plan(
        self,
        instruction: str,
        open_tabs: list[OpenTabSummary],
        active_tab_id: str | None,
    ) -> list[dict]:
        clauses = re.split(r"\s*(?:,|;|\band\b|\bthen\b)\s*", instruction.strip(), flags=re.I)
        steps: list[dict] = []

        for clause in clauses:
            text = clause.strip()
            if not text:
                continue
            lower = text.lower()

            # 1. Open URL in new tab
            m_open_url = re.search(
                r"(?:open|new tab)\s+(https?://\S+)", text, flags=re.I
            )
            if m_open_url:
                url = m_open_url.group(1).rstrip(".,)")
                steps.append(
                    {
                        "tool": "open_tab",
                        "description": f"Open new tab to {url}",
                        "url": url,
                    }
                )
                continue

            # 2. Navigate / go to URL
            m_nav = re.search(
                r"(?:go to|navigate to|visit|load)\s+(https?://\S+)", text, flags=re.I
            )
            if m_nav:
                url = m_nav.group(1).rstrip(".,)")
                steps.append(
                    {
                        "tool": "navigate",
                        "description": f"Navigate to {url}",
                        "url": url,
                    }
                )
                continue

            # 3. Bare URL in clause
            m_bare_url = re.search(r"\b(https?://\S+)", text, flags=re.I)
            if m_bare_url:
                url = m_bare_url.group(1).rstrip(".,)")
                steps.append(
                    {
                        "tool": "navigate",
                        "description": f"Navigate to {url}",
                        "url": url,
                    }
                )
                continue

            # 4. Fill field: "fill <target> with <value>"
            m_fill = re.match(
                r"^(?:fill|type|enter)\s+(.+?)\s+(?:with|as|=)\s+(.+)$",
                text,
                flags=re.I,
            )
            if m_fill:
                target = m_fill.group(1).strip().strip("'\"")
                val = m_fill.group(2).strip().strip("'\"")
                steps.append(
                    {
                        "tool": "fill",
                        "description": f"Fill '{target}' with '{val}'",
                        "target": target,
                        "value": val,
                    }
                )
                continue

            # 5. Click target
            m_click = re.match(r"^(?:click|press|tap)\s+(?:on\s+)?(.+)$", text, flags=re.I)
            if m_click:
                target = m_click.group(1).strip().strip("'\"")
                steps.append(
                    {
                        "tool": "click",
                        "description": f"Click '{target}'",
                        "target": target,
                    }
                )
                continue

            # 6. Find in page
            m_find = re.match(r"^(?:find|search page for|search for)\s+(.+)$", text, flags=re.I)
            if m_find:
                q = m_find.group(1).strip().strip("'\"")
                steps.append(
                    {
                        "tool": "find_in_page",
                        "description": f"Find '{q}' in page",
                        "value": q,
                    }
                )
                continue

            # 7. Switch tab
            m_switch = re.match(r"^switch\s+to\s+(?:tab\s+)?(.+)$", text, flags=re.I)
            if m_switch:
                hint = m_switch.group(1).strip().lower()
                matched = next(
                    (t for t in open_tabs if hint in t.title.lower() or hint in t.url.lower()),
                    None,
                )
                if matched:
                    steps.append(
                        {
                            "tool": "switch_tab",
                            "description": f"Switch to tab '{matched.title}'",
                            "tab_id": matched.id,
                        }
                    )
                continue

            # 8. Close current tab
            if "close tab" in lower or "close current tab" in lower:
                if active_tab_id:
                    steps.append(
                        {
                            "tool": "close_tab",
                            "description": "Close active tab",
                            "tab_id": active_tab_id,
                        }
                    )
                continue

            # 9. Scroll
            if "scroll" in lower:
                direction = "down"
                if "up" in lower:
                    direction = "up"
                elif "top" in lower:
                    direction = "top"
                elif "bottom" in lower:
                    direction = "bottom"
                steps.append(
                    {
                        "tool": "scroll",
                        "description": f"Scroll {direction}",
                        "direction": direction,
                        "amount_px": 500,
                    }
                )
                continue

            # 10. Back / Forward / Reload / Screenshot / Extract
            if "go back" in lower or lower == "back":
                steps.append({"tool": "back", "description": "Go back"})
            elif "go forward" in lower or lower == "forward":
                steps.append({"tool": "forward", "description": "Go forward"})
            elif "reload" in lower or "refresh" in lower:
                steps.append({"tool": "reload", "description": "Reload page"})
            elif "screenshot" in lower or "capture" in lower:
                steps.append({"tool": "screenshot", "description": "Capture viewport screenshot"})
            elif "outline" in lower or "headings" in lower or "extract" in lower:
                steps.append(
                    {"tool": "extract_context", "description": "Extract page outline & links"}
                )

        return steps
