import React, { useState } from 'react';
import { CheckCircle2, Cookie, Cpu, Mic, RefreshCw, Shield, Trash2 } from 'lucide-react';
import type {
  AICoreHealth,
  AIMode,
  AppSettings,
  ClearDataOptions,
  CookiePolicy,
  DohProviderId,
  PermissionKey,
  PermissionPolicy,
  SearchProviderId,
  SitePermissionOverride,
  ThemeMode,
  VoiceConfiguration,
  VoicePipelineStatus
} from '@octa/shared-types';
import { DOH_PROVIDERS, SEARCH_PROVIDERS } from '@octa/shared-config';

interface SettingsPageProps {
  settings: AppSettings;
  aiCore: AICoreHealth;
  sitePermissions: SitePermissionOverride[];
  voiceConfig: VoiceConfiguration;
  voiceStatus: VoicePipelineStatus;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onSetCloudApiKey: (apiKey: string | null) => Promise<void>;
  onRefreshAICore: (checkOllama: boolean) => Promise<void>;
  onClearBrowsingData: (options?: Partial<ClearDataOptions>) => Promise<void>;
  onRemoveSitePermission: (origin: string, permission: PermissionKey) => Promise<void>;
  onHibernateInactive: () => Promise<number>;
  onSaveVoiceConfig: (patch: Partial<VoiceConfiguration>) => Promise<void>;
  onRefreshVoiceStatus: () => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  aiCore,
  sitePermissions,
  voiceConfig,
  voiceStatus,
  onUpdateSettings,
  onSetCloudApiKey,
  onRefreshAICore,
  onClearBrowsingData,
  onRemoveSitePermission,
  onHibernateInactive,
  onSaveVoiceConfig,
  onRefreshVoiceStatus
}) => {
  const [checkingOllama, setCheckingOllama] = useState(false);
  const [clearedBanner, setClearedBanner] = useState(false);
  const [cloudKeyDraft, setCloudKeyDraft] = useState('');

  const handleCheckOllama = async () => {
    setCheckingOllama(true);
    try {
      await onRefreshAICore(true);
    } finally {
      setCheckingOllama(false);
    }
  };

  const handleClearData = async () => {
    await onClearBrowsingData({
      cache: true,
      cookiesAndStorage: true,
      history: true,
      sitePermissions: false,
      telemetry: true
    });
    setClearedBanner(true);
    window.setTimeout(() => setClearedBanner(false), 3000);
  };

  const updatePermission = (key: PermissionKey, value: PermissionPolicy) => {
    void onUpdateSettings({
      permissions: {
        ...settings.permissions,
        [key]: value
      }
    });
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-octa-bg px-6 py-8">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold text-octa-text">OCTA Settings</h1>
          <p className="mt-1 text-sm text-octa-muted">
            Configure browser appearance, search provider, cookie controls, website permissions, and
            AI Core mode. All preferences persist locally in SQLite.
          </p>
        </div>

        {/* Appearance & Search */}
        <section className="rounded-xl border border-octa-border bg-octa-surface p-5">
          <h2 className="text-sm font-semibold text-octa-text">General & Search</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="theme-select">
                Theme
              </label>
              <select
                id="theme-select"
                value={settings.theme}
                onChange={(e) => void onUpdateSettings({ theme: e.target.value as ThemeMode })}
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-xs text-octa-text focus:border-octa-accent focus:outline-none"
              >
                <option value="obsidian">Obsidian Dark (Default)</option>
                <option value="daylight">Daylight Light</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="search-select">
                Default Search Provider
              </label>
              <select
                id="search-select"
                value={settings.searchProvider}
                onChange={(e) =>
                  void onUpdateSettings({ searchProvider: e.target.value as SearchProviderId })
                }
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-xs text-octa-text focus:border-octa-accent focus:outline-none"
              >
                {Object.values(SEARCH_PROVIDERS).map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-octa-muted">
                {SEARCH_PROVIDERS[settings.searchProvider]?.privacyNote}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="hibernate-select">
                Auto-Hibernate Inactive Tabs (RAM Saver)
              </label>
              <select
                id="hibernate-select"
                value={settings.autoHibernateMinutes}
                onChange={(e) =>
                  void onUpdateSettings({ autoHibernateMinutes: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-xs text-octa-text focus:border-octa-accent focus:outline-none"
              >
                <option value={5}>After 5 minutes idle</option>
                <option value={10}>After 10 minutes idle (Recommended)</option>
                <option value={30}>After 30 minutes idle</option>
                <option value={0}>Disabled</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => void onHibernateInactive()}
                className="w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-xs font-medium text-octa-text hover:border-octa-teal"
              >
                Hibernate Inactive Tabs Now
              </button>
            </div>
          </div>
        </section>

        {/* Privacy, Cookies & Permissions */}
        <section className="rounded-xl border border-octa-border bg-octa-surface p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-octa-teal" />
              <h2 className="text-sm font-semibold text-octa-text">
                Privacy, Cookies & Website Permissions
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void handleClearData()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-danger/70 hover:text-octa-danger"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Browsing Data</span>
            </button>
          </div>

          {clearedBanner && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-octa-teal/40 bg-octa-teal/10 px-3 py-2 text-xs text-octa-teal">
              <CheckCircle2 className="h-4 w-4" />
              <span>Session cache, cookies, storage, and local history have been cleared.</span>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-octa-border bg-octa-bg px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Cookie className="h-4 w-4 text-octa-accent" />
                <div>
                  <div className="text-xs font-medium text-octa-text">Cookie Controls</div>
                  <div className="text-[11px] text-octa-muted">
                    Enforced on Cookie / Set-Cookie headers inside persist:octa-web.
                  </div>
                </div>
              </div>
              <select
                aria-label="Cookie control policy"
                value={settings.cookiePolicy}
                onChange={(e) =>
                  void onUpdateSettings({ cookiePolicy: e.target.value as CookiePolicy })
                }
                className="rounded border border-octa-border bg-octa-surface px-2.5 py-1.5 text-xs text-octa-text"
              >
                <option value="block_third_party">Block Third-Party Cookies (Recommended)</option>
                <option value="block_all">Block All Cookies</option>
                <option value="allow_all">Allow All Cookies</option>
              </select>
            </div>

            <label className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-octa-text">Tracker Request Guard</div>
                <div className="text-[11px] text-octa-muted">
                  Blocks known third-party advertising, analytics, social, and replay trackers.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.trackerGuardEnabled}
                onChange={(e) => void onUpdateSettings({ trackerGuardEnabled: e.target.checked })}
                className="h-4 w-4 accent-octa-accent"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-octa-text">
                  Send DNT & Global Privacy Control
                </div>
                <div className="text-[11px] text-octa-muted">
                  Appends DNT: 1 and Sec-GPC: 1 headers to outgoing website requests.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.sendDoNotTrack}
                onChange={(e) => void onUpdateSettings({ sendDoNotTrack: e.target.checked })}
                className="h-4 w-4 accent-octa-accent"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-octa-text">HTTPS-Only Mode</div>
                <div className="text-[11px] text-octa-muted">
                  Automatically upgrades public plaintext http:// navigations to HTTPS (exempting
                  localhost/127.0.0.1).
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.httpsOnlyMode}
                onChange={(e) => void onUpdateSettings({ httpsOnlyMode: e.target.checked })}
                className="h-4 w-4 accent-octa-accent"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-octa-border bg-octa-bg px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-octa-text">
                  DNS-over-HTTPS (Encrypted DNS)
                </div>
                <div className="text-[11px] text-octa-muted">
                  {DOH_PROVIDERS[settings.dohProvider]?.note}
                </div>
              </div>
              <select
                aria-label="DNS-over-HTTPS provider"
                value={settings.dohProvider}
                onChange={(e) =>
                  void onUpdateSettings({ dohProvider: e.target.value as DohProviderId })
                }
                className="rounded border border-octa-border bg-octa-surface px-2.5 py-1.5 text-xs text-octa-text"
              >
                {Object.values(DOH_PROVIDERS).map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-octa-text">
                  WebRTC IP Leak Lock
                </div>
                <div className="text-[11px] text-octa-muted">
                  Enforces disable_non_proxied_udp on persist:octa-web to prevent local LAN IP leaks.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.webrtcIpLock}
                onChange={(e) => void onUpdateSettings({ webrtcIpLock: e.target.checked })}
                className="h-4 w-4 accent-octa-accent"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-octa-text">Save Local Browsing History</div>
                <div className="text-[11px] text-octa-muted">
                  When disabled, OCTA stops recording new visited URLs in local SQLite.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.saveBrowsingHistory}
                onChange={(e) => void onUpdateSettings({ saveBrowsingHistory: e.target.checked })}
                className="h-4 w-4 accent-octa-accent"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-octa-text">Save Local Search History</div>
                <div className="text-[11px] text-octa-muted">
                  When disabled, AI Search queries are never stored in local SQLite.
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.saveSearchHistory}
                onChange={(e) => void onUpdateSettings({ saveSearchHistory: e.target.checked })}
                className="h-4 w-4 accent-octa-accent"
              />
            </label>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(
              [
                ['geolocation', 'Geolocation'],
                ['notifications', 'Notifications'],
                ['media', 'Camera & Microphone'],
                ['midi', 'MIDI Devices'],
                ['clipboardRead', 'Clipboard Read']
              ] as const
            ).map(([key, label]) => (
              <div
                key={key}
                className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3 py-2"
              >
                <span className="text-xs text-octa-text">{label}</span>
                <select
                  aria-label={`${label} policy`}
                  value={settings.permissions[key]}
                  onChange={(e) => updatePermission(key, e.target.value as PermissionPolicy)}
                  className="rounded border border-octa-border bg-octa-surface px-2 py-1 text-xs text-octa-text"
                >
                  <option value="ask">Ask (Prompt)</option>
                  <option value="deny">Deny</option>
                  <option value="allow">Allow</option>
                </select>
              </div>
            ))}
          </div>

          {sitePermissions.length > 0 && (
            <div className="mt-4 rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="mb-2 text-xs font-medium text-octa-text">
                Saved Site Permission Overrides ({sitePermissions.length})
              </div>
              <div className="flex flex-col gap-1.5">
                {sitePermissions.map((sp) => (
                  <div
                    key={`${sp.origin}:${sp.permission}`}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="truncate font-mono text-octa-muted">
                      {sp.origin} · {sp.permission} ({sp.decision})
                    </span>
                    <button
                      type="button"
                      onClick={() => void onRemoveSitePermission(sp.origin, sp.permission)}
                      className="text-octa-accent hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* AI Core & Provider Freedom */}
        <section className="rounded-xl border border-octa-border bg-octa-surface p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-octa-accent" />
              <h2 className="text-sm font-semibold text-octa-text">AI Core & Local Inference</h2>
            </div>
            <button
              type="button"
              onClick={() => void handleCheckOllama()}
              disabled={checkingOllama}
              className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-accent/60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingOllama ? 'animate-spin' : ''}`} />
              <span>Probe AI Core & Ollama</span>
            </button>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="ai-mode-select">
                AI Operating Mode
              </label>
              <select
                id="ai-mode-select"
                value={settings.aiMode}
                onChange={(e) => void onUpdateSettings({ aiMode: e.target.value as AIMode })}
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-xs text-octa-text focus:border-octa-accent focus:outline-none"
              >
                <option value="local">Local Mode (Ollama on 127.0.0.1)</option>
                <option value="offline">Offline Mode (No AI or Web Retrieval)</option>
                <option value="hybrid">Hybrid Mode (Explicit Authorization Required)</option>
                <option value="cloud">Cloud Mode (Explicit Authorization Required)</option>
              </select>
              <p className="mt-1.5 text-[11px] text-octa-muted">
                OCTA never silently switches from Local Mode to Cloud Mode.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="ollama-url">
                Local Ollama Endpoint
              </label>
              <input
                id="ollama-url"
                type="text"
                value={settings.ollamaEndpoint}
                onChange={(e) => void onUpdateSettings({ ollamaEndpoint: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 font-mono text-xs text-octa-text focus:border-octa-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="local-model">
                Preferred Local Ollama Model
              </label>
              <input
                id="local-model"
                type="text"
                value={settings.preferredLocalModel}
                onChange={(e) => void onUpdateSettings({ preferredLocalModel: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 font-mono text-xs text-octa-text focus:border-octa-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="cloud-endpoint">
                Optional Cloud Endpoint (OpenAI-Compatible HTTPS)
              </label>
              <input
                id="cloud-endpoint"
                type="text"
                value={settings.cloudEndpoint}
                onChange={(e) => void onUpdateSettings({ cloudEndpoint: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 font-mono text-xs text-octa-text focus:border-octa-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="cloud-model">
                Cloud Model Name
              </label>
              <input
                id="cloud-model"
                type="text"
                value={settings.cloudModel}
                onChange={(e) => void onUpdateSettings({ cloudModel: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 font-mono text-xs text-octa-text focus:border-octa-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="cloud-api-key">
                Cloud API Key ({settings.hasCloudApiKey ? 'Stored in Main Process' : 'Not Set'})
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="cloud-api-key"
                  type="password"
                  value={cloudKeyDraft}
                  onChange={(e) => setCloudKeyDraft(e.target.value)}
                  placeholder={settings.hasCloudApiKey ? '••••••••••••' : 'Paste API key...'}
                  className="min-w-0 flex-1 rounded-lg border border-octa-border bg-octa-bg px-3 py-2 font-mono text-xs text-octa-text focus:border-octa-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    void onSetCloudApiKey(cloudKeyDraft);
                    setCloudKeyDraft('');
                  }}
                  className="rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-accent"
                >
                  Save
                </button>
                {settings.hasCloudApiKey && (
                  <button
                    type="button"
                    onClick={() => void onSetCloudApiKey(null)}
                    className="rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs text-octa-danger hover:border-octa-danger"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-octa-border bg-octa-bg p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-octa-muted">
                FastAPI Core ({aiCore.bindHost}:{aiCore.port}):
              </span>
              <span
                className={`font-mono font-medium ${
                  aiCore.reachable ? 'text-octa-teal' : 'text-octa-warning'
                }`}
              >
                {aiCore.reachable
                  ? `ONLINE · Auth: ${aiCore.authenticated ? 'X-OCTA-Token OK' : 'Pending'}`
                  : `OFFLINE${aiCore.error ? ` (${aiCore.error})` : ''}`}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-octa-muted">Ollama Local Server:</span>
              <span className="font-mono text-octa-text">
                {aiCore.ollamaReachable
                  ? `Reachable (${aiCore.ollamaModels.length} models installed)`
                  : 'Not detected (browser remains fully functional)'}
              </span>
            </div>
          </div>
        </section>

        {/* Free Local Voice Pipeline */}
        <section className="rounded-xl border border-octa-border bg-octa-surface p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Mic className="h-4 w-4 text-octa-teal" />
              <h2 className="text-sm font-semibold text-octa-text">
                Local Voice Pipeline (whisper.cpp · Piper TTS · VAD)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void onRefreshVoiceStatus()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-teal/60"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Probe Local Voice</span>
            </button>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="piper-voice-id">
                Piper Voice Model
              </label>
              <input
                id="piper-voice-id"
                type="text"
                value={voiceConfig.ttsVoice}
                onChange={(e) => void onSaveVoiceConfig({ ttsVoice: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 font-mono text-xs text-octa-text"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-octa-muted" htmlFor="vad-silence-ms">
                VAD Silence Timeout (ms)
              </label>
              <input
                id="vad-silence-ms"
                type="number"
                min={300}
                max={5000}
                step={100}
                value={voiceConfig.silenceMs}
                onChange={(e) =>
                  void onSaveVoiceConfig({ silenceMs: Math.max(300, Number(e.target.value) || 1200) })
                }
                className="mt-1.5 w-full rounded-lg border border-octa-border bg-octa-bg px-3 py-2 font-mono text-xs text-octa-text"
              />
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-octa-border bg-octa-bg p-3 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-octa-muted">Speech-to-Text (whisper.cpp):</span>
              <span className={`font-mono ${voiceStatus.sttAvailable ? 'text-octa-teal' : 'text-octa-warning'}`}>
                {voiceStatus.sttAvailable ? 'READY' : voiceStatus.sttEngine}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-octa-muted">Text-to-Speech (Piper TTS):</span>
              <span className={`font-mono ${voiceStatus.ttsAvailable ? 'text-octa-teal' : 'text-octa-warning'}`}>
                {voiceStatus.ttsAvailable ? 'READY' : voiceStatus.ttsEngine}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-octa-muted">Voice Activity Detection:</span>
              <span className="font-mono text-octa-text">{voiceStatus.vadMode}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
