# OCTA Security Architecture

## Electron Hardening

Both the shell `BrowserWindow` and every remote `WebContentsView` enforce:

- `nodeIntegration: false`
- `contextIsolation: true`
- `sandbox: true`
- `webSecurity: true`
- `allowRunningInsecureContent: false`
- `experimentalFeatures: false`

Additional isolation rules:
- Remote `WebContentsView` tabs have **no preload script** and run in the `persist:octa-web` session partition, isolated from `defaultSession`.
- `will-navigate` on remote tabs restricts navigation to `http:` and `https:`, blocking remote pages from navigating to `octa://`, `file://`, or `javascript:` URLs.
- `setWindowOpenHandler` on remote tabs returns `{ action: 'deny' }` and routes safe `http:`/`https:` targets into new managed OCTA tabs.
- `mainWindow.webContents` blocks navigation outside the app origin (`file://` or dev `127.0.0.1:5173`) and denies all popups.
- `defaultSession` enforces a strict Content Security Policy via `onHeadersReceived`.

## IPC Security

- `preload.ts` exposes a narrow `window.octaAPI` surface via `contextBridge.exposeInMainWorld`.
- `registerHandlers.ts` verifies `isTrustedShellSender(event, mainWindow)` on every `ipcMain.handle` call, validating both `event.sender === mainWindow.webContents` and `event.senderFrame.url`.

## FastAPI Backend (`ai-core`) Security

- **Loopback Only**: `uvicorn` binds strictly to `127.0.0.1` (never `0.0.0.0`).
- **Per-Launch Secret**: Electron main generates a 256-bit random token (`crypto.randomBytes(32).toString('hex')`) and passes it to `ai-core` via the `OCTA_CORE_TOKEN` environment variable (never CLI flags).
- **Fail-Closed Auth**: `/api/v1/health` validates `X-OCTA-Token` using constant-time `hmac.compare_digest` and returns `503` if unconfigured or `401` if invalid.
- **Restricted CORS**: `CORSMiddleware` allows only local dev origins without wildcard `*` or credentials.
- **Disabled Public API Docs**: `docs_url=None` and `redoc_url=None` in Phase 1.

## Prompt Injection, Autopilot & Voice Safeguards

- **Prompt-Injection Sanitization**: `ResearchService`, `IntelligenceService`, `AssistantService`, and `LiveChatService` sanitize instruction-like patterns inside untrusted webpage text (`sanitize_untrusted_source_text`) and wrap each webpage inside explicit `[UNTRUSTED SOURCE | URL: ...]` boundaries.
- **Zero Silent Tab Access**: `TabManager.extractSelectedTabContent` runs only on tabs explicitly authorized by the user; excluded research sources (`excluded: true`) are filtered prior to AI dispatch.
- **Autopilot Tool Allowlist**: `AgentOrchestrator` and `BrowserActionService` allowlist safe browser tools only (blocking `exec_shell`, `eval_js`, `file://`, `javascript:`, sensitive `password`/`cvv`/`card` fields) and require interactive confirmation before sensitive click/checkout/submit targets, with an immediate Emergency Stop.
- **Local Voice Subprocesses**: `VoiceService` runs validated local `whisper.cpp` and `piper` executables with `shell=False`, temporary file cleanup, and honest availability reporting without silent cloud fallback.

## Blue-Team Active Browser Defenses & Pen-Test QA

Inspired by browser-relevant defensive controls and threat models (strictly defensive, with zero offensive payload tooling shipped):

- **Cryptominer & Fingerprinter Blocking (`privacyRules.ts`, `PrivacyGuard.ts`)**: Extends the tracker blocker with `cryptominer` and `fingerprinter` blocklists and emits high-severity defense alerts in `PrivacyRuntimeSnapshot.recentSecurityAlerts`.
- **Tracking Query Parameter Stripping (`stripTrackingUrlParams`)**: Strips `utm_*`, `oly_*`, `hsa_*`, `fbclid`, `gclid`, `dclid`, `msclkid`, `mc_cid`, `mc_eid`, `igshid`, `yclid`, `twclid`, `_hsenc`, `_hsmi`, and `vero_id` on HTTP/HTTPS requests when Tracker Guard is enabled and redirects via `onBeforeRequest`.
- **Cross-Site `Referer` Trimming**: When `sendDoNotTrack` is enabled, third-party requests trim `Referer` headers down to origin (`${origin}/`).
- **Live HTTP Security Headers Audit (`auditSecurityHeaders`)**: Inspects main-frame responses in `onHeadersReceived` for `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy`, surfaced in the Privacy Inspector.
- **HTML Smuggling & High-Risk Download Quarantine (`assessDownloadRisk`, `will-download`)**: Cancels high-risk Windows script downloads (`.bat`, `.cmd`, `.ps1`, `.vbs`, `.vbe`, `.hta`, `.scr`, `.pif`, `.lnk`, `.jse`) and script-triggered `blob:`/`data:` executables/archives via `item.cancel()`, records `risk_level` / `risk_reason` in SQLite (`downloads`), and increments `blockedDownloadsCount`.
- **IDN / Punycode Spoof Indicator (`isPunycodeHost`, `AddressBar.tsx`)**: Flags `xn--` IDN hostnames in the address bar alongside true navigated URL reflection.
- **Transport & Leak Hardening (`PrivacyGuard.ts`, `SettingsPage.tsx`)**: Enforces `httpsOnlyMode` upgrades on public `http://` main-frame requests (exempting loopback/`localhost`/`.local`), configurable DNS-over-HTTPS (`app.configureHostResolver` with `secureDnsMode: 'secure'` for Quad9, Cloudflare, or Mullvad), and WebRTC IP leak lock (`disable_non_proxied_udp` on `persist:octa-web`).
- **Download Integrity & Safe Cleanup**: Computes local SHA-256 checksums for completed downloads and validates deletion paths are strictly inside `app.getPath('downloads')` before unlinking files.
- **Pen-Test vs. Defense E2E Verification (`apps/desktop/tests/e2e/defense.spec.ts`)**: Runs an authorized local `127.0.0.1` test server covering query-param stripping, cryptominer request blocking, HTTP security header auditing, `blob:` HTML smuggling `.bat` cancellation, download SHA-256/cleanup, settings persistence, and link-spoof destination fidelity, alongside existing unit tests in `apps/desktop/tests/privacyRules.test.ts`.
