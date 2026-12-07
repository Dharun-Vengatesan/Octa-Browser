import fs from 'node:fs';
import { app, BrowserWindow, dialog, ipcMain, safeStorage, type IpcMainInvokeEvent } from 'electron';
import type {
  AISearchRequestInput,
  AppSettings,
  AssistantAnalyzeInput,
  ClearDataOptions,
  PermissionKey,
  ProviderPreference,
  ResearchAction,
  ViewportBounds
} from '@octa/shared-types';
import { OCTA_VERSION } from '@octa/shared-config';
import type { AICoreManager } from '../ai/AICoreManager';
import type { TabManager } from '../browser/TabManager';
import type { PrivacyGuard } from '../privacy/PrivacyGuard';
import type { LocalDatabase } from '../storage/LocalDatabase';
import { IPC_CHANNELS } from './channels';

function isTrustedShellSender(event: IpcMainInvokeEvent, mainWindow: BrowserWindow): boolean {
  if (mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    return false;
  }
  const frameUrl = event.senderFrame?.url ?? '';
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    return frameUrl.startsWith(devUrl);
  }
  return frameUrl.startsWith('file://');
}

export function registerIpcHandlers(deps: {
  mainWindow: BrowserWindow;
  tabManager: TabManager;
  db: LocalDatabase;
  privacyGuard: PrivacyGuard;
  aiCore: AICoreManager;
}): void {
  const { mainWindow, tabManager, db, privacyGuard, aiCore } = deps;

  const handle = <TArgs extends unknown[], TResult>(
    channel: string,
    fn: (...args: TArgs) => TResult | Promise<TResult>
  ) => {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      if (!isTrustedShellSender(event, mainWindow)) {
        throw new Error(`Untrusted IPC sender rejected for channel ${channel}`);
      }
      return fn(...(args as TArgs));
    });
  };

  handle(IPC_CHANNELS.BROWSER_GET_STATE, () => tabManager.getState());
  handle(IPC_CHANNELS.BROWSER_NEW_TAB, (initialUrl?: string) =>
    tabManager.createTab(typeof initialUrl === 'string' ? initialUrl : undefined, true)
  );
  handle(IPC_CHANNELS.BROWSER_CLOSE_TAB, (tabId: string) => tabManager.closeTab(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_SWITCH_TAB, (tabId: string) => tabManager.switchTab(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_NAVIGATE, (tabId: string, input: string) =>
    tabManager.navigate(String(tabId), String(input ?? ''))
  );
  handle(IPC_CHANNELS.BROWSER_GO_BACK, (tabId: string) => tabManager.goBack(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_GO_FORWARD, (tabId: string) => tabManager.goForward(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_RELOAD, (tabId: string) => tabManager.reload(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_STOP, (tabId: string) => tabManager.stop(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_SET_BOUNDS, (bounds: ViewportBounds) => {
    if (
      bounds &&
      typeof bounds.x === 'number' &&
      typeof bounds.y === 'number' &&
      typeof bounds.width === 'number' &&
      typeof bounds.height === 'number'
    ) {
      tabManager.setViewportBounds(bounds);
    }
  });
  handle(IPC_CHANNELS.BROWSER_SET_OVERLAY_OPEN, (open: boolean) => {
    tabManager.setOverlayOpen(Boolean(open));
  });
  handle(IPC_CHANNELS.BROWSER_HIBERNATE_INACTIVE, (force?: boolean) =>
    tabManager.hibernateInactiveTabs(Boolean(force))
  );

  handle(IPC_CHANNELS.WINDOW_MINIMIZE, () => {
    mainWindow.minimize();
  });
  handle(IPC_CHANNELS.WINDOW_MAXIMIZE_TOGGLE, () => {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    tabManager.emitState();
    return mainWindow.isMaximized();
  });
  handle(IPC_CHANNELS.WINDOW_CLOSE, () => {
    mainWindow.close();
  });

  handle(IPC_CHANNELS.SETTINGS_GET, () => db.getSettings());
  handle(IPC_CHANNELS.SETTINGS_UPDATE, (patch: Partial<AppSettings>) => {
    const updated = db.saveSettings(patch ?? {});
    privacyGuard.updateSettings(updated);
    return updated;
  });
  handle(IPC_CHANNELS.SETTINGS_SET_CLOUD_API_KEY, (rawKey: string | null) => {
    const encryptFn = safeStorage.isEncryptionAvailable()
      ? (s: string) => safeStorage.encryptString(s)
      : null;
    const updated = db.setCloudApiKey(rawKey, encryptFn);
    privacyGuard.updateSettings(updated);
    return updated;
  });

  handle(IPC_CHANNELS.BOOKMARKS_LIST, () => db.listBookmarks());
  handle(IPC_CHANNELS.BOOKMARKS_TOGGLE, (url: string, title: string) =>
    db.toggleBookmark(String(url), String(title))
  );
  handle(IPC_CHANNELS.HISTORY_LIST, (limit?: number) =>
    db.listHistory(typeof limit === 'number' ? limit : 100)
  );

  handle(IPC_CHANNELS.PRIVACY_GET_SNAPSHOT, () => privacyGuard.getRuntimeSnapshot());
  handle(IPC_CHANNELS.PRIVACY_CLEAR_DATA, async (options?: Partial<ClearDataOptions>) => {
    await privacyGuard.clearBrowsingData(options);
    return privacyGuard.getRuntimeSnapshot();
  });
  handle(
    IPC_CHANNELS.PRIVACY_SET_SITE_PERMISSION,
    (origin: string, permission: PermissionKey, decision: 'allow' | 'deny') => {
      db.setSitePermission(String(origin), permission, decision === 'allow' ? 'allow' : 'deny');
      return privacyGuard.getRuntimeSnapshot();
    }
  );
  handle(
    IPC_CHANNELS.PRIVACY_REMOVE_SITE_PERMISSION,
    (origin: string, permission: PermissionKey) => {
      db.removeSitePermission(String(origin), permission);
      return privacyGuard.getRuntimeSnapshot();
    }
  );
  handle(
    IPC_CHANNELS.PRIVACY_RESPOND_PERMISSION_PROMPT,
    (promptId: string, decision: 'allow' | 'deny', rememberForSite: boolean) => {
      privacyGuard.respondToPermissionPrompt(
        String(promptId),
        decision === 'allow' ? 'allow' : 'deny',
        Boolean(rememberForSite)
      );
      return privacyGuard.getRuntimeSnapshot();
    }
  );

  handle(IPC_CHANNELS.AI_CORE_HEALTH, (checkOllama?: boolean) => {
    const settings = db.getSettings();
    return aiCore.checkHealth(settings.aiMode, Boolean(checkOllama));
  });

  handle(IPC_CHANNELS.AI_SEARCH_RUN, async (input: AISearchRequestInput) => {
    const settings = db.getSettings();
    const cleanedQuery = String(input?.query ?? '').trim();
    const result = await aiCore.runAISearch(
      {
        query: cleanedQuery,
        cloudAuthorized: Boolean(input?.cloudAuthorized),
        useDemoFallback: input?.useDemoFallback ?? true,
        maxSources: typeof input?.maxSources === 'number' ? input.maxSources : 5
      },
      settings
    );
    if (cleanedQuery && settings.aiMode !== 'offline') {
      db.recordSearchHistory(cleanedQuery, settings.searchProvider, settings.aiMode);
    }
    return result;
  });

  handle(IPC_CHANNELS.AI_ASSISTANT_ANALYZE, async (input: AssistantAnalyzeInput) => {
    const settings = db.getSettings();
    const uniqueTabIds = Array.from(
      new Set((input?.selectedTabIds ?? []).map((id) => String(id)))
    );

    const extracted = await Promise.all(
      uniqueTabIds.map((tabId) => tabManager.extractSelectedTabContent(tabId))
    );
    const selectedPages = extracted.filter((item): item is NonNullable<typeof item> => item !== null);

    const decryptFn = safeStorage.isEncryptionAvailable()
      ? (buf: Buffer) => safeStorage.decryptString(buf)
      : null;
    const cloudApiKey = input?.cloudAuthorized ? db.getCloudApiKey(decryptFn) : null;

    const response = await aiCore.runAssistant({
      prompt: String(input?.prompt ?? '').trim() || 'Summarize the selected page.',
      task: input?.task ?? 'qa',
      providerPreference: input?.providerPreference ?? 'auto',
      selectedPages,
      cloudAuthorized: Boolean(input?.cloudAuthorized),
      cloudApiKey,
      settings
    });

    if (response.pagesProcessed.length > 0 && response.inferenceLocation !== 'none') {
      privacyGuard.recordAISharedPages(response.pagesProcessed);
    }

    return response;
  });

  handle(IPC_CHANNELS.AI_OLLAMA_MODELS, () => {
    const settings = db.getSettings();
    return aiCore.listOllamaModels(settings.ollamaEndpoint);
  });

  handle(IPC_CHANNELS.RESEARCH_LIST_SESSIONS, () => db.listResearchSessions());
  handle(IPC_CHANNELS.RESEARCH_CREATE_SESSION, (title: string) =>
    db.createResearchSession(String(title ?? 'Untitled Research Session'))
  );
  handle(IPC_CHANNELS.RESEARCH_DELETE_SESSION, (sessionId: string) => {
    db.deleteResearchSession(String(sessionId));
    return db.listResearchSessions();
  });
  handle(IPC_CHANNELS.RESEARCH_ADD_TABS, async (sessionId: string, tabIds: string[]) => {
    const uniqueTabIds = Array.from(new Set((tabIds ?? []).map((id) => String(id))));
    for (const tabId of uniqueTabIds) {
      const extracted = await tabManager.extractSelectedTabContent(tabId);
      if (extracted) {
        db.addResearchSource(String(sessionId), {
          tabId: extracted.tabId,
          title: extracted.title,
          url: extracted.url,
          text: extracted.text
        });
      }
    }
    return db.getResearchSession(String(sessionId));
  });
  handle(IPC_CHANNELS.RESEARCH_TOGGLE_EXCLUDED, (sessionId: string, sourceId: string) =>
    db.toggleResearchSourceExcluded(String(sessionId), String(sourceId))
  );
  handle(IPC_CHANNELS.RESEARCH_REMOVE_SOURCE, (sessionId: string, sourceId: string) =>
    db.removeResearchSource(String(sessionId), String(sourceId))
  );
  handle(
    IPC_CHANNELS.RESEARCH_ANALYZE,
    async (input: {
      sessionId: string;
      action: ResearchAction;
      prompt: string;
      providerPreference?: ProviderPreference;
      cloudAuthorized?: boolean;
    }) => {
      const session = db.getResearchSession(String(input.sessionId));
      if (!session) return null;

      const settings = db.getSettings();
      const decryptFn = safeStorage.isEncryptionAvailable()
        ? (buf: Buffer) => safeStorage.decryptString(buf)
        : null;
      const cloudApiKey = input?.cloudAuthorized ? db.getCloudApiKey(decryptFn) : null;

      const run = await aiCore.runResearchAnalysis({
        sessionTitle: session.title,
        action: input.action ?? 'summarize',
        prompt: String(input.prompt ?? '').trim() || 'Summarize the active research sources.',
        providerPreference: input.providerPreference ?? 'auto',
        sources: session.sources,
        cloudAuthorized: Boolean(input.cloudAuthorized),
        cloudApiKey,
        settings
      });

      if (run.sourcesProcessed.length > 0 && run.inferenceLocation !== 'none') {
        privacyGuard.recordAISharedPages(run.sourcesProcessed);
      }

      return db.recordResearchRun(session.id, run);
    }
  );
  handle(IPC_CHANNELS.RESEARCH_EXPORT, (sessionId: string) =>
    db.exportResearchSession(String(sessionId))
  );
  handle(
    IPC_CHANNELS.RESEARCH_SAVE_EXPORT_FILE,
    async (sessionId: string, format: 'markdown' | 'json') => {
      const exported = db.exportResearchSession(String(sessionId));
      if (!exported) return { saved: false, filePath: null };

      const ext = format === 'json' ? 'json' : 'md';
      const content = format === 'json' ? exported.json : exported.markdown;
      const result = await dialog.showSaveDialog(mainWindow, {
        title: `Export Research Session (${ext.toUpperCase()})`,
        defaultPath: `${exported.suggestedFilename}.${ext}`,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
      });

      if (result.canceled || !result.filePath) {
        return { saved: false, filePath: null };
      }

      fs.writeFileSync(result.filePath, content, 'utf8');
      return { saved: true, filePath: result.filePath };
    }
  );

  handle(IPC_CHANNELS.SEARCH_HISTORY_LIST, (limit?: number) =>
    db.listSearchHistory(typeof limit === 'number' ? limit : 30)
  );
  handle(IPC_CHANNELS.SEARCH_HISTORY_CLEAR, () => {
    db.clearSearchHistory();
    return [];
  });

  handle(IPC_CHANNELS.SYSTEM_VERSIONS, () => ({
    octa: OCTA_VERSION,
    electron: process.versions.electron ?? 'unknown',
    chromium: process.versions.chrome ?? 'unknown',
    node: process.versions.node ?? 'unknown',
    v8: process.versions.v8 ?? 'unknown',
    platform: process.platform,
    arch: process.arch
  }));

  handle(IPC_CHANNELS.SYSTEM_METRICS, () => {
    const metrics = app.getAppMetrics();
    const totalWorkingSetKb = metrics.reduce(
      (sum, item) => sum + (item.memory?.workingSetSize ?? 0),
      0
    );
    const mainRssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
    const counts = tabManager.getTabCounts();
    return {
      processCount: metrics.length,
      totalWorkingSetMb: Math.round(totalWorkingSetKb / 1024),
      mainRssMb,
      activeTabsCount: counts.activeTabsCount,
      hibernatedTabsCount: counts.hibernatedTabsCount
    };
  });
}
