# OCTA Development Roadmap

## Phase 1 — OCTA Browser Shell (v0.0.1) — Completed
- [x] Modular monorepo (`apps/desktop`, `services/ai-core`, `packages/shared-*`, `docs`)
- [x] Electron + React + TypeScript + Vite + Tailwind CSS setup
- [x] Chromium `WebContentsView` rendering with `persist:octa-web` session isolation
- [x] Multi-tab workspace, address/search bar, Back/Forward/Reload/Home
- [x] Secure IPC with sender validation and `sandbox: true`
- [x] Local SQLite persistence (`settings`, `bookmarks`, `history`)
- [x] Authenticated `127.0.0.1` FastAPI health endpoint

## Phase 2 — Privacy Foundation (v0.0.2) — Completed
- [x] Per-origin website permission prompts (`ask` flow) and SQLite overrides (`site_permissions`)
- [x] Categorized tracker blocking (`advertising`, `analytics`, `social-tracker`, `session-replay`)
- [x] Cookie controls (`allow_all`, `block_third_party`, `block_all`) enforced via `webRequest`
- [x] Live request monitoring & external services summary in `octa://privacy`
- [x] Granular local data deletion and automated E2E privacy verification

## Phase 3 — AI Search Engine (v0.0.3) — Completed
- [x] Modular `ai-core` search pipeline (`QueryProcessor`, `RetrievalEngine`, `WebpageExtractor`, `CitationEngine`, `AIOrchestrator`, `ProviderManager`)
- [x] `SearchProvider` abstraction (DuckDuckGo HTML, Brave Search API, Wikipedia Reference API, and clearly labelled offline `DemoSearchProvider` fallback)
- [x] SSRF-guarded webpage extraction and lexical citation support validation
- [x] `octa://search` AI Search UI with clickable citations, traditional results, and AI/search disclosures
- [x] Home AI Research vs Direct Web toggle and SQLite search history opt-out controls

## Phase 4 — AI Assistant (v0.0.4) — Completed
- [x] Local `OllamaAIProvider` integration + optional `OpenAICompatibleCloudProvider`
- [x] Collapsible AI Assistant Sidebar (`AISidebar`) with automatic `WebContentsView` resizing
- [x] Explicit opt-in webpage selection (`TabManager.extractSelectedTabContent`) isolating unselected tabs
- [x] Hybrid mode routing, explicit Cloud Authorization gate, and main-process `safeStorage` API key storage
- [x] E2E verification confirming unselected tabs are never read or transmitted

## Phase 5 — Private Research Workspace (v0.0.5) — Completed
- [x] `octa://research` Private Research Workspace with multi-source summarization, comparison matrix, and Q&A
- [x] Persistent SQLite `research_sessions`, `research_sources`, and `research_runs` with cascade session deletion
- [x] Explicit sensitive-source exclusion (`EXCLUDED FROM AI`) enforced before AI processing
- [x] Organized citations with verified supporting claim counts and Markdown/JSON export

## Phase 6 — Optimization & Release (v0.1.0) — Completed
- [x] Inactive tab hibernation (`TabManager.hibernateInactiveTabs`) & automatic wake-on-focus for 8 GB RAM optimization
- [x] Route-level React code splitting (`React.lazy` + `Suspense`) & live memory telemetry (`octa:system:metrics`)
- [x] Automated security hardening tests (`test_security.py` & `security.spec.ts`)
- [x] Cross-platform packaging config (`electron-builder.yml`) & verified Windows NSIS installer (`OCTA Setup 0.1.0.exe`)

## Phase 7 — Live Assistant, Autopilot, Intelligence & Local Voice — Completed
- [x] OCTA Live continuous chat sidebar with SQLite history and configurable Ollama models
- [x] OCTA Autopilot allowlisted browser actions, `Downloads` tracking, sensitive-action approvals, and Emergency Stop
- [x] Multi-tab Intelligence diff/summaries and local scheduled research tasks
- [x] Optional local `whisper.cpp`, `piper`, and VAD voice pipeline with graceful offline degradation

## Phase 8 — Blue-Team Browser Hardening & Android Privacy Companion — Completed
- [x] Active cryptominer/fingerprinter blocking, tracking query-param stripping, cross-site `Referer` trimming, and live HTTP security headers audit
- [x] HTML smuggling / high-risk script download cancellation (`will-download`), local SHA-256 verification, and scoped file deletion
- [x] HTTPS-Only navigation upgrades (loopback-exempt), configurable DNS-over-HTTPS (DoH), WebRTC IP leak lock (`disable_non_proxied_udp`), and IDN/Punycode badges
- [x] Authorized local Pen-Test vs. Defense Playwright E2E suite (`defense.spec.ts`)
- [x] Android GeckoView privacy browser (`apps/mobile-android`) with Strict ETP, Total Cookie Protection, DoH (TRR), cryptominer/fingerprinter blocking, Punycode indicator, and GitHub Actions APK CI
