from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from app.api.routes.assistant import router as assistant_router
from app.api.routes.autopilot import router as autopilot_router
from app.api.routes.health import router as health_router
from app.api.routes.intelligence import router as intelligence_router
from app.api.routes.live import router as live_router
from app.api.routes.research import router as research_router
from app.api.routes.search import router as search_router
from app.api.routes.voice import router as voice_router
from app.core.config import get_settings


def create_app() -> FastAPI:
    """Create and configure the OCTA ai-core FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title="OCTA AI Core",
        version=settings.version,
        description="Local-first AI & retrieval backend for the OCTA desktop browser.",
        docs_url=None,
        redoc_url=None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-OCTA-Token"],
    )

    app.include_router(health_router)
    app.include_router(search_router)
    app.include_router(assistant_router)
    app.include_router(research_router)
    app.include_router(live_router)
    app.include_router(autopilot_router)
    app.include_router(intelligence_router)
    app.include_router(voice_router)
    return app


app = create_app()


if __name__ == "__main__":
    cfg = get_settings()
    # Security requirement: bind strictly to 127.0.0.1, never 0.0.0.0.
    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=cfg.port,
        log_level="warning",
    )
