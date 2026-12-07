import { create } from 'zustand';
import type {
  AICoreHealth,
  AISearchRequestInput,
  AISearchResponse,
  AppSettings,
  AssistantAnalyzeInput,
  AssistantAnalyzeResponse,
  BookmarkItem,
  BrowserState,
  ClearDataOptions,
  HistoryEntry,
  OllamaModelsResult,
  PendingPermissionPrompt,
  PermissionKey,
  PrivacyRuntimeSnapshot,
  ProviderPreference,
  ResearchAction,
  ResearchExportPayload,
  ResearchSession,
  RuntimeVersions,
  SearchHistoryEntry,
  SystemMetrics
} from '@octa/shared-types';
import { DEFAULT_SETTINGS, INTERNAL_URLS } from '@octa/shared-config';

interface BrowserStoreState {
  initialized: boolean;
  browser: BrowserState;
  settings: AppSettings;
  bookmarks: BookmarkItem[];
  history: HistoryEntry[];
  searchHistory: SearchHistoryEntry[];
  privacy: PrivacyRuntimeSnapshot;
  permissionPrompts: PendingPermissionPrompt[];
  aiCore: AICoreHealth;
  aiSearchResult: AISearchResponse | null;
  aiSearchLoading: boolean;
  sidebarOpen: boolean;
  selectedAssistantTabIds: string[];
  assistantResult: AssistantAnalyzeResponse | null;
  assistantLoading: boolean;
  ollamaModels: OllamaModelsResult;
  researchSessions: ResearchSession[];
  activeResearchSessionId: string | null;
  researchLoading: boolean;
  researchExportPreview: ResearchExportPayload | null;
  versions: RuntimeVersions | null;
  metrics: SystemMetrics | null;
  init: () => Promise<() => void>;
  newTab: (url?: string) => Promise<void>;
  closeTab: (tabId: string) => Promise<void>;
  switchTab: (tabId: string) => Promise<void>;
  navigate: (input: string, tabId?: string) => Promise<void>;
  goBack: () => Promise<void>;
  goForward: () => Promise<void>;
  reloadOrStop: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  setCloudApiKey: (apiKey: string | null) => Promise<void>;
  toggleBookmark: (url: string, title: string) => Promise<void>;
  refreshPrivacy: () => Promise<void>;
  clearBrowsingData: (options?: Partial<ClearDataOptions>) => Promise<void>;
  setSitePermission: (
    origin: string,
    permission: PermissionKey,
    decision: 'allow' | 'deny'
  ) => Promise<void>;
  removeSitePermission: (origin: string, permission: PermissionKey) => Promise<void>;
  respondPermissionPrompt: (
    promptId: string,
    decision: 'allow' | 'deny',
    rememberForSite: boolean
  ) => Promise<void>;
  refreshAICoreHealth: (checkOllama?: boolean) => Promise<void>;
  refreshHistory: () => Promise<void>;
  runAISearch: (input: AISearchRequestInput) => Promise<void>;
  refreshSearchHistory: () => Promise<void>;
  clearSearchHistory: () => Promise<void>;
  toggleSidebar: (open?: boolean) => void;
  toggleAssistantTabSelection: (tabId: string) => void;
  runAssistantAnalyze: (input: AssistantAnalyzeInput) => Promise<void>;
  refreshOllamaModels: () => Promise<void>;
  refreshResearchSessions: () => Promise<void>;
  selectResearchSession: (sessionId: string) => void;
  createResearchSession: (title: string) => Promise<void>;
  deleteResearchSession: (sessionId: string) => Promise<void>;
  addTabsToResearchSession: (sessionId: string, tabIds: string[]) => Promise<void>;
  toggleResearchSourceExcluded: (sessionId: string, sourceId: string) => Promise<void>;
  removeResearchSource: (sessionId: string, sourceId: string) => Promise<void>;
  analyzeResearchSession: (input: {
    sessionId: string;
    action: ResearchAction;
    prompt: string;
    providerPreference?: ProviderPreference;
    cloudAuthorized?: boolean;
  }) => Promise<void>;
  exportResearchSession: (sessionId: string) => Promise<void>;
  saveResearchExportFile: (sessionId: string, format: 'markdown' | 'json') => Promise<void>;
  hibernateInactiveTabs: (force?: boolean) => Promise<number>;
  refreshMetrics: () => Promise<void>;
}

const FALLBACK_BROWSER_STATE: BrowserState = {
  tabs: [
    {
      id: 'preview-home',
      title: 'OCTA Home',
      url: INTERNAL_URLS.HOME,
      isLoading: false,
      isHibernated: false,
      canGoBack: false,
      canGoForward: false,
      isInternal: true,
      isSecure: true,
      lastError: null
    }
  ],
  activeTabId: 'preview-home',
  isMaximized: false
};

const FALLBACK_PRIVACY: PrivacyRuntimeSnapshot = {
  aiMode: 'local',
  aiProviderName: 'Ollama (llama3.2:3b)',
  processingLocation: 'local',
  searchProvider: 'duckduckgo',
  trackerGuardEnabled: true,
  cookiePolicy: 'block_third_party',
  blockedRequestsCount: 0,
  allowedRequestsCount: 0,
  cookiesStrippedCount: 0,
  recentBlockedDomains: [],
  recentRequests: [],
  externalServices: [],
  recentPermissionEvents: [],
  sitePermissions: [],
  activeOriginPermissions: [
    { permission: 'geolocation', effective: 'ask', source: 'global-policy' },
    { permission: 'notifications', effective: 'ask', source: 'global-policy' },
    { permission: 'media', effective: 'ask', source: 'global-policy' },
    { permission: 'midi', effective: 'deny', source: 'global-policy' },
    { permission: 'clipboardRead', effective: 'ask', source: 'global-policy' }
  ],
  activeTabOrigin: null,
  sessionPartition: 'persist:octa-web',
  webpageContentSharedWithAI: false,
  aiSharedOrigins: []
};

const FALLBACK_AI_CORE: AICoreHealth = {
  reachable: false,
  status: 'starting',
  service: 'octa-ai-core',
  version: '0.0.1',
  bindHost: '127.0.0.1',
  port: 47831,
  authenticated: false,
  aiMode: 'local',
  ollamaReachable: false,
  ollamaModels: [],
  checkedAt: new Date().toISOString()
};

export const useBrowserStore = create<BrowserStoreState>((set, get) => ({
  initialized: false,
  browser: FALLBACK_BROWSER_STATE,
  settings: DEFAULT_SETTINGS,
  bookmarks: [],
  history: [],
  searchHistory: [],
  privacy: FALLBACK_PRIVACY,
  permissionPrompts: [],
  aiCore: FALLBACK_AI_CORE,
  aiSearchResult: null,
  aiSearchLoading: false,
  sidebarOpen: false,
  selectedAssistantTabIds: [],
  assistantResult: null,
  assistantLoading: false,
  ollamaModels: { reachable: false, endpoint: DEFAULT_SETTINGS.ollamaEndpoint, models: [] },
  researchSessions: [],
  activeResearchSessionId: null,
  researchLoading: false,
  researchExportPreview: null,
  versions: null,
  metrics: null,

  init: async () => {
    const api = window.octaAPI;
    if (!api) {
      set({ initialized: true });
      return () => {};
    }

    const unsubscribeState = api.browser.onStateChanged((nextBrowser) => {
      set((state) => {
        const liveIds = new Set(nextBrowser.tabs.map((t) => t.id));
        return {
          browser: nextBrowser,
          selectedAssistantTabIds: state.selectedAssistantTabIds.filter((id) => liveIds.has(id))
        };
      });
    });

    const unsubscribePrompt = api.privacy.onPermissionPrompt((prompt) => {
      set((state) => ({
        permissionPrompts: [...state.permissionPrompts, prompt]
      }));
    });

    const [
      browser,
      settings,
      bookmarks,
      searchHistory,
      researchSessions,
      privacy,
      versions,
      metrics,
      aiCore
    ] = await Promise.all([
      api.browser.getState(),
      api.settings.get(),
      api.bookmarks.list(),
      api.search.listHistory(20),
      api.research.listSessions(),
      api.privacy.getSnapshot(),
      api.system.getVersions(),
      api.system.getMetrics(),
      api.aiCore.getHealth(false)
    ]);

    document.documentElement.setAttribute('data-theme', settings.theme);
    set({
      initialized: true,
      browser,
      settings,
      bookmarks,
      searchHistory,
      researchSessions,
      activeResearchSessionId: researchSessions[0]?.id ?? null,
      privacy,
      versions,
      metrics,
      aiCore
    });

    const intervalId = window.setInterval(async () => {
      const [nextPrivacy, nextHealth] = await Promise.all([
        api.privacy.getSnapshot(),
        api.aiCore.getHealth(false)
      ]);
      set({ privacy: nextPrivacy, aiCore: nextHealth });
    }, 3000);

    return () => {
      unsubscribeState();
      unsubscribePrompt();
      window.clearInterval(intervalId);
    };
  },

  newTab: async (url) => {
    const api = window.octaAPI;
    if (!api) return;
    await api.browser.newTab(url);
  },

  closeTab: async (tabId) => {
    const api = window.octaAPI;
    if (!api) return;
    const browser = await api.browser.closeTab(tabId);
    set((state) => ({
      browser,
      selectedAssistantTabIds: state.selectedAssistantTabIds.filter((id) => id !== tabId)
    }));
  },

  switchTab: async (tabId) => {
    const api = window.octaAPI;
    if (!api) return;
    const browser = await api.browser.switchTab(tabId);
    const privacy = await api.privacy.getSnapshot();
    set({ browser, privacy });
  },

  navigate: async (input, tabId) => {
    const api = window.octaAPI;
    const targetId = tabId ?? get().browser.activeTabId;
    if (!api) {
      if (input.startsWith('octa://')) {
        set((state) => ({
          browser: {
            ...state.browser,
            tabs: state.browser.tabs.map((t) =>
              t.id === targetId ? { ...t, url: input, title: input } : t
            )
          }
        }));
      }
      return;
    }
    const browser = await api.browser.navigate(targetId, input);
    const privacy = await api.privacy.getSnapshot();
    set({ browser, privacy });
  },

  goBack: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const browser = await api.browser.goBack(get().browser.activeTabId);
    set({ browser });
  },

  goForward: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const browser = await api.browser.goForward(get().browser.activeTabId);
    set({ browser });
  },

  reloadOrStop: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const active = get().browser.tabs.find((t) => t.id === get().browser.activeTabId);
    if (!active) return;
    const browser = active.isLoading
      ? await api.browser.stop(active.id)
      : await api.browser.reload(active.id);
    set({ browser });
  },

  updateSettings: async (patch) => {
    const api = window.octaAPI;
    if (!api) {
      const next = { ...get().settings, ...patch };
      document.documentElement.setAttribute('data-theme', next.theme);
      set({ settings: next });
      return;
    }
    const updated = await api.settings.update(patch);
    document.documentElement.setAttribute('data-theme', updated.theme);
    const privacy = await api.privacy.getSnapshot();
    set({ settings: updated, privacy });
  },

  setCloudApiKey: async (apiKey) => {
    const api = window.octaAPI;
    if (!api) return;
    const updated = await api.settings.setCloudApiKey(apiKey);
    set({ settings: updated });
  },

  toggleBookmark: async (url, title) => {
    const api = window.octaAPI;
    if (!api) return;
    const res = await api.bookmarks.toggle(url, title);
    set({ bookmarks: res.bookmarks });
  },

  refreshPrivacy: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const privacy = await api.privacy.getSnapshot();
    set({ privacy });
  },

  clearBrowsingData: async (options) => {
    const api = window.octaAPI;
    if (!api) return;
    const privacy = await api.privacy.clearData(options);
    const shouldClearHistory = options?.history ?? true;
    const shouldClearSearchHistory = options?.searchHistory ?? true;
    set((state) => ({
      privacy,
      history: shouldClearHistory ? [] : state.history,
      searchHistory: shouldClearSearchHistory ? [] : state.searchHistory
    }));
  },

  setSitePermission: async (origin, permission, decision) => {
    const api = window.octaAPI;
    if (!api) return;
    const privacy = await api.privacy.setSitePermission(origin, permission, decision);
    set({ privacy });
  },

  removeSitePermission: async (origin, permission) => {
    const api = window.octaAPI;
    if (!api) return;
    const privacy = await api.privacy.removeSitePermission(origin, permission);
    set({ privacy });
  },

  respondPermissionPrompt: async (promptId, decision, rememberForSite) => {
    const api = window.octaAPI;
    set((state) => ({
      permissionPrompts: state.permissionPrompts.filter((p) => p.id !== promptId)
    }));
    if (!api) return;
    const privacy = await api.privacy.respondPermissionPrompt(promptId, decision, rememberForSite);
    set({ privacy });
  },

  refreshAICoreHealth: async (checkOllama = false) => {
    const api = window.octaAPI;
    if (!api) return;
    const aiCore = await api.aiCore.getHealth(checkOllama);
    set({ aiCore });
  },

  refreshHistory: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const history = await api.history.list(100);
    set({ history });
  },

  runAISearch: async (input) => {
    const api = window.octaAPI;
    if (!api) return;
    set({ aiSearchLoading: true });
    try {
      const result = await api.search.run(input);
      const searchHistory = await api.search.listHistory(20);
      set({ aiSearchResult: result, searchHistory });
    } finally {
      set({ aiSearchLoading: false });
    }
  },

  refreshSearchHistory: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const searchHistory = await api.search.listHistory(20);
    set({ searchHistory });
  },

  clearSearchHistory: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const searchHistory = await api.search.clearHistory();
    set({ searchHistory });
  },

  toggleSidebar: (open) => {
    set((state) => ({
      sidebarOpen: typeof open === 'boolean' ? open : !state.sidebarOpen
    }));
  },

  toggleAssistantTabSelection: (tabId) => {
    set((state) => {
      const exists = state.selectedAssistantTabIds.includes(tabId);
      return {
        selectedAssistantTabIds: exists
          ? state.selectedAssistantTabIds.filter((id) => id !== tabId)
          : [...state.selectedAssistantTabIds, tabId]
      };
    });
  },

  runAssistantAnalyze: async (input) => {
    const api = window.octaAPI;
    if (!api) return;
    set({ assistantLoading: true });
    try {
      const assistantResult = await api.assistant.analyze(input);
      const privacy = await api.privacy.getSnapshot();
      set({ assistantResult, privacy });
    } finally {
      set({ assistantLoading: false });
    }
  },

  refreshOllamaModels: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const ollamaModels = await api.assistant.listOllamaModels();
    set({ ollamaModels });
  },

  refreshResearchSessions: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const researchSessions = await api.research.listSessions();
    set((state) => ({
      researchSessions,
      activeResearchSessionId:
        researchSessions.some((s) => s.id === state.activeResearchSessionId)
          ? state.activeResearchSessionId
          : (researchSessions[0]?.id ?? null)
    }));
  },

  selectResearchSession: (sessionId) => {
    set({ activeResearchSessionId: sessionId, researchExportPreview: null });
  },

  createResearchSession: async (title) => {
    const api = window.octaAPI;
    if (!api) return;
    const created = await api.research.createSession(title);
    set((state) => ({
      researchSessions: [created, ...state.researchSessions],
      activeResearchSessionId: created.id,
      researchExportPreview: null
    }));
  },

  deleteResearchSession: async (sessionId) => {
    const api = window.octaAPI;
    if (!api) return;
    const researchSessions = await api.research.deleteSession(sessionId);
    set((state) => ({
      researchSessions,
      activeResearchSessionId:
        state.activeResearchSessionId === sessionId
          ? (researchSessions[0]?.id ?? null)
          : state.activeResearchSessionId,
      researchExportPreview: null
    }));
  },

  addTabsToResearchSession: async (sessionId, tabIds) => {
    const api = window.octaAPI;
    if (!api) return;
    const updated = await api.research.addSelectedTabs(sessionId, tabIds);
    if (!updated) return;
    set((state) => ({
      researchSessions: state.researchSessions.map((s) => (s.id === updated.id ? updated : s))
    }));
  },

  toggleResearchSourceExcluded: async (sessionId, sourceId) => {
    const api = window.octaAPI;
    if (!api) return;
    const updated = await api.research.toggleSourceExcluded(sessionId, sourceId);
    if (!updated) return;
    set((state) => ({
      researchSessions: state.researchSessions.map((s) => (s.id === updated.id ? updated : s))
    }));
  },

  removeResearchSource: async (sessionId, sourceId) => {
    const api = window.octaAPI;
    if (!api) return;
    const updated = await api.research.removeSource(sessionId, sourceId);
    if (!updated) return;
    set((state) => ({
      researchSessions: state.researchSessions.map((s) => (s.id === updated.id ? updated : s))
    }));
  },

  analyzeResearchSession: async (input) => {
    const api = window.octaAPI;
    if (!api) return;
    set({ researchLoading: true });
    try {
      const updated = await api.research.analyzeSession(input);
      const privacy = await api.privacy.getSnapshot();
      if (updated) {
        set((state) => ({
          researchSessions: state.researchSessions.map((s) => (s.id === updated.id ? updated : s)),
          privacy
        }));
      }
    } finally {
      set({ researchLoading: false });
    }
  },

  exportResearchSession: async (sessionId) => {
    const api = window.octaAPI;
    if (!api) return;
    const payload = await api.research.exportSession(sessionId);
    set({ researchExportPreview: payload });
  },

  saveResearchExportFile: async (sessionId, format) => {
    const api = window.octaAPI;
    if (!api) return;
    await api.research.saveExportFile(sessionId, format);
  },

  hibernateInactiveTabs: async (force = true) => {
    const api = window.octaAPI;
    if (!api) return 0;
    const count = await api.browser.hibernateInactive(force);
    const metrics = await api.system.getMetrics();
    set({ metrics });
    return count;
  },

  refreshMetrics: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const metrics = await api.system.getMetrics();
    set({ metrics });
  }
}));
