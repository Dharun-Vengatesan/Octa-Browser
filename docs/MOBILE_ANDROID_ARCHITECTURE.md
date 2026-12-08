# OCTA Mobile (Android) — Privacy-Headed Browser Architecture Specification

**Product:** OCTA Mobile for Android  
**Tagline:** Explore the internet. Stay in control.  
**Target OS:** Android 10+ (API Level 29+, `arm64-v8a` primary, `armeabi-v7a` optional)  
**Scope Decision:** Pure privacy-first mobile web browser (**local AI models and local voice pipelines are intentionally excluded** to keep app size under ~45 MB, preserve battery life, and fit cleanly on 4–6 GB RAM Android devices).

---

## 1. Architectural Goals & Principles

1. **Privacy by Design:** Zero crash/analytics SDKs, zero Google Play Services telemetry dependencies, zero third-party attribution libraries, and deny-by-default permissions.
2. **Engine-Level Isolation (Not Standard `WebView`):** Built on **Mozilla `GeckoView`** rather than Android's system `WebView` so OCTA controls DNS-over-HTTPS, Total Cookie Protection, WebRTC IP handling, anti-fingerprinting, and ephemeral private sessions directly inside the browser engine.
3. **Honest Runtime Telemetry Only:** The in-app Privacy Inspector displays live events emitted by `GeckoView`'s content-blocking, proxy, and permission delegates—never fabricated statistics.
4. **Defense Against Mobile-Specific Leaks:** Blocks silent external `intent://` app launches, Recents screen previews (`FLAG_SECURE`), Android cloud backups (`allowBackup="false"`), and plaintext HTTP downgrades.
5. **High Performance & Low Footprint:** Suspends inactive background tabs via `GeckoSession` lifecycle controls, handles Android `onTrimMemory`, and strips unused desktop AI/voice runtimes completely.

---

## 2. Technology Stack (Android-Only)

| Layer | Choice | Engineering Rationale |
| :--- | :--- | :--- |
| **Language** | **Kotlin 2.0+** + Coroutines & Flow | Type-safe Android standard with structured concurrency for network/DB operations. |
| **UI Toolkit** | **Jetpack Compose** (Material 3) | Fast, declarative UI matching OCTA's Obsidian Dark & Daylight themes without WebView chrome overhead. |
| **Browser Engine** | **Mozilla `GeckoView`** (`org.mozilla.geckoview:geckoview`) | Provides native Enhanced Tracking Protection (`STRICT`), Total Cookie Protection, DoH (`TRR`), `HTTPS-Only`, `resistFingerprinting`, WebRTC leak control, and per-tab private mode. |
| **Filter / URL Core** | **Kotlin pure module** *(optional Rust `octa-privacy-core` via UniFFI later)* | Deterministic URL tracking-parameter stripping (`utm_*`, `fbclid`, `gclid`, etc.), tracker domain classification, and strict URL scheme guard. |
| **Local Storage** | **Room (SQLite) + SQLCipher** | Encrypts bookmarks, site overrides, and optional history on disk. |
| **Key Management** | **Android Keystore** (`MasterKey` AES-256-GCM) | Protects the SQLCipher passphrase hardware-backed on device without hardcoded secrets. |
| **DI & Architecture** | **MVVM / UDF** (`StateFlow`) + Hilt or manual constructor DI | Predictable unidirectional state flow between Compose screens and GeckoView controllers. |
| **Testing** | **JUnit 5 / MockK**, Compose UI Tests, **AndroidX Benchmark / Macrobenchmark** | Unit-tests URL sanitizer/tracker rules offline plus real device E2E tab, burn, and permission flows. |

> **Why not Android System `WebView` or Chrome Custom Tabs?**  
> Standard Android `WebView` depends on Google's OS-level WebView APK and lacks full per-tab Total Cookie Protection, custom DNS-over-HTTPS configuration, and `privacy.resistFingerprinting`. `GeckoView` ships a self-contained privacy-configurable engine per ABI (~25–40 MB split APK).

---

## 3. Module & Directory Layout

Target monorepo location: `apps/mobile-android/` (reusing domain concepts and tracker rules from `packages/shared-config` and `apps/desktop/electron/privacy/privacyRules.ts`).

```text
apps/mobile-android/
├── app/
│   ├── src/main/
│   │   ├── AndroidManifest.xml                  # allowBackup=false, minimal permissions
│   │   ├── kotlin/io/octabrowser/mobile/
│   │   │   ├── OctaMobileApp.kt                 # GeckoRuntime bootstrap & TrimMemory hook
│   │   │   ├── MainActivity.kt                  # Single-activity Compose host + FLAG_SECURE policy
│   │   │   ├── browser/
│   │   │   │   ├── GeckoEngineManager.kt        # GeckoRuntimeSettings (ETP, DoH, RFP, WebRTC)
│   │   │   │   ├── TabSessionManager.kt         # Tab lifecycle, private sessions, hibernation
│   │   │   │   └── DownloadController.kt        # Scoped storage downloads + APK warning guard
│   │   │   ├── privacy/
│   │   │   │   ├── UrlSanitizer.kt              # Tracking param & intent:// guard
│   │   │   │   ├── PrivacyInspectorStore.kt     # Real-time ContentBlocking & request telemetry
│   │   │   │   ├── PermissionCoordinator.kt     # Ask/Deny per-origin permission prompts
│   │   │   │   ├── BurnShredder.kt              # One-tap nuke for tabs, cache, storage, DB
│   │   │   │   └── NetworkTunnelMonitor.kt      # OS VPN status + optional SOCKS5/Orbot proxy
│   │   │   ├── data/
│   │   │   │   ├── OctaDatabase.kt              # Encrypted Room + SQLCipher database
│   │   │   │   ├── KeystoreProvider.kt          # Hardware-backed SQLCipher key wrapper
│   │   │   │   └── Entities.kt                  # Settings, Bookmarks, History, SitePermissions
│   │   │   └── ui/
│   │   │       ├── theme/                       # Obsidian Dark & Daylight Compose color tokens
│   │   │       ├── components/                  # Bottom AddressBar, TabSheet, PermissionSheet
│   │   │       └── screens/                     # BrowserScreen, PrivacyInspectorScreen, SettingsScreen
│   │   └── res/                                 # XML network_security_config (no cleartext bypass)
│   └── src/test/                                # JVM unit tests (UrlSanitizer, Burn, Rules)
└── gradle/
```

---

## 4. Runtime Dataflow Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Jetpack Compose UI (MainActivity)                                    │
│  [Bottom OmniBar] [Burn Button] [Tab Switcher] [Privacy Inspector]   │
└───────────────┬──────────────────────────────────┬───────────────────┘
                │ StateFlow / Intents              │ Surface / GeckoView
                ▼                                  ▼
┌────────────────────────────────┐   ┌─────────────────────────────────┐
│ Privacy & Orchestration Layer  │   │ GeckoRuntime (Isolated Engine)  │
│ - UrlSanitizer (utm/fbclid)    │   │ - ETP Strict + Total Cookie     │
│ - PermissionCoordinator        ├──▶│ - DNS-over-HTTPS (TRR)          │
│ - BurnShredder (one-tap wipe)  │   │ - HTTPS-Only + RFP + WebRTC     │
│ - NetworkTunnelMonitor (VPN)   │   │ - Per-Tab GeckoSession (Private)│
└───────────────┬────────────────┘   └─────────────────┬───────────────┘
                │                                      │ ContentBlocking
                ▼                                      │ & Nav Delegates
┌────────────────────────────────┐                     │
│ Encrypted SQLite (Room +       │◀────────────────────┘
│ SQLCipher + Android Keystore)  │
└────────────────────────────────┘
```

---

## 5. Six-Layer Privacy & Security Architecture

### Layer 1: Engine & Network Hardening (`GeckoEngineManager`)
Configured on `GeckoRuntimeSettings` at startup and updated live when user settings change:
- **Enhanced Tracking Protection:** `ContentBlocking.Settings.Builder().enhancedTrackingProtectionLevel(STRICT)` blocking ad trackers, analytics scripts, social trackers, cryptominers, and known fingerprinters.
- **Total Cookie Protection (Dynamic State Partitioning):** `COOKIE_BEHAVIOR_REJECT_TRACKER_AND_PARTITION_FOREIGN` isolates cookies, `localStorage`, and IndexedDB per top-level site so third-party embeds cannot track across origins.
- **DNS-over-HTTPS (DoH / TRR):** Configurable DoH resolver (`Cloudflare`, `Quad9`, `Mullvad`, or user custom `https://...` DoH endpoint; strict mode avoids plaintext ISP DNS leaks).
- **HTTPS-Only Mode:** Automatically upgrades `http://` navigations to `https://` and presents a clear interstitial warning before allowing an explicit per-host exception.
- **Global Privacy Control & DNT:** Sends `Sec-GPC: 1` and `DNT: 1` headers (`privacy.globalprivacycontrol.enabled = true`).
- **WebRTC IP Leak Lock:** Forces `media.peerconnection.ice.default_address_only = true` and disables non-proxied UDP ICE candidates (`disable_non_proxied_udp`) when proxy/VPN privacy lock is enabled.

### Layer 2: Tracking Parameter Stripping & Link Hygiene (`UrlSanitizer`)
Before passing any URL to `GeckoSession.loadUri()` or processing navigation requests:
- Strips known cross-site tracking query parameters: `utm_*`, `fbclid`, `gclid`, `dclid`, `msclkid`, `mc_cid`, `mc_eid`, `igshid`, `si`, `yclid`, and `oly_*`.
- Strips `amp_` redirect wrappers where deterministic canonical URLs are present.
- Records actual stripped parameter counts into `PrivacyInspectorStore` (never estimated).

### Layer 3: Anti-Fingerprinting (`GeckoView` + App Policy)
- Enables `resistFingerprinting` toggle (`privacy.resistFingerprinting`) for uniform timezone/UTC reporting, canvas readback randomization/blocking prompts, and normalized screen metrics/letterboxing (`privacy.resistFingerprinting.letterboxing`).
- Suppresses custom Android hardware strings in the User-Agent header so the browser never leaks exact phone model or OS build fingerprints.

### Layer 4: Ephemeral / Burn Mode & Zero-Leak OS Posture
- **Default Private / Ephemeral Mode:** Tabs launch with `GeckoSessionSettings.Builder().usePrivateMode(true)` (or toggleable standard partitioned mode for trusted logins). Private sessions write zero browsing history to SQLite.
- **One-Tap Burn Button (`BurnShredder`):** Single persistent toolbar action that:
  1. Closes all active `GeckoSession` instances immediately.
  2. Clears all engine caches, cookies, DOM/IndexedDB storage, permissions, and service workers (`storageController.clearData(StorageController.ClearFlags.ALL)`).
  3. Purges in-memory navigation state, web thumbnails, and Room session telemetry.
- **Android OS Hardening (`AndroidManifest.xml` & `MainActivity`):**
  - `android:allowBackup="false"` and `android:fullBackupContent="false"` (prevents ADB/Google Drive cloud extraction of browser SQLite DB).
  - `WindowManager.LayoutParams.FLAG_SECURE` active in Private/Burn mode and optionally globally (blocks screenshots, screen recording, and Android Recents task-switcher thumbnails).
  - `usesCleartextTraffic="false"` on the app shell via `network_security_config.xml`.
  - Incognito/No-Personalized-Learning flag (`IME_FLAG_NO_PERSONALIZED_LEARNING`) attached to the bottom OmniBar text input so Android's keyboard never trains on typed URLs or searches!

### Layer 5: External App (`intent://`) & Download Guards
- **External Intent Interception (`NavigationDelegate.onLoadRequest`):** Blocks silent `intent://`, `market://`, `tel:`, `sms:`, or custom app URI redirects triggered by webpage scripts; opens an explicit confirmation bottom sheet naming the target Android package before handoff.
- **Permission Zero-Trust (`PermissionCoordinator`):** Intercepts Geolocation, Camera, Microphone, Media EME/DRM, Notifications, and Persistent Storage — defaults to **Deny** or explicit per-origin bottom-sheet prompt (`Allow Once` vs `Remember`).
- **Download Isolation (`DownloadController`):** Saves files via Android Scoped Storage without broad `READ_EXTERNAL_STORAGE` permissions, strips unsafe filename characters, and explicitly warns before launching `.apk` installers.

### Layer 6: Proxy / Tor / VPN Awareness (`NetworkTunnelMonitor`)
- **Tor (Orbot) / SOCKS5 Support:** Configurable local SOCKS5 proxy (`127.0.0.1:9050` or user-supplied host) with `network.proxy.socks_remote_dns = true` (prevents DNS leaks outside the proxy).
- **Kill Switch Behavior:** When user enables **Require Proxy/VPN Tunnel**, `NetworkTunnelMonitor` checks active `ConnectivityManager` (`NetworkCapabilities.TRANSPORT_VPN`) or local SOCKS socket reachability before allowing external loads, failing closed with a clear blocked banner if the tunnel disconnects.

---

## 6. Live Privacy Inspector Specification

Replaces desktop `octa://privacy` with an always-accessible Compose sheet/screen backed strictly by runtime state:

- **Tracker & Script Blocking:** Live count + domain log grouped by `Advertising`, `Analytics`, `Social`, `Cryptominer`, and `Fingerprinter` from `ContentBlocking.Delegate.onContentBlocked`.
- **Link & Cookie Protection:** Exact count of stripped tracking query parameters (`UrlSanitizer`) and active cookie isolation policy (`Total Cookie Protection`).
- **Transport & DNS Status:** Current `HTTPS-Only` status, active **DNS-over-HTTPS** resolver URL (or warning if set to system DNS), **WebRTC Leak Lock** state, and live **VPN / SOCKS5 Tunnel** indicator.
- **Site Permissions:** Per-origin overrides stored in encrypted Room (`Allow` / `Deny` / `Ask`) with one-tap revocation.
- **Explicit Limitation Disclosure:** Clearly states in-UI that a browser cannot hide the user's IP address without an external VPN/Tor tunnel and that sophisticated behavioral/network fingerprinting cannot be eliminated 100% by browser settings alone.

---

## 7. Performance & Memory Architecture (4–6 GB RAM Mobile Devices)

1. **Lazy Tab Activation:** Restored/background tabs remain metadata-only (`TabRecord` in state) until selected; `GeckoSession` is only opened for the foreground tab and recently active tabs.
2. **Inactive Tab Suspension:** Background sessions call `session.setActive(false)` immediately on tab switch, and non-active sessions beyond a configurable idle threshold (or N > 5 background tabs) are closed cleanly while keeping `(url, title, sessionState)` in encrypted memory/DB so switching back reloads seamlessly (`session.restoreState`).
3. **Android Memory Pressure Response (`ComponentCallbacks2`):** On `TRIM_MEMORY_RUNNING_LOW` or `TRIM_MEMORY_UI_HIDDEN`, clears bitmap tab previews and suspends background sessions immediately.
4. **Split ABI Packaging:** Build per-ABI (`arm64-v8a` APK / Android App Bundle) so end users download only one native `GeckoView` architecture (~25–40 MB) instead of fat universal APKs.

---

## 8. Phased Implementation Plan

| Phase | Milestone | Key Deliverables & Verification |
| :--- | :--- | :--- |
| **M1** | **Android Shell & `GeckoView` Core** | Gradle Kotlin + Compose project, bottom OmniBar (one-handed ergonomic layout + `IME_FLAG_NO_PERSONALIZED_LEARNING`), `GeckoRuntime`, multi-tab `TabSessionManager`, and search provider routing (`DuckDuckGo`, `Brave`, `Startpage`). |
| **M2** | **Tracking, Cookie, DoH & HTTPS-Only Engine** | `STRICT` ETP + Total Cookie Protection, DoH resolver selector, `HTTPS-Only` interstitial, WebRTC IP lock, `Sec-GPC`, and `UrlSanitizer` stripping tracking parameters (verified by JVM unit tests + local HTTP test server). |
| **M3** | **Encrypted Storage, Burn Mode & OS Hardening** | Room + SQLCipher + Android Keystore integration, `allowBackup=false`, `FLAG_SECURE`, one-tap `BurnShredder`, zero-trust `PermissionCoordinator`, and `intent://` external-app confirmation sheet. |
| **M4** | **Live Privacy Inspector, Proxy/VPN & Memory Tuning** | Real-time `PrivacyInspectorScreen` backed by `ContentBlocking.Delegate`, SOCKS5/Orbot remote DNS + VPN Kill Switch check, tab hibernation (`setActive(false)` + state restore), and `onTrimMemory`. |
| **M5** | **Security Audit & Signed Release APK** | Manifest/permission audit (zero unused permissions, zero telemetry dependencies), automated Compose UI + Espresso integration suite, and reproducible signed `arm64-v8a` release APK (`<= 45 MB` target). |

---

## 9. Shared Assets Reusable From Desktop OCTA
- Categorized tracker host patterns from [privacyRules.ts](file:///C:/Users/placement/.gemini/antigravity/scratch/OCTA/apps/desktop/electron/privacy/privacyRules.ts)
- Search provider URL templates & privacy disclosures from [packages/shared-config/src/index.ts](file:///C:/Users/placement/.gemini/antigravity/scratch/OCTA/packages/shared-config/src/index.ts)
- Honest telemetry principles and clear limitation disclosures from [PRIVACY.md](file:///C:/Users/placement/.gemini/antigravity/scratch/OCTA/docs/PRIVACY.md) and [SECURITY.md](file:///C:/Users/placement/.gemini/antigravity/scratch/OCTA/docs/SECURITY.md)
