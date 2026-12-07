# OCTA Privacy Model (v0.0.2)

## Core Commitments

1. **Local-First Storage**: Settings, bookmarks, site permission overrides, and optional browsing history live solely in local SQLite (`app.getPath('userData')/octa.sqlite`).
2. **Real Telemetry Only**: The `octa://privacy` Privacy Inspector reports real runtime counters from `PrivacyGuard` and `AICoreManager`. Zero simulated or fabricated metrics are displayed.
3. **No Silent AI Switching**: OCTA defaults to `local` AI mode and never silently switches to cloud AI providers.
4. **Explicit Search Disclosure**: When typing a search query in the address bar or `octa://home`, the query is sent only to the user's chosen search provider (DuckDuckGo by default).

## Implemented Controls (Phase 2 — v0.0.2)

- **Cookie Controls (`persist:octa-web`)**:
  - `block_third_party` (Default): Strips `Cookie` request headers and `Set-Cookie` response headers on cross-site subresource requests while preserving first-party login cookies.
  - `block_all`: Strips `Cookie` and `Set-Cookie` headers across all web requests.
  - `allow_all`: Permits cookies without header stripping.
- **Categorized Tracker Request Guard**: Cancels subresource requests matching known advertising, analytics, social-tracker, and session-replay host suffixes while keeping main-frame user navigations working.
- **Website Permission Management & Interactive Prompting**:
  - Global policies (`ask`, `deny`, `allow`) for Geolocation, Notifications, Camera/Microphone, MIDI Devices, and Clipboard Read.
  - Interactive `PermissionPromptBar` for `ask` requests with one-time (`Allow once` / `Deny once`) or persistent per-origin SQLite overrides (`Allow for site` / `Deny for site`).
- **Live Request Monitor & External Services**: `octa://privacy` displays real intercepted requests (filterable by `All`, `Blocked`, `Allowed`, `Cookies Stripped`), external hostnames contacted or blocked, and active site permissions.
- **DNT & Global Privacy Control**: Appends `DNT: 1` and `Sec-GPC: 1` headers when enabled.
- **History Toggle & Granular Clear Data**: Disabling `saveBrowsingHistory` prevents new SQLite history writes; users can selectively clear HTTP Cache, Cookies & Site Storage, Local History, Site Permission Overrides, and Session Telemetry.

## Known Limitations

- OCTA does **not** guarantee online anonymity, IP hiding, or complete protection against advanced browser fingerprinting.
- Visiting a remote website necessarily exposes your IP address and standard HTTP request metadata to that destination server and your ISP/network.
- Phase 2 tracker blocking uses a built-in categorized domain suffix list rather than full EasyList/uBlock filter-list subscriptions.
