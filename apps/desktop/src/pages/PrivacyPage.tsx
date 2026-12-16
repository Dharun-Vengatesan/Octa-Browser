import React, { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cookie,
  Cpu,
  Globe,
  Lock,
  Search,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import type {
  AICoreHealth,
  ClearDataOptions,
  PermissionKey,
  PrivacyRuntimeSnapshot
} from '@octa/shared-types';
import { DEFAULT_CLEAR_DATA_OPTIONS, SEARCH_PROVIDERS } from '@octa/shared-config';

interface PrivacyPageProps {
  privacy: PrivacyRuntimeSnapshot;
  aiCore: AICoreHealth;
  onRefresh: () => Promise<void>;
  onClearData: (options?: Partial<ClearDataOptions>) => Promise<void>;
  onRemoveSitePermission: (origin: string, permission: PermissionKey) => Promise<void>;
}

const PERMISSION_DISPLAY: Record<PermissionKey, string> = {
  geolocation: 'Geolocation',
  notifications: 'Notifications',
  media: 'Camera & Mic',
  midi: 'MIDI Devices',
  clipboardRead: 'Clipboard Read'
};

export const PrivacyPage: React.FC<PrivacyPageProps> = ({
  privacy,
  aiCore,
  onRefresh,
  onClearData,
  onRemoveSitePermission
}) => {
  const [requestFilter, setRequestFilter] = useState<'all' | 'blocked' | 'allowed' | 'cookies'>(
    'all'
  );
  const [clearOpts, setClearOpts] = useState<ClearDataOptions>(DEFAULT_CLEAR_DATA_OPTIONS);
  const [clearedNotice, setClearedNotice] = useState(false);

  const provider = SEARCH_PROVIDERS[privacy.searchProvider] ?? SEARCH_PROVIDERS.duckduckgo;

  const filteredRequests = useMemo(() => {
    switch (requestFilter) {
      case 'blocked':
        return privacy.recentRequests.filter((r) => r.action === 'blocked');
      case 'allowed':
        return privacy.recentRequests.filter((r) => r.action === 'allowed');
      case 'cookies':
        return privacy.recentRequests.filter((r) => r.cookieStripped);
      default:
        return privacy.recentRequests;
    }
  }, [privacy.recentRequests, requestFilter]);

  const handleGranularClear = async () => {
    await onClearData(clearOpts);
    setClearedNotice(true);
    window.setTimeout(() => setClearedNotice(false), 3000);
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-octa-bg px-6 py-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-octa-text">Privacy Inspector</h1>
            <p className="mt-1 text-sm text-octa-muted">
              Transparent runtime telemetry from Electron session{' '}
              <code className="font-mono text-octa-text">{privacy.sessionPartition}</code> and the
              local AI Core. Zero simulated counts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="rounded-lg border border-octa-border bg-octa-surface px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-accent"
          >
            Refresh Telemetry
          </button>
        </div>

        {/* Summary Posture Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="flex items-center justify-between text-xs text-octa-muted">
              <span>AI Processing</span>
              <Cpu className="h-4 w-4 text-octa-accent" />
            </div>
            <div className="mt-2 font-mono text-sm font-semibold text-octa-text">
              {privacy.aiProviderName}
            </div>
            <div className="mt-1 text-[11px] text-octa-muted">
              Location: <strong className="text-octa-text">{privacy.processingLocation}</strong> ·
              Core: {aiCore.reachable ? '127.0.0.1 OK' : 'Offline'}
            </div>
          </div>

          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="flex items-center justify-between text-xs text-octa-muted">
              <span>Page Content to AI</span>
              <Lock className="h-4 w-4 text-octa-teal" />
            </div>
            <div className="mt-2 font-mono text-base font-semibold text-octa-teal">
              {privacy.webpageContentSharedWithAI
                ? `AUTHORIZED (${privacy.aiSharedOrigins.length})`
                : 'NONE SHARED'}
            </div>
            <div className="mt-1 text-[11px] text-octa-muted">
              {privacy.webpageContentSharedWithAI
                ? `Explicitly shared: ${privacy.aiSharedOrigins.join(', ')}`
                : `Search provider: ${provider.name}`}
            </div>
          </div>

          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="flex items-center justify-between text-xs text-octa-muted">
              <span>Cookie Controls</span>
              <Cookie className="h-4 w-4 text-octa-accent" />
            </div>
            <div className="mt-2 font-mono text-base font-semibold text-octa-text">
              {privacy.cookiesStrippedCount} stripped
            </div>
            <div className="mt-1 text-[11px] text-octa-muted">
              Policy: <span className="font-mono">{privacy.cookiePolicy}</span>
            </div>
          </div>

          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="flex items-center justify-between text-xs text-octa-muted">
              <span>Requests Monitored</span>
              <ShieldCheck className="h-4 w-4 text-octa-teal" />
            </div>
            <div className="mt-2 font-mono text-base font-semibold text-octa-text">
              {privacy.blockedRequestsCount} blocked / {privacy.allowedRequestsCount} allowed
            </div>
            <div className="mt-1 text-[11px] text-octa-muted">
              Tracker Guard: {privacy.trackerGuardEnabled ? 'Enabled' : 'Disabled'} · Params
              stripped: {privacy.strippedParamsCount}
            </div>
          </div>
        </div>

        {/* Active Security Defense & HTTP Header Audit */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                Active Security Defense Alerts ({privacy.recentSecurityAlerts.length})
              </h2>
              <span className="font-mono text-[11px] text-octa-warning">
                Blocked Downloads: {privacy.blockedDownloadsCount}
              </span>
            </div>
            {privacy.recentSecurityAlerts.length === 0 ? (
              <p className="text-xs text-octa-muted">
                No smuggling, cryptominer, or dangerous download events intercepted yet.
              </p>
            ) : (
              <div className="flex max-h-44 flex-col gap-1.5 overflow-y-auto text-xs">
                {privacy.recentSecurityAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="rounded-lg border border-octa-border bg-octa-bg px-3 py-2"
                  >
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span
                        className={`uppercase font-semibold ${
                          alert.severity === 'high'
                            ? 'text-octa-danger'
                            : alert.severity === 'medium'
                              ? 'text-octa-warning'
                              : 'text-octa-accent'
                        }`}
                      >
                        [{alert.category}] {alert.target}
                      </span>
                      <span className="text-octa-muted">
                        {new Date(alert.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-octa-text">{alert.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                HTTP Security Headers Audit
              </h2>
              <span className="font-mono text-[10px] text-octa-muted">
                {privacy.latestHeaderAudit
                  ? privacy.latestHeaderAudit.isHttps
                    ? 'HTTPS'
                    : 'HTTP'
                  : 'No Remote Page'}
              </span>
            </div>
            {!privacy.latestHeaderAudit ? (
              <p className="text-xs text-octa-muted">
                Navigate to a website to inspect real HTTP security headers returned by the server.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="truncate font-mono text-[11px] text-octa-text">
                  {privacy.latestHeaderAudit.url}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['Content-Security-Policy', privacy.latestHeaderAudit.csp],
                      ['Strict-Transport-Security', privacy.latestHeaderAudit.hsts],
                      ['X-Frame-Options', privacy.latestHeaderAudit.xFrameOptions],
                      ['X-Content-Type-Options', privacy.latestHeaderAudit.xContentTypeOptions],
                      ['Referrer-Policy', privacy.latestHeaderAudit.referrerPolicy],
                      ['Permissions-Policy', privacy.latestHeaderAudit.permissionsPolicy]
                    ] as const
                  ).map(([label, present]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between rounded border border-octa-border bg-octa-bg px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate text-octa-muted">{label}</span>
                      <span
                        className={`font-mono font-semibold ${
                          present ? 'text-octa-teal' : 'text-octa-warning'
                        }`}
                      >
                        {present ? 'Present' : 'Missing'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Search Disclosure + Active Permissions + Site Overrides */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                Active Website Permissions
              </h2>
              <Search className="h-4 w-4 text-octa-accent" />
            </div>
            <p className="mb-3 text-[11px] text-octa-muted">
              Default permission policies currently enforced by Electron{' '}
              <code className="text-octa-text">persist:octa-web</code>:
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {privacy.activeOriginPermissions.map((item) => (
                <div
                  key={item.permission}
                  className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs"
                >
                  <span className="text-octa-text">{PERMISSION_DISPLAY[item.permission]}</span>
                  <span
                    className={`font-mono text-[11px] uppercase ${
                      item.effective === 'allow'
                        ? 'text-octa-warning'
                        : item.effective === 'deny'
                          ? 'text-octa-teal'
                          : 'text-octa-accent'
                    }`}
                  >
                    {item.effective}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                Per-Site Permission Overrides ({privacy.sitePermissions.length})
              </h2>
              <Lock className="h-4 w-4 text-octa-accent" />
            </div>
            {privacy.sitePermissions.length === 0 ? (
              <p className="text-xs text-octa-muted">
                No per-site permission overrides stored in SQLite yet.
              </p>
            ) : (
              <div className="flex max-h-44 flex-col gap-1.5 overflow-y-auto">
                {privacy.sitePermissions.map((sp) => (
                  <div
                    key={`${sp.origin}:${sp.permission}`}
                    className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="truncate font-mono text-octa-text">{sp.origin}</span>
                      <span className="ml-2 text-octa-muted">
                        ({PERMISSION_DISPLAY[sp.permission]})
                      </span>
                    </div>
                    <div className="ml-2 flex items-center gap-2">
                      <span
                        className={`font-mono uppercase ${
                          sp.decision === 'allow' ? 'text-octa-warning' : 'text-octa-teal'
                        }`}
                      >
                        {sp.decision}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onRemoveSitePermission(sp.origin, sp.permission)}
                        className="text-[11px] text-octa-muted hover:text-octa-danger"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* External Services Receiving Information + Permission Event Log */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                External Services Contacted / Blocked ({privacy.externalServices.length})
              </h2>
              <Globe className="h-4 w-4 text-octa-accent" />
            </div>
            {privacy.externalServices.length === 0 ? (
              <p className="text-xs text-octa-muted">
                No external web requests observed in the current session yet.
              </p>
            ) : (
              <div className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
                {privacy.externalServices.map((svc) => (
                  <div
                    key={svc.hostname}
                    className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-mono text-octa-text">{svc.hostname}</span>
                      <span className="rounded bg-octa-surface px-1.5 py-0.5 font-mono text-[10px] uppercase text-octa-muted">
                        {svc.category}
                      </span>
                    </div>
                    <div className="ml-2 shrink-0 font-mono text-[11px] text-octa-muted">
                      <span className="text-octa-teal">{svc.allowedCount} ok</span>
                      {svc.blockedCount > 0 && (
                        <span className="ml-2 text-octa-danger">{svc.blockedCount} blk</span>
                      )}
                      {svc.cookiesStrippedCount > 0 && (
                        <span className="ml-2 text-octa-warning">
                          {svc.cookiesStrippedCount} ck
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                Permission Decision Log ({privacy.recentPermissionEvents.length})
              </h2>
              <Lock className="h-4 w-4 text-octa-teal" />
            </div>
            {privacy.recentPermissionEvents.length === 0 ? (
              <p className="text-xs text-octa-muted">
                No website permission requests recorded in this session.
              </p>
            ) : (
              <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto text-xs">
                {privacy.recentPermissionEvents.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5"
                  >
                    <span className="truncate font-mono text-octa-text">
                      {ev.origin} · {ev.permission}
                    </span>
                    <span
                      className={`ml-2 shrink-0 font-mono text-[11px] uppercase ${
                        ev.decision === 'allowed' ? 'text-octa-warning' : 'text-octa-teal'
                      }`}
                    >
                      {ev.decision} ({ev.source})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Live Request Monitor */}
        <section className="rounded-xl border border-octa-border bg-octa-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-octa-teal" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                Live Request Monitor (Last {filteredRequests.length})
              </h2>
            </div>

            <div className="flex items-center gap-1">
              {(
                [
                  ['all', 'All'],
                  ['blocked', 'Blocked'],
                  ['allowed', 'Allowed'],
                  ['cookies', 'Cookies Stripped']
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRequestFilter(key)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    requestFilter === key
                      ? 'bg-octa-accent text-slate-950'
                      : 'border border-octa-border bg-octa-bg text-octa-muted hover:text-octa-text'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <p className="text-xs text-octa-muted">No matching requests recorded yet.</p>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-octa-border bg-octa-bg">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-octa-border bg-octa-surface text-[11px] text-octa-muted">
                  <tr>
                    <th className="px-3 py-2">Host</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Scope</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-octa-border font-mono text-[11px]">
                  {filteredRequests.map((req) => (
                    <tr key={req.id}>
                      <td className="max-w-[220px] truncate px-3 py-1.5 text-octa-text">
                        {req.hostname}
                      </td>
                      <td className="px-3 py-1.5 text-octa-muted">{req.resourceType}</td>
                      <td className="px-3 py-1.5 text-octa-muted">
                        {req.thirdParty ? '3rd-party' : '1st-party'}
                      </td>
                      <td
                        className={`px-3 py-1.5 uppercase ${
                          req.action === 'blocked' ? 'text-octa-danger' : 'text-octa-teal'
                        }`}
                      >
                        {req.action}
                      </td>
                      <td className="px-3 py-1.5 text-octa-muted">
                        {req.reason ?? (req.cookieStripped ? 'Cookie stripped' : '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Granular Local Data Deletion */}
        <section className="rounded-xl border border-octa-border bg-octa-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                Granular Local Data Deletion
              </h2>
              <p className="mt-1 text-xs text-octa-muted">
                Choose exactly which local browser and telemetry data to delete.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleGranularClear()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-octa-danger/60 bg-octa-danger/15 px-3 py-1.5 text-xs font-medium text-octa-danger hover:bg-octa-danger/25"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Selected Data</span>
            </button>
          </div>

          {clearedNotice && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-octa-teal/40 bg-octa-teal/10 px-3 py-2 text-xs text-octa-teal">
              <CheckCircle2 className="h-4 w-4" />
              <span>Selected local data has been deleted.</span>
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {(
              [
                ['cache', 'HTTP Cache'],
                ['cookiesAndStorage', 'Cookies & Site Storage'],
                ['history', 'Local History'],
                ['searchHistory', 'Search History'],
                ['sitePermissions', 'Site Permissions'],
                ['telemetry', 'Session Telemetry']
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-xs text-octa-text"
              >
                <input
                  type="checkbox"
                  checked={clearOpts[key]}
                  onChange={(e) =>
                    setClearOpts((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 accent-octa-accent"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
