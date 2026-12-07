from __future__ import annotations

from urllib.parse import urlparse
import httpx


async def probe_ollama(endpoint: str) -> tuple[bool, list[str]]:
    """
    Check if a local Ollama server is reachable without triggering model load.

    Restricts probing to loopback addresses by default so local checks never leak
    telemetry externally.
    """
    parsed = urlparse(endpoint)
    if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
        return False, []

    url = f"{endpoint.rstrip('/')}/api/tags"
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            response = await client.get(url)
            if response.status_code != 200:
                return False, []
            payload = response.json()
            models = [
                str(item.get("name"))
                for item in payload.get("models", [])
                if isinstance(item, dict) and item.get("name")
            ]
            return True, models
    except (httpx.HTTPError, ValueError):
        return False, []
