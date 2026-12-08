# OCTA Browser — Live & Autopilot Architecture Report & Implementation Plan

## 1. Current Repository Architecture (Baseline Commit)

OCTA is organized as a modular npm-workspaces + Python monorepo:

- `packages/shared-types` & `packages/shared-config`: Shared TypeScript contracts, internal `octa://` route constants, search provider templates, and default settings.
- `apps/desktop/electron/`:
  - `main.ts`: App lifecycle, single-instance lock, hardened `BrowserWindow` (`nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`).
  - `preload.ts`: Sandboxed `contextBridge` API (`window.octaAPI`) with zero Node exposure.
  - `browser/TabManager.ts`: Chromium `WebContentsView` tab engine, controlled `will-navigate` / `setWindowOpenHandler`, tab hibernation, and explicit single-tab `extractSelectedTabContent`.
  - `privacy/PrivacyGuard.ts` & `privacyRules.ts`: Partition `persist:octa-web`, shell CSP, cookie stripping, categorized tracker blocking, interactive permission prompts, and live telemetry.
  - `storage/LocalDatabase.ts`: Local SQLite (`node:sqlite` `DatabaseSync`) storing `settings`, `bookmarks`, `history`, `site_permissions`, `search_history`, `secrets` (`safeStorage`), and `research_*` tables.
  - `ai/AICoreManager.ts`: Spawns `services/ai-core` on `127.0.0.1` with a per-launch 256-bit `X-OCTA-Token`.
- `apps/desktop/src/`: React 19 + TypeScript + Tailwind CSS + Zustand UI with lazy-loaded views (`HomePage`, `AISearchPage`, `ResearchPage`, `PrivacyPage`, `BookmarksPage`, `SettingsPage`, `AboutPage`, and `AISidebar`).
- `services/ai-core/`: FastAPI + Pydantic + HTTPX backend (`QueryProcessor`, `RetrievalEngine`, `WebpageExtractor`, `CitationEngine`, `AIOrchestrator`, `ProviderManager`, `AssistantService`, `ResearchService`).

## 2. Existing Reusable Components vs. Missing Functionality

### Already Implemented (Preserved & Extended)
- Chromium `WebContentsView` multi-tab browser shell, security isolation, and `electron-builder` packaging.
- SQLite persistence (`LocalDatabase`) and main-process `X-OCTA-Token` lifecycle (`AICoreManager`).
- Explicit single-tab extraction (`extractSelectedTabContent`), `ResearchService`, and `AISidebar`.

### Missing / Gaps Identified
1. **Default Local Model (`qwen2.5:1.5b`) & Model Config**: Needs `qwen2.5:1.5b` default, model availability probing, and dedicated `model_configuration` / `voice_configuration` persistence.
2. **OCTA Live Continuous Chat**: Needs persistent `conversations` & `messages` SQLite tables, multi-turn history retention for follow-up questions, `Stop Response` cancellation, and session management.
3. **OCTA Autopilot Engine**: Needs `BrowserActionService` (scroll, click permitted elements, fill ordinary inputs, find-in-page, screenshots), `PageContextService` (headings, links, summaries), `AgentOrchestrator` (validated JSON action planning & recovery), `browser_actions` / `automation_tasks` / `automation_history` tables, confirmation gates, and Emergency Stop.
4. **Local Voice Pipeline**: Needs `whisper.cpp` STT, optional `Silero VAD`, and `Piper TTS` with immediate audio stop and hardware-safe resource release.
5. **Browser Completeness**: Downloads manager (`will-download` + `octa://downloads`), optional `trafilatura` extraction, and optional `apscheduler` local tasks.

## 3. Hardware & Dependency Constraints

- **Target Hardware**: Intel Core i5 11th Gen, 8 GB RAM, Intel Iris Xe, Windows 10/11 64-bit.
- **Current Environment Observation**: `ollama`, `whisper.cpp`, and `piper` binaries are not pre-installed on the host `PATH`. All AI and voice integrations must probe availability cleanly, degrade gracefully without blocking the browser, and avoid loading multiple heavy models concurrently.

## 4. Incremental Repository-Specific Implementation Plan

- **Phase 1 (Completed via Git Checkpoint)**: Repository audit and baseline commit (`checkpoint: OCTA Browser v0.1.0 baseline before Live & Autopilot integration`).
- **Phase 2 (Completed)**: `qwen2.5:1.5b` default model config, `conversations`/`messages`/`model_configuration`/`voice_configuration` SQLite tables, `POST /api/v1/live/chat` multi-turn endpoint with untrusted webpage framing, and upgraded **OCTA Live** continuous chat sidebar with Stop & Clear controls.
- **Phase 3 (Completed)**: Enhanced `PageContextService` (headings, sanitized links, `trafilatura` extraction, active-tab permission gate on natural commands like *"OCTA, explain this webpage"*).
- **Phase 4 (Completed)**: Validated `BrowserActionService` (navigate, back/forward/reload, clamped scroll, safe click/fill with password/payment/financial confirmation & blocking guards, native `findInPage`, `capturePage` screenshot), SQLite `browser_actions` log, and `octa://downloads` (`will-download` + UI).
- **Phase 5 (Completed)**: `AgentOrchestrator` validated tool-calling loop (`POST /api/v1/autopilot/plan`), `automation_tasks`/`automation_history` tables, `AutopilotRunner` sequential execution with multi-step confirmation prompts, Emergency Autopilot Stop, and `AutopilotPanel` sidebar UI.
- **Phase 6 (Completed)**: Multi-tab OCTA Intelligence routing (`POST /api/v1/intelligence/route`), prompt-injection sanitization & numeric/spec comparison diffing in `ResearchService`, Research quick-save exports, and `scheduled_tasks` SQLite + `ScheduledTaskManager` local research scheduler.
- **Phase 7 (Completed)**: Free local voice pipeline (`whisper.cpp` STT, `Piper TTS`, `Silero VAD` / PCM RMS energy VAD, `GET /api/v1/voice/status`, `/transcribe`, `/synthesize`), Web Audio 16kHz WAV capture, Settings configuration, and interruptible voice controls in `AISidebar`.
- **Phase 8–10 (Completed)**: End-to-end prompt-injection sanitization audit across `LiveChatService`/`AssistantService`, `.unref()` timer & 8 GB RAM hibernation checks, updated `API.md` & `SECURITY.md`, and verified Personal Alpha Windows build & packaging (`electron-builder`).
