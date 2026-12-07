# OCTA — Omni-Contextual Technology Assistant

**Explore the internet. Stay in control.**

OCTA is a privacy-first, AI-native desktop browser built with Electron, Chromium (`WebContentsView`), React, TypeScript, Tailwind CSS, SQLite, and a local-first Python FastAPI backend (`ai-core`).

> Current Milestone: **Phase 6 — Optimization & Release (v0.1.0)**

---

## Features Implemented (v0.0.1)

- **Real Chromium Engine (`WebContentsView`)**: Renders live websites inside isolated, sandboxed `WebContentsView` instances using the dedicated `persist:octa-web` session partition (no `<iframe>` or deprecated `BrowserView`).
- **Multi-Tab Workspace**: Create, switch, and close tabs (`Ctrl+T`, `Ctrl+W`), with per-tab loading indicators, favicons, HTTPS/HTTP status badges, and error recovery.
- **Full Browser Navigation**: Omni-address/search bar (`Ctrl+L`), Back, Forward, Reload/Stop, Home (`octa://home`), and configurable search provider routing (DuckDuckGo, Brave Search, Startpage, Google).
- **Local-First Persistence (SQLite)**: Stores settings, bookmarks, and local browsing history via Node's built-in `node:sqlite` (`DatabaseSync`) with instant history opt-out (`saveBrowsingHistory: false`).
- **Privacy Foundation & Live Telemetry**: Real tracker-domain blocking (`webRequest.onBeforeRequest`), `DNT` / `Sec-GPC` headers, deny-by-default website permission policies, and a live `octa://privacy` Privacy Inspector reflecting actual runtime state.
- **Authenticated Local AI Core (`127.0.0.1`)**: FastAPI service spawned by Electron main with a per-launch 256-bit `X-OCTA-Token`, strict loopback binding, and optional non-blocking Ollama availability probing. Browser usability never depends on Ollama or Python being online.

## Technology Stack

- **Desktop & UI**: Electron 35, Chromium, React 19, TypeScript, Vite, Tailwind CSS, Zustand, Lucide Icons
- **Storage**: SQLite (`node:sqlite`)
- **Backend**: Python 3.11+ (tested on 3.13), FastAPI, Pydantic, HTTPX, Uvicorn
- **Testing**: Vitest, Testing Library, Playwright (`_electron`), Pytest

## Installation & Setup (Windows 10 / 11 64-bit)

### Prerequisites
- Node.js 20+ (tested on v26.14.0)
- Python 3.11+ (tested on 3.13.4)
- Git

### 1. Install JavaScript Workspace Dependencies

```powershell
npm.cmd install
```

> **Note for npm 11+ / PowerShell:** If PowerShell script execution policy blocks `npm`, use `npm.cmd`. If npm 11 blocks postinstall scripts for `electron` or `esbuild`, run:
> ```powershell
> npm.cmd install-scripts approve electron esbuild
> npm.cmd rebuild electron esbuild
> ```
> Verify `node_modules\electron\dist\electron.exe` exists before launching.

### 2. Create Python Virtual Environment for `ai-core`

```powershell
cd services\ai-core
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
cd ..\..
```

## Development & Execution Commands

```powershell
# Build shared packages, Electron main/preload, and Vite renderer
npm.cmd run build

# Launch OCTA in production-like built mode
npm.cmd run start

# Launch OCTA in hot-reload dev mode (Vite + Electron)
npm.cmd run dev

# Typecheck TypeScript (renderer + Electron main/preload)
npm.cmd run typecheck

# Run desktop unit & component tests (Vitest)
npm.cmd run test:desktop

# Run FastAPI backend tests (Pytest)
.\services\ai-core\.venv\Scripts\python.exe -m pytest -c services\ai-core\pyproject.toml services\ai-core\tests -v

# Run end-to-end Electron browser tests (Playwright)
npm.cmd run test:e2e

# Package Windows NSIS installer and portable zip into release/
npm.cmd run package:win
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Privacy Model](docs/PRIVACY.md)
- [Security Model](docs/SECURITY.md)
- [API Reference](docs/API.md)
- [Roadmap](docs/ROADMAP.md)

## Current Limitations (v0.0.1)

- Phase 1 establishes the Chromium browser shell, secure IPC, SQLite storage, basic privacy controls, and the authenticated `ai-core` health bridge. AI Search, AI Assistant sidebar, and Private Research Workspace are scheduled for Phases 3–5.
- Tracker Guard uses a starter list of well-known third-party tracker suffixes rather than full EasyList/uBlock filter-list parsing.
- Does not claim anonymity or protection against browser fingerprinting or network/ISP-level observation.
