import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app, BrowserWindow, session, webContents, type Session } from 'electron';
import type {
  AppSettings,
  ClearDataOptions,
  DownloadEntry,
  ExternalServiceSummary,
  PendingPermissionPrompt,
  PermissionEvent,
  PermissionKey,
  PermissionPolicy,
  PrivacyRuntimeSnapshot,
  RequestLogEntry,
  SecurityDefenseAlert,
  SecurityHeaderAudit
} from '@octa/shared-types';
import { DOH_PROVIDERS, SEARCH_PROVIDERS } from '@octa/shared-config';
import { IPC_CHANNELS } from '../ipc/channels';
import type { LocalDatabase } from '../storage/LocalDatabase';
import {
  assessDownloadRisk,
  auditSecurityHeaders,
  classifyTrackerHost,
  isThirdPartyRequest,
  mapElectronPermission,
  shouldStripCookies,
  stripHeaderCaseInsensitive,
  stripTrackingUrlParams,
  upgradeHttpToHttps
} from './privacyRules';

export const WEB_SESSION_PARTITION = 'persist:octa-web';

const ALL_PERMISSION_KEYS: PermissionKey[] = [
  'geolocation',
  'notifications',
  'media',
  'midi',
  'clipboardRead'
];

interface PendingPromptResolver {
  prompt: PendingPermissionPrompt;
  resolve: (allowed: boolean) => void;
  timeoutHandle: NodeJS.Timeout;
}

export class PrivacyGuard {
  public readonly webSession: Session;
  private readonly db: LocalDatabase;
  private readonly mainWindow: BrowserWindow;
  private readonly getTabInfoForWebContents: (
    wcId: number
  ) => { tabId: string; url: string } | null;
  private readonly getActiveTabUrl: () => string | null;

  private settings: AppSettings;
  private blockedRequestsCount = 0;
  private allowedRequestsCount = 0;
  private cookiesStrippedCount = 0;
  private strippedParamsCount = 0;
  private blockedDownloadsCount = 0;
  private recentBlockedDomains: string[] = [];
  private recentRequests: RequestLogEntry[] = [];
  private recentSecurityAlerts: SecurityDefenseAlert[] = [];
  private latestHeaderAudit: SecurityHeaderAudit | null = null;
  private externalServicesMap = new Map<string, ExternalServiceSummary>();
  private recentPermissionEvents: PermissionEvent[] = [];
  private aiSharedOrigins = new Set<string>();
  private pendingPrompts = new Map<string, PendingPromptResolver>();

  constructor(deps: {
    initialSettings: AppSettings;
    isDev: boolean;
    db: LocalDatabase;
    mainWindow: BrowserWindow;
    getTabInfoForWebContents: (wcId: number) => { tabId: string; url: string } | null;
    getActiveTabUrl: () => string | null;
  }) {
    this.settings = deps.initialSettings;
    this.db = deps.db;
    this.mainWindow = deps.mainWindow;
    this.getTabInfoForWebContents = deps.getTabInfoForWebContents;
    this.getActiveTabUrl = deps.getActiveTabUrl;
    this.webSession = session.fromPartition(WEB_SESSION_PARTITION);

    this.configureShellCsp(deps.isDev);
    this.applyNetworkHardening(deps.initialSettings);
    app.on('web-contents-created', (_ev, wc) => {
      if (!wc.isDestroyed() && wc.session === this.webSession) {
        wc.setWebRTCIPHandlingPolicy(
          this.settings.webrtcIpLock ? 'disable_non_proxied_udp' : 'default'
        );
      }
    });
    this.configureWebSessionPermissions();
    this.configureWebSessionRequests();
    this.configureDownloads();
  }

  updateSettings(next: AppSettings): void {
    this.settings = next;
    this.applyNetworkHardening(next);
  }

  private applyNetworkHardening(settings: AppSettings): void {
    const webrtcPolicy = settings.webrtcIpLock ? 'disable_non_proxied_udp' : 'default';
    try {
      for (const wc of webContents.getAllWebContents()) {
        if (!wc.isDestroyed() && wc.session === this.webSession) {
          wc.setWebRTCIPHandlingPolicy(webrtcPolicy);
        }
      }
    } catch {
      // Ignore if webContents enumeration is unavailable in headless/test harness.
    }

    try {
      const doh = DOH_PROVIDERS[settings.dohProvider] ?? DOH_PROVIDERS.system;
      if (doh.id !== 'system' && doh.template) {
        app.configureHostResolver({
          enableBuiltInResolver: true,
          secureDnsMode: 'secure',
          secureDnsServers: [doh.template]
        });
      } else {
        app.configureHostResolver({
          enableBuiltInResolver: false,
          secureDnsMode: 'off',
          secureDnsServers: []
        });
      }
    } catch {
      // configureHostResolver is only supported when app is ready in Electron runtime.
    }
  }

  private configureShellCsp(isDev: boolean): void {
    const csp = isDev
      ? [
          "default-src 'self' http://127.0.0.1:5173",
          "script-src 'self' 'unsafe-inline' http://127.0.0.1:5173",
          "style-src 'self' 'unsafe-inline' http://127.0.0.1:5173",
          "img-src 'self' data: https:",
          "font-src 'self' data:",
          "connect-src 'self' http://127.0.0.1:5173 ws://127.0.0.1:5173",
          "object-src 'none'",
          "base-uri 'self'"
        ].join('; ')
      : [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: https:",
          "font-src 'self' data:",
          "connect-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "frame-ancestors 'none'"
        ].join('; ');

    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      if (details.url.startsWith('file://') || details.url.startsWith('http://127.0.0.1:5173')) {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [csp]
          }
        });
        return;
      }
      callback({ responseHeaders: details.responseHeaders });
    });
  }

  private recordPermissionEvent(
    origin: string,
    permission: string,
    decision: 'allowed' | 'denied',
    source: PermissionEvent['source']
  ): void {
    const event: PermissionEvent = {
      id: crypto.randomUUID(),
      origin,
      permission,
      decision,
      source,
      timestamp: new Date().toISOString()
    };
    this.recentPermissionEvents = [event, ...this.recentPermissionEvents].slice(0, 40);
  }

  private resolvePermissionDecision(
    origin: string,
    electronPermission: string
  ): {
    mode: PermissionPolicy;
    key: PermissionKey | null;
    source: PermissionEvent['source'];
  } {
    const key = mapElectronPermission(electronPermission);
    if (!key) {
      return { mode: 'deny', key: null, source: 'fallback' };
    }

    if (origin && origin !== 'unknown' && origin !== 'null') {
      const override = this.db.getSitePermission(origin, key);
      if (override) {
        return { mode: override, key, source: 'site-override' };
      }
    }

    return {
      mode: this.settings.permissions[key] ?? 'deny',
      key,
      source: 'global-policy'
    };
  }

  private extractOrigin(rawUrl: string | undefined): string {
    if (!rawUrl) return 'unknown';
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
      return 'unknown';
    } catch {
      return 'unknown';
    }
  }

  private configureWebSessionPermissions(): void {
    this.webSession.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
      const origin = this.extractOrigin(requestingOrigin || wc?.getURL());
      const resolved = this.resolvePermissionDecision(origin, permission);
      return resolved.mode === 'allow';
    });

    this.webSession.setPermissionRequestHandler((wc, permission, callback, details) => {
      const origin = this.extractOrigin(details?.requestingUrl || wc.getURL());
      const resolved = this.resolvePermissionDecision(origin, permission);

      if (resolved.mode === 'allow') {
        this.recordPermissionEvent(origin, permission, 'allowed', resolved.source);
        callback(true);
        return;
      }

      if (resolved.mode === 'deny' || !resolved.key || origin === 'unknown') {
        this.recordPermissionEvent(origin, permission, 'denied', resolved.source);
        callback(false);
        return;
      }

      const tabContext = this.getTabInfoForWebContents(wc.id);
      const promptId = crypto.randomUUID();
      const prompt: PendingPermissionPrompt = {
        id: promptId,
        tabId: tabContext?.tabId ?? '',
        origin,
        permission: resolved.key,
        rawPermission: permission,
        createdAt: new Date().toISOString()
      };

      const timeoutHandle = setTimeout(() => {
        this.finishPrompt(promptId, 'deny', false);
      }, 30000);

      this.pendingPrompts.set(promptId, {
        prompt,
        resolve: (allowed: boolean) => {
          this.recordPermissionEvent(
            origin,
            permission,
            allowed ? 'allowed' : 'denied',
            'user-prompt'
          );
          callback(allowed);
        },
        timeoutHandle
      });

      if (!this.mainWindow.isDestroyed() && !this.mainWindow.webContents.isDestroyed()) {
        this.mainWindow.webContents.send(IPC_CHANNELS.PRIVACY_PERMISSION_PROMPT, prompt);
      } else {
        this.finishPrompt(promptId, 'deny', false);
      }
    });
  }

  respondToPermissionPrompt(
    promptId: string,
    decision: 'allow' | 'deny',
    rememberForSite: boolean
  ): void {
    this.finishPrompt(promptId, decision, rememberForSite);
  }

  private finishPrompt(
    promptId: string,
    decision: 'allow' | 'deny',
    rememberForSite: boolean
  ): void {
    const entry = this.pendingPrompts.get(promptId);
    if (!entry) return;
    this.pendingPrompts.delete(promptId);
    clearTimeout(entry.timeoutHandle);

    if (rememberForSite && entry.prompt.origin !== 'unknown') {
      this.db.setSitePermission(entry.prompt.origin, entry.prompt.permission, decision);
    }

    entry.resolve(decision === 'allow');
  }

  private getFirstPartyUrlForRequest(details: {
    webContentsId?: number;
    referrer?: string;
    url: string;
  }): string | null {
    if (typeof details.webContentsId === 'number' && details.webContentsId > 0) {
      const tabInfo = this.getTabInfoForWebContents(details.webContentsId);
      if (tabInfo?.url) return tabInfo.url;
      const wc = webContents.fromId(details.webContentsId);
      if (wc && !wc.isDestroyed()) {
        const wcUrl = wc.getURL();
        if (wcUrl) return wcUrl;
      }
    }
    return details.referrer || null;
  }

  private recordRequestTelemetry(entry: {
    tabId?: string;
    hostname: string;
    origin: string;
    resourceType: string;
    action: 'allowed' | 'blocked';
    reason?: string;
    thirdParty: boolean;
    cookieStripped: boolean;
    trackerCategory?: string;
  }): void {
    const now = new Date().toISOString();
    const logEntry: RequestLogEntry = {
      id: crypto.randomUUID(),
      tabId: entry.tabId,
      hostname: entry.hostname,
      origin: entry.origin,
      resourceType: entry.resourceType,
      action: entry.action,
      reason: entry.reason,
      thirdParty: entry.thirdParty,
      cookieStripped: entry.cookieStripped,
      timestamp: now
    };
    this.recentRequests = [logEntry, ...this.recentRequests].slice(0, 80);

    const searchHost = SEARCH_PROVIDERS[this.settings.searchProvider]?.host;
    const category: ExternalServiceSummary['category'] = entry.trackerCategory
      ? 'tracker'
      : searchHost && entry.hostname === searchHost
        ? 'search'
        : 'website';

    const existing = this.externalServicesMap.get(entry.hostname);
    if (existing) {
      existing.allowedCount += entry.action === 'allowed' ? 1 : 0;
      existing.blockedCount += entry.action === 'blocked' ? 1 : 0;
      existing.cookiesStrippedCount += entry.cookieStripped ? 1 : 0;
      existing.lastSeenAt = now;
      if (category === 'tracker' || category === 'search') {
        existing.category = category;
      }
    } else {
      this.externalServicesMap.set(entry.hostname, {
        hostname: entry.hostname,
        category,
        allowedCount: entry.action === 'allowed' ? 1 : 0,
        blockedCount: entry.action === 'blocked' ? 1 : 0,
        cookiesStrippedCount: entry.cookieStripped ? 1 : 0,
        lastSeenAt: now
      });
    }
  }

  private configureWebSessionRequests(): void {
    this.webSession.webRequest.onBeforeRequest((details, callback) => {
      let hostname = '';
      let origin = '';
      try {
        const parsed = new URL(details.url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          callback({ cancel: false });
          return;
        }
        hostname = parsed.hostname;
        origin = parsed.origin;
      } catch {
        callback({ cancel: false });
        return;
      }

      const tabInfo =
        typeof details.webContentsId === 'number'
          ? this.getTabInfoForWebContents(details.webContentsId)
          : null;

      if (this.settings.httpsOnlyMode && details.resourceType === 'mainFrame') {
        const httpsCheck = upgradeHttpToHttps(details.url);
        if (httpsCheck.upgraded && httpsCheck.url !== details.url) {
          this.recordSecurityAlert({
            category: 'https-upgrade',
            severity: 'info',
            detail: `Upgraded plaintext HTTP navigation to HTTPS.`,
            target: hostname
          });
          callback({ redirectURL: httpsCheck.url });
          return;
        }
      }

      const firstPartyUrl = this.getFirstPartyUrlForRequest(details);
      const thirdParty =
        details.resourceType !== 'mainFrame' && isThirdPartyRequest(details.url, firstPartyUrl);

      if (this.settings.trackerGuardEnabled) {
        const sanitized = stripTrackingUrlParams(details.url);
        if (sanitized.strippedCount > 0 && sanitized.url !== details.url) {
          this.strippedParamsCount += sanitized.strippedCount;
          this.recordSecurityAlert({
            category: 'tracking-param',
            severity: 'info',
            detail: `Stripped ${sanitized.strippedCount} tracking query parameter(s).`,
            target: hostname
          });
          callback({ redirectURL: sanitized.url });
          return;
        }
      }

      if (this.settings.trackerGuardEnabled && details.resourceType !== 'mainFrame') {
        const match = classifyTrackerHost(hostname);
        if (match.matched) {
          this.blockedRequestsCount += 1;
          if (!this.recentBlockedDomains.includes(hostname)) {
            this.recentBlockedDomains = [hostname, ...this.recentBlockedDomains].slice(0, 25);
          }
          if (match.category === 'cryptominer') {
            this.recordSecurityAlert({
              category: 'cryptominer',
              severity: 'high',
              detail: `Blocked cryptominer script (${match.rule ?? hostname}).`,
              target: hostname
            });
          }
          this.recordRequestTelemetry({
            tabId: tabInfo?.tabId,
            hostname,
            origin,
            resourceType: details.resourceType,
            action: 'blocked',
            reason: `Tracker rule (${match.category}: ${match.rule})`,
            thirdParty,
            cookieStripped: false,
            trackerCategory: match.category
          });
          callback({ cancel: true });
          return;
        }
      }

      this.allowedRequestsCount += 1;
      this.recordRequestTelemetry({
        tabId: tabInfo?.tabId,
        hostname,
        origin,
        resourceType: details.resourceType,
        action: 'allowed',
        thirdParty,
        cookieStripped: false
      });
      callback({ cancel: false });
    });

    this.webSession.webRequest.onBeforeSendHeaders((details, callback) => {
      let headers = { ...details.requestHeaders };

      const firstPartyUrl = this.getFirstPartyUrlForRequest(details);
      const thirdParty =
        details.resourceType !== 'mainFrame' && isThirdPartyRequest(details.url, firstPartyUrl);

      if (this.settings.sendDoNotTrack) {
        headers['DNT'] = '1';
        headers['Sec-GPC'] = '1';
        if (thirdParty) {
          for (const key of Object.keys(headers)) {
            if (key.toLowerCase() === 'referer' && typeof headers[key] === 'string') {
              try {
                const refParsed = new URL(headers[key] as string);
                headers[key] = `${refParsed.origin}/`;
              } catch {
                // Keep untouched if malformed.
              }
            }
          }
        }
      }

      if (shouldStripCookies(this.settings.cookiePolicy, thirdParty)) {
        const result = stripHeaderCaseInsensitive(headers, 'Cookie');
        headers = result.headers;
        if (result.stripped) {
          this.cookiesStrippedCount += 1;
          this.annotateRecentCookieStrip(details.url);
        }
      }

      callback({ requestHeaders: headers });
    });

    this.webSession.webRequest.onHeadersReceived((details, callback) => {
      if (!details.responseHeaders) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }

      if (details.resourceType === 'mainFrame') {
        this.latestHeaderAudit = auditSecurityHeaders(details.url, details.responseHeaders);
      }

      const firstPartyUrl = this.getFirstPartyUrlForRequest(details);
      const thirdParty =
        details.resourceType !== 'mainFrame' && isThirdPartyRequest(details.url, firstPartyUrl);

      if (shouldStripCookies(this.settings.cookiePolicy, thirdParty)) {
        const result = stripHeaderCaseInsensitive(details.responseHeaders, 'Set-Cookie');
        if (result.stripped) {
          this.cookiesStrippedCount += 1;
          this.annotateRecentCookieStrip(details.url);
          callback({ responseHeaders: result.headers });
          return;
        }
      }

      callback({ responseHeaders: details.responseHeaders });
    });
  }

  private annotateRecentCookieStrip(url: string): void {
    try {
      const hostname = new URL(url).hostname;
      const service = this.externalServicesMap.get(hostname);
      if (service) {
        service.cookiesStrippedCount += 1;
      }
      const recent = this.recentRequests.find((r) => r.hostname === hostname);
      if (recent) {
        recent.cookieStripped = true;
      }
    } catch {
      // Ignore malformed URLs.
    }
  }

  private configureDownloads(): void {
    this.webSession.on('will-download', (_event, item) => {
      const id = crypto.randomUUID();
      const safeName = path.basename(item.getFilename() || 'download.bin');
      const sourceUrl = item.getURL();
      const risk = assessDownloadRisk(safeName, sourceUrl);
      const savePath = path.join(app.getPath('downloads'), safeName);
      item.setSavePath(savePath);

      const startedAt = new Date().toISOString();
      const emitList = () => {
        if (!this.mainWindow.isDestroyed() && !this.mainWindow.webContents.isDestroyed()) {
          this.mainWindow.webContents.send(
            IPC_CHANNELS.DOWNLOADS_UPDATED,
            this.db.listDownloads()
          );
        }
      };

      const recordState = (state: DownloadEntry['state'], sha256?: string | null) => {
        this.db.upsertDownload({
          id,
          filename: safeName,
          url: sourceUrl,
          savePath: item.getSavePath() || savePath,
          totalBytes: item.getTotalBytes(),
          receivedBytes: item.getReceivedBytes(),
          state,
          riskLevel: risk.riskLevel,
          riskReason: risk.reason,
          sha256: sha256 ?? null,
          startedAt
        });
        emitList();
      };

      if (risk.riskLevel === 'high-risk') {
        this.blockedDownloadsCount += 1;
        this.recordSecurityAlert({
          category: risk.smuggled ? 'html-smuggling' : 'dangerous-download',
          severity: 'high',
          detail: risk.reason ?? `Blocked high-risk download: ${safeName}`,
          target: safeName
        });
        item.cancel();
        recordState('cancelled');
        return;
      }

      recordState('progressing');

      item.on('updated', (_ev, state) => {
        recordState(state === 'interrupted' ? 'interrupted' : 'progressing');
      });

      item.once('done', (_ev, state) => {
        const mapped: DownloadEntry['state'] =
          state === 'completed'
            ? 'completed'
            : state === 'cancelled'
              ? 'cancelled'
              : 'interrupted';
        if (mapped !== 'completed') {
          recordState(mapped, null);
          return;
        }
        const finalPath = item.getSavePath() || savePath;
        void fs
          .readFile(finalPath)
          .then((buf) => crypto.createHash('sha256').update(buf).digest('hex'))
          .catch(() => null)
          .then((hash) => {
            recordState('completed', hash);
          });
      });
    });
  }

  private recordSecurityAlert(input: {
    category: SecurityDefenseAlert['category'];
    severity: SecurityDefenseAlert['severity'];
    detail: string;
    target: string;
  }): void {
    const alert: SecurityDefenseAlert = {
      id: crypto.randomUUID(),
      category: input.category,
      severity: input.severity,
      detail: input.detail,
      target: input.target,
      timestamp: new Date().toISOString()
    };
    this.recentSecurityAlerts = [alert, ...this.recentSecurityAlerts].slice(0, 40);
  }

  recordAISharedPages(urls: string[]): void {
    for (const rawUrl of urls) {
      const origin = this.extractOrigin(rawUrl);
      if (origin !== 'unknown') {
        this.aiSharedOrigins.add(origin);
      }
    }
  }

  async clearBrowsingData(options?: Partial<ClearDataOptions>): Promise<void> {
    const opts: ClearDataOptions = {
      cache: options?.cache ?? true,
      cookiesAndStorage: options?.cookiesAndStorage ?? true,
      history: options?.history ?? true,
      searchHistory: options?.searchHistory ?? true,
      sitePermissions: options?.sitePermissions ?? false,
      telemetry: options?.telemetry ?? true
    };

    if (opts.cache) {
      await this.webSession.clearCache();
    }
    if (opts.cookiesAndStorage) {
      await this.webSession.clearStorageData({
        storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage']
      });
    }
    if (opts.history) {
      this.db.clearHistory();
    }
    if (opts.searchHistory) {
      this.db.clearSearchHistory();
    }
    if (opts.sitePermissions) {
      this.db.clearSitePermissions();
    }
    if (opts.telemetry) {
      this.blockedRequestsCount = 0;
      this.allowedRequestsCount = 0;
      this.cookiesStrippedCount = 0;
      this.strippedParamsCount = 0;
      this.blockedDownloadsCount = 0;
      this.recentBlockedDomains = [];
      this.recentRequests = [];
      this.recentSecurityAlerts = [];
      this.latestHeaderAudit = null;
      this.externalServicesMap.clear();
      this.recentPermissionEvents = [];
      this.aiSharedOrigins.clear();
    }
  }

  getRuntimeSnapshot(): PrivacyRuntimeSnapshot {
    const processingLocation =
      this.settings.aiMode === 'cloud'
        ? 'cloud'
        : this.settings.aiMode === 'offline'
          ? 'none'
          : 'local';

    const aiProviderName =
      this.settings.aiMode === 'local'
        ? `Ollama (${this.settings.preferredLocalModel})`
        : this.settings.aiMode === 'offline'
          ? 'Disabled (Offline Mode)'
          : this.settings.aiMode === 'hybrid'
            ? 'Hybrid (Local Default / Explicit Cloud)'
            : 'Cloud (Authorization Required)';

    const activeUrl = this.getActiveTabUrl();
    const activeOrigin = this.extractOrigin(activeUrl ?? undefined);
    const activeTabOrigin = activeOrigin === 'unknown' ? null : activeOrigin;

    const activeOriginPermissions = ALL_PERMISSION_KEYS.map((permission) => {
      if (activeTabOrigin) {
        const override = this.db.getSitePermission(activeTabOrigin, permission);
        if (override) {
          return {
            permission,
            effective: override,
            source: 'site-override' as const
          };
        }
      }
      return {
        permission,
        effective: this.settings.permissions[permission],
        source: 'global-policy' as const
      };
    });

    const externalServices = Array.from(this.externalServicesMap.values()).sort(
      (a, b) => b.allowedCount + b.blockedCount - (a.allowedCount + a.blockedCount)
    );

    return {
      aiMode: this.settings.aiMode,
      aiProviderName,
      processingLocation,
      searchProvider: this.settings.searchProvider,
      trackerGuardEnabled: this.settings.trackerGuardEnabled,
      cookiePolicy: this.settings.cookiePolicy,
      blockedRequestsCount: this.blockedRequestsCount,
      allowedRequestsCount: this.allowedRequestsCount,
      cookiesStrippedCount: this.cookiesStrippedCount,
      strippedParamsCount: this.strippedParamsCount,
      blockedDownloadsCount: this.blockedDownloadsCount,
      recentBlockedDomains: [...this.recentBlockedDomains],
      recentRequests: [...this.recentRequests],
      recentSecurityAlerts: [...this.recentSecurityAlerts],
      latestHeaderAudit: this.latestHeaderAudit,
      externalServices: externalServices.slice(0, 40),
      recentPermissionEvents: [...this.recentPermissionEvents],
      sitePermissions: this.db.listSitePermissions(),
      activeOriginPermissions,
      activeTabOrigin,
      sessionPartition: WEB_SESSION_PARTITION,
      webpageContentSharedWithAI: this.aiSharedOrigins.size > 0,
      aiSharedOrigins: Array.from(this.aiSharedOrigins)
    };
  }
}
