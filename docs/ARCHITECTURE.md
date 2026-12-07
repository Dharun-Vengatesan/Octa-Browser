# OCTA Architecture

## Monorepo Layout

- `apps/desktop/electron/`: Electron main process, `TabManager` (`WebContentsView`), `PrivacyGuard`, `LocalDatabase` (`node:sqlite`), `AICoreManager`, and strict IPC handlers + sandboxed `preload.ts`.
- `apps/desktop/src/`: React + TypeScript + Tailwind renderer UI (`TabBar`, `AddressBar`, internal `octa://*` pages, Zustand store).
- `services/ai-core/`: Independent Python FastAPI service bound to `127.0.0.1`.
- `packages/shared-types/`: Shared TypeScript domain contracts across Electron main, preload, and renderer.
- `packages/shared-config/`: Shared constants, default settings, internal routes, and search provider templates.

## Browser Engine Design

Remote websites are rendered using Electron's `WebContentsView` attached to `mainWindow.contentView`, never `<iframe>` or deprecated `BrowserView`.

- **UI Isolation**: The browser chrome and internal `octa://*` pages run in `mainWindow.webContents` using `defaultSession`. Remote websites run in separate `WebContentsView` instances attached to `persist:octa-web`.
- **Viewport Synchronization**: `App.tsx` observes the viewport container via `ResizeObserver` and pushes exact pixel bounds over IPC (`octa:browser:set-bounds`) so the active `WebContentsView` sits cleanly below the chrome.
- **Lazy View Allocation**: Internal `octa://home` tabs do not instantiate a `WebContentsView` until the user navigates to an `http://` or `https://` URL, keeping idle memory low on 8 GB RAM laptops.

## Local Persistence & Backend Communication

```
React Renderer (sandboxed)
   │ window.octaAPI (contextBridge)
   ▼
Electron Main Process
   ├── TabManager (WebContentsView + persist:octa-web)
   ├── PrivacyGuard (CSP, permissions, tracker blocklist)
   ├── LocalDatabase (node:sqlite -> userData/octa.sqlite)
   └── AICoreManager ──(127.0.0.1 + X-OCTA-Token)──▶ FastAPI ai-core
```

The FastAPI backend never receives direct access from remote webpages. In Phase 1, Electron main starts `uvicorn` on `127.0.0.1` and authenticates `/api/v1/health` using a per-launch random `OCTA_CORE_TOKEN`.
