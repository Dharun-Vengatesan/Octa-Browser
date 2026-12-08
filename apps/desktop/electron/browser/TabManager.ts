import crypto from 'node:crypto';
import { BrowserWindow, WebContentsView, type Session } from 'electron';
import type {
  BrowserState,
  SelectedPageContext,
  TabInfo,
  ViewportBounds
} from '@octa/shared-types';
import { INTERNAL_URLS } from '@octa/shared-config';
import type { LocalDatabase } from '../storage/LocalDatabase';
import { IPC_CHANNELS } from '../ipc/channels';
import {
  getInternalPageTitle,
  isAllowedRemoteWebUrl,
  resolveAddressInput
} from './urlResolver';

interface ManagedTab {
  info: TabInfo;
  view: WebContentsView | null;
  priorInternalUrl: string | null;
  forwardWebUrl: string | null;
  lastActiveAt: number;
}

export class TabManager {
  private readonly mainWindow: BrowserWindow;
  private readonly webSession: Session;
  private readonly db: LocalDatabase;
  private readonly tabs: ManagedTab[] = [];
  private activeTabId = '';
  private viewportBounds: ViewportBounds = { x: 0, y: 84, width: 1200, height: 700 };
  private overlayOpen = false;
  private readonly hibernateTimer: NodeJS.Timeout;

  constructor(mainWindow: BrowserWindow, webSession: Session, db: LocalDatabase) {
    this.mainWindow = mainWindow;
    this.webSession = webSession;
    this.db = db;

    const homepage = db.getSettings().homepageUrl || INTERNAL_URLS.HOME;
    this.createTab(homepage, true);
    this.hibernateTimer = setInterval(() => {
      this.hibernateInactiveTabs(false);
    }, 60000);
    this.hibernateTimer.unref();
  }

  getState(): BrowserState {
    return {
      tabs: this.tabs.map((t) => ({ ...t.info })),
      activeTabId: this.activeTabId,
      isMaximized: !this.mainWindow.isDestroyed() && this.mainWindow.isMaximized()
    };
  }

  emitState(): void {
    if (this.mainWindow.isDestroyed() || this.mainWindow.webContents.isDestroyed()) {
      return;
    }
    this.mainWindow.webContents.send(IPC_CHANNELS.BROWSER_STATE_CHANGED, this.getState());
  }

  setViewportBounds(bounds: ViewportBounds): void {
    const safeBounds: ViewportBounds = {
      x: Math.max(0, Math.round(bounds.x)),
      y: Math.max(0, Math.round(bounds.y)),
      width: Math.max(100, Math.round(bounds.width)),
      height: Math.max(100, Math.round(bounds.height))
    };
    this.viewportBounds = safeBounds;
    this.syncActiveViewVisibilityAndBounds();
  }

  setOverlayOpen(open: boolean): void {
    this.overlayOpen = open;
    this.syncActiveViewVisibilityAndBounds();
  }

  createTab(initialInput?: string, activate = true): TabInfo {
    const settings = this.db.getSettings();
    const targetInput = initialInput?.trim() || settings.homepageUrl || INTERNAL_URLS.HOME;
    const resolved = resolveAddressInput(targetInput, settings.searchProvider);

    const id = crypto.randomUUID();
    const info: TabInfo = {
      id,
      title: resolved.isInternal ? getInternalPageTitle(resolved.url) : resolved.url,
      url: resolved.url,
      isLoading: false,
      isHibernated: false,
      canGoBack: false,
      canGoForward: false,
      isInternal: resolved.isInternal,
      isSecure: resolved.isInternal || resolved.url.startsWith('https://'),
      lastError: null
    };

    const managed: ManagedTab = {
      info,
      view: null,
      priorInternalUrl: null,
      forwardWebUrl: null,
      lastActiveAt: Date.now()
    };

    this.tabs.push(managed);

    if (activate || !this.activeTabId) {
      this.activeTabId = id;
    }

    if (!resolved.isInternal) {
      this.loadRemoteUrlInTab(managed, resolved.url);
    }

    this.syncActiveViewVisibilityAndBounds();
    this.emitState();
    return { ...managed.info };
  }

  switchTab(tabId: string): BrowserState {
    const target = this.tabs.find((t) => t.info.id === tabId);
    if (!target) {
      return this.getState();
    }
    this.activeTabId = tabId;
    target.lastActiveAt = Date.now();

    if (target.info.isHibernated && !target.info.isInternal) {
      target.info.isHibernated = false;
      this.loadRemoteUrlInTab(target, target.info.url);
    }

    this.syncActiveViewVisibilityAndBounds();
    this.emitState();
    return this.getState();
  }

  hibernateInactiveTabs(force = false): number {
    const minutes = this.db.getSettings().autoHibernateMinutes ?? 10;
    if (!force && minutes <= 0) {
      return 0;
    }

    const thresholdMs = minutes * 60 * 1000;
    const now = Date.now();
    let hibernatedCount = 0;

    for (const tab of this.tabs) {
      if (
        tab.info.id === this.activeTabId ||
        tab.info.isInternal ||
        tab.info.isHibernated ||
        tab.info.isLoading ||
        !tab.view
      ) {
        continue;
      }
      if (force || now - tab.lastActiveAt >= thresholdMs) {
        this.disposeTabView(tab);
        tab.info.isHibernated = true;
        hibernatedCount += 1;
      }
    }

    if (hibernatedCount > 0) {
      this.emitState();
    }
    return hibernatedCount;
  }

  getTabCounts(): { activeTabsCount: number; hibernatedTabsCount: number } {
    let hibernatedTabsCount = 0;
    for (const tab of this.tabs) {
      if (tab.info.isHibernated) hibernatedTabsCount += 1;
    }
    return {
      activeTabsCount: this.tabs.length,
      hibernatedTabsCount
    };
  }

  closeTab(tabId: string): BrowserState {
    const index = this.tabs.findIndex((t) => t.info.id === tabId);
    if (index === -1) {
      return this.getState();
    }

    const [removed] = this.tabs.splice(index, 1);
    this.disposeTabView(removed);

    if (this.tabs.length === 0) {
      this.createTab(INTERNAL_URLS.HOME, true);
      return this.getState();
    }

    if (this.activeTabId === tabId) {
      const nextIndex = Math.min(index, this.tabs.length - 1);
      this.activeTabId = this.tabs[nextIndex].info.id;
    }

    this.syncActiveViewVisibilityAndBounds();
    this.emitState();
    return this.getState();
  }

  navigate(tabId: string, rawInput: string): BrowserState {
    const tab = this.tabs.find((t) => t.info.id === tabId) ?? this.getActiveTab();
    if (!tab) {
      return this.getState();
    }

    const settings = this.db.getSettings();
    const resolved = resolveAddressInput(rawInput, settings.searchProvider);

    if (resolved.isInternal) {
      tab.info.url = resolved.url;
      tab.info.title = getInternalPageTitle(resolved.url);
      tab.info.isInternal = true;
      tab.info.isSecure = true;
      tab.info.isLoading = false;
      tab.info.lastError = null;
      tab.info.favicon = undefined;
      tab.forwardWebUrl = null;
      tab.priorInternalUrl = null;
      if (tab.view) {
        tab.view.setVisible(false);
      }
      this.updateNavigationCapabilities(tab);
      this.syncActiveViewVisibilityAndBounds();
      this.emitState();
      return this.getState();
    }

    if (tab.info.isInternal) {
      tab.priorInternalUrl = tab.info.url;
    }
    tab.forwardWebUrl = null;

    this.loadRemoteUrlInTab(tab, resolved.url);
    this.syncActiveViewVisibilityAndBounds();
    this.emitState();
    return this.getState();
  }

  goBack(tabId: string): BrowserState {
    const tab = this.tabs.find((t) => t.info.id === tabId);
    if (!tab) return this.getState();

    if (!tab.info.isInternal && tab.view) {
      const navHistory = tab.view.webContents.navigationHistory;
      if (navHistory.canGoBack()) {
        navHistory.goBack();
        return this.getState();
      }
      if (tab.priorInternalUrl) {
        tab.forwardWebUrl = tab.info.url;
        const internalUrl = tab.priorInternalUrl;
        tab.priorInternalUrl = null;
        tab.info.url = internalUrl;
        tab.info.title = getInternalPageTitle(internalUrl);
        tab.info.isInternal = true;
        tab.info.isSecure = true;
        tab.info.isLoading = false;
        tab.info.lastError = null;
        this.updateNavigationCapabilities(tab);
        this.syncActiveViewVisibilityAndBounds();
        this.emitState();
      }
    }
    return this.getState();
  }

  goForward(tabId: string): BrowserState {
    const tab = this.tabs.find((t) => t.info.id === tabId);
    if (!tab) return this.getState();

    if (tab.info.isInternal && tab.forwardWebUrl) {
      const targetUrl = tab.forwardWebUrl;
      tab.priorInternalUrl = tab.info.url;
      tab.forwardWebUrl = null;
      this.loadRemoteUrlInTab(tab, targetUrl);
      this.syncActiveViewVisibilityAndBounds();
      this.emitState();
      return this.getState();
    }

    if (!tab.info.isInternal && tab.view) {
      const navHistory = tab.view.webContents.navigationHistory;
      if (navHistory.canGoForward()) {
        navHistory.goForward();
      }
    }
    return this.getState();
  }

  reload(tabId: string): BrowserState {
    const tab = this.tabs.find((t) => t.info.id === tabId);
    if (!tab) return this.getState();

    if (!tab.info.isInternal && tab.view) {
      tab.info.lastError = null;
      tab.view.webContents.reload();
    } else {
      this.emitState();
    }
    return this.getState();
  }

  stop(tabId: string): BrowserState {
    const tab = this.tabs.find((t) => t.info.id === tabId);
    if (tab && !tab.info.isInternal && tab.view) {
      tab.view.webContents.stop();
      tab.info.isLoading = false;
      this.emitState();
    }
    return this.getState();
  }

  disposeAll(): void {
    clearInterval(this.hibernateTimer);
    for (const tab of this.tabs) {
      this.disposeTabView(tab);
    }
    this.tabs.length = 0;
  }

  getActiveTabId(): string {
    return this.activeTabId;
  }

  getWebContentsForTab(tabId: string): Electron.WebContents | null {
    const tab = this.tabs.find((t) => t.info.id === tabId);
    if (!tab || tab.info.isInternal || !tab.view || tab.view.webContents.isDestroyed()) {
      return null;
    }
    return tab.view.webContents;
  }

  getActiveTabUrl(): string | null {
    const active = this.getActiveTab();
    if (!active || active.info.isInternal) {
      return null;
    }
    return active.info.url;
  }

  getTabInfoForWebContents(wcId: number): { tabId: string; url: string } | null {
    for (const tab of this.tabs) {
      if (tab.view && !tab.view.webContents.isDestroyed() && tab.view.webContents.id === wcId) {
        return {
          tabId: tab.info.id,
          url: tab.view.webContents.getURL() || tab.info.url
        };
      }
    }
    return null;
  }

  /**
   * Extracts readable text strictly from a single explicitly user-selected tab.
   * Never iterates over or inspects unselected tabs.
   */
  async extractSelectedTabContent(tabId: string): Promise<SelectedPageContext | null> {
    const tab = this.tabs.find((t) => t.info.id === tabId);
    if (!tab || tab.info.isInternal || !tab.view || tab.view.webContents.isDestroyed()) {
      return null;
    }

    try {
      const extracted = (await tab.view.webContents.executeJavaScript(
        `(() => {
          const root = document.querySelector('main, article') || document.body;
          const raw = root ? (root.innerText || root.textContent || '') : '';
          const cleaned = raw.replace(/\\s+/g, ' ').trim().slice(0, 12000);
          return {
            title: document.title || '',
            url: window.location.href || '',
            text: cleaned
          };
        })()`,
        true
      )) as { title?: string; url?: string; text?: string };

      return {
        tabId: tab.info.id,
        title: extracted.title || tab.info.title,
        url: extracted.url || tab.info.url,
        text: extracted.text || ''
      };
    } catch {
      return null;
    }
  }

  private getActiveTab(): ManagedTab | undefined {
    return this.tabs.find((t) => t.info.id === this.activeTabId);
  }

  private ensureWebContentsView(tab: ManagedTab): WebContentsView {
    if (tab.view) {
      return tab.view;
    }

    const view = new WebContentsView({
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        experimentalFeatures: false,
        spellcheck: true,
        session: this.webSession
      }
    });

    const wc = view.webContents;

    // Security: block uncontrolled popups; open safe http(s) targets as new OCTA tabs.
    wc.setWindowOpenHandler(({ url }) => {
      if (isAllowedRemoteWebUrl(url)) {
        this.createTab(url, true);
      }
      return { action: 'deny' };
    });

    // Security: prevent remote pages from navigating to internal octa://, file://, or script schemes.
    wc.on('will-navigate', (event, targetUrl) => {
      if (!isAllowedRemoteWebUrl(targetUrl)) {
        event.preventDefault();
      }
    });

    wc.on('did-start-loading', () => {
      tab.info.isLoading = true;
      tab.info.lastError = null;
      this.emitState();
    });

    wc.on('did-stop-loading', () => {
      tab.info.isLoading = false;
      this.updateNavigationCapabilities(tab);
      this.emitState();
    });

    wc.on('did-navigate', (_event, url) => {
      if (!tab.info.isInternal) {
        tab.info.url = url;
        tab.info.isSecure = url.startsWith('https://');
        this.updateNavigationCapabilities(tab);
        this.db.recordHistory(url, tab.info.title);
        this.emitState();
      }
    });

    wc.on('did-navigate-in-page', (_event, url) => {
      if (!tab.info.isInternal) {
        tab.info.url = url;
        tab.info.isSecure = url.startsWith('https://');
        this.updateNavigationCapabilities(tab);
        this.emitState();
      }
    });

    wc.on('page-title-updated', (_event, title) => {
      if (!tab.info.isInternal && title) {
        tab.info.title = title;
        this.emitState();
      }
    });

    wc.on('page-favicon-updated', (_event, favicons) => {
      if (!tab.info.isInternal && favicons.length > 0) {
        tab.info.favicon = favicons[0];
        this.emitState();
      }
    });

    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) {
        // Ignore subresource aborts and ERR_ABORTED (-3) from user navigation/redirect.
        return;
      }
      tab.info.isLoading = false;
      tab.info.lastError = `${errorDescription || 'Failed to load page'} (${errorCode}) — ${validatedURL}`;
      this.emitState();
    });

    this.mainWindow.contentView.addChildView(view);
    view.setVisible(false);
    tab.view = view;
    return view;
  }

  private loadRemoteUrlInTab(tab: ManagedTab, url: string): void {
    if (!isAllowedRemoteWebUrl(url)) {
      tab.info.lastError = 'Blocked navigation to unsupported or unsafe URL scheme.';
      tab.info.isLoading = false;
      this.emitState();
      return;
    }

    const view = this.ensureWebContentsView(tab);
    tab.info.isInternal = false;
    tab.info.url = url;
    tab.info.title = url;
    tab.info.isSecure = url.startsWith('https://');
    tab.info.lastError = null;
    tab.info.isLoading = true;
    this.updateNavigationCapabilities(tab);

    view.webContents.loadURL(url).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.includes('ERR_ABORTED')) {
        tab.info.lastError = message;
        tab.info.isLoading = false;
        this.emitState();
      }
    });
  }

  private updateNavigationCapabilities(tab: ManagedTab): void {
    if (tab.info.isInternal) {
      tab.info.canGoBack = false;
      tab.info.canGoForward = Boolean(tab.forwardWebUrl);
      return;
    }
    const navHistory = tab.view?.webContents.navigationHistory;
    const webCanGoBack = navHistory ? navHistory.canGoBack() : false;
    tab.info.canGoBack = webCanGoBack || Boolean(tab.priorInternalUrl);
    tab.info.canGoForward = navHistory ? navHistory.canGoForward() : false;
  }

  private syncActiveViewVisibilityAndBounds(): void {
    for (const tab of this.tabs) {
      if (!tab.view) continue;
      const shouldShow =
        !this.overlayOpen &&
        tab.info.id === this.activeTabId &&
        !tab.info.isInternal &&
        !tab.info.lastError;
      if (shouldShow) {
        tab.view.setBounds(this.viewportBounds);
        tab.view.setVisible(true);
      } else {
        tab.view.setVisible(false);
      }
    }
  }

  private disposeTabView(tab: ManagedTab): void {
    if (!tab.view) return;
    try {
      if (!this.mainWindow.isDestroyed()) {
        this.mainWindow.contentView.removeChildView(tab.view);
      }
      if (!tab.view.webContents.isDestroyed()) {
        tab.view.webContents.close();
      }
    } catch {
      // Ignore cleanup errors during window teardown.
    }
    tab.view = null;
  }
}
