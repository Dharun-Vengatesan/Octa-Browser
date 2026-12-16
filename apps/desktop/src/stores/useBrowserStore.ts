import { create } from 'zustand';
import type {
  AICoreHealth,
  AISearchRequestInput,
  AISearchResponse,
  AppSettings,
  AssistantAnalyzeInput,
  AssistantAnalyzeResponse,
  AutomationHistoryEntry,
  AutopilotTaskState,
  BookmarkItem,
  BrowserActionRecord,
  BrowserActionRequest,
  BrowserActionResult,
  BrowserState,
  ClearDataOptions,
  DownloadEntry,
  HistoryEntry,
  IntelligenceCommandResult,
  LiveConversation,
  OllamaModelsResult,
  OllamaStatus,
  PendingPermissionPrompt,
  PermissionKey,
  PrivacyRuntimeSnapshot,
  ProviderPreference,
  ResearchAction,
  ResearchExportPayload,
  ResearchSession,
  RuntimeVersions,
  ScheduledResearchTask,
  ScheduledTaskType,
  SearchHistoryEntry,
  SystemMetrics,
  VoiceConfiguration,
  VoicePipelineStatus,
  VoiceTranscribeResult
} from '@octa/shared-types';
import { DEFAULT_SETTINGS, INTERNAL_URLS } from '@octa/shared-config';
import { playBase64Wav, stopActiveAudio } from '../utils/audioRecorder';

let autopilotSeq = 0;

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
  liveConversations: LiveConversation[];
  activeConversationId: string | null;
  liveLoading: boolean;
  ollamaStatus: OllamaStatus;
  voiceConfig: VoiceConfiguration;
  voiceStatus: VoicePipelineStatus;
  voiceSpeaking: boolean;
  voiceNote: string | null;
  downloads: DownloadEntry[];
  browserActionHistory: BrowserActionRecord[];
  lastActionResult: BrowserActionResult | null;
  autopilotState: AutopilotTaskState;
  automationHistory: AutomationHistoryEntry[];
  lastIntelligenceResult: IntelligenceCommandResult | null;
  scheduledTasks: ScheduledResearchTask[];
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
  selectLiveConversation: (conversationId: string) => void;
  createLiveConversation: (title?: string) => Promise<LiveConversation | null>;
  sendLiveMessage: (message: string) => Promise<void>;
  stopLiveResponse: () => Promise<void>;
  clearLiveConversation: (conversationId: string) => Promise<void>;
  deleteLiveConversation: (conversationId: string) => Promise<void>;
  refreshOllamaStatus: () => Promise<void>;
  saveVoiceConfig: (patch: Partial<VoiceConfiguration>) => Promise<void>;
  refreshVoiceStatus: () => Promise<void>;
  transcribeAndSendVoice: (audioBase64: string) => Promise<VoiceTranscribeResult | null>;
  speakText: (text: string) => Promise<void>;
  stopVoiceOutput: () => void;
  setVoiceNote: (note: string | null) => void;
  executeBrowserAction: (req: BrowserActionRequest) => Promise<BrowserActionResult | null>;
  refreshBrowserActionHistory: () => Promise<void>;
  clearBrowserActionHistory: () => Promise<void>;
  refreshDownloads: () => Promise<void>;
  clearDownloads: () => Promise<void>;
  deleteDownloadFile: (downloadId: string) => Promise<void>;
  setAutopilotEnabled: (enabled: boolean) => Promise<void>;
  startAutopilotTask: (instruction: string) => Promise<void>;
  approveAutopilotStep: (approved: boolean) => Promise<void>;
  emergencyStopAutopilot: () => Promise<void>;
  refreshAutomationHistory: () => Promise<void>;
  clearAutomationHistory: () => Promise<void>;
  runIntelligenceCommand: (
    command: string,
    providerPreference?: ProviderPreference,
    cloudAuthorized?: boolean
  ) => Promise<IntelligenceCommandResult | null>;
  createScheduledTask: (input: {
    title: string;
    taskType: ScheduledTaskType;
    target: string;
    intervalMinutes: number;
  }) => Promise<void>;
  toggleScheduledTask: (taskId: string, enabled: boolean) => Promise<void>;
  runScheduledTaskNow: (taskId: string) => Promise<void>;
  deleteScheduledTask: (taskId: string) => Promise<void>;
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
  aiProviderName: 'Ollama (qwen2.5:1.5b)',
  processingLocation: 'local',
  searchProvider: 'duckduckgo',
  trackerGuardEnabled: true,
  cookiePolicy: 'block_third_party',
  blockedRequestsCount: 0,
  allowedRequestsCount: 0,
  cookiesStrippedCount: 0,
  strippedParamsCount: 0,
  blockedDownloadsCount: 0,
  recentBlockedDomains: [],
  recentRequests: [],
  recentSecurityAlerts: [],
  latestHeaderAudit: null,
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
  liveConversations: [],
  activeConversationId: null,
  liveLoading: false,
  ollamaStatus: {
    ollamaReachable: false,
    endpoint: DEFAULT_SETTINGS.ollamaEndpoint,
    configuredModel: DEFAULT_SETTINGS.preferredLocalModel,
    modelAvailable: false,
    availableModels: []
  },
  voiceConfig: {
    micEnabled: false,
    ttsEnabled: false,
    ttsVoice: 'en_US-lessac-medium',
    silenceMs: 1200,
    updatedAt: ''
  },
  voiceStatus: {
    sttAvailable: false,
    ttsAvailable: false,
    sttEngine: 'whisper.cpp (not probed)',
    ttsEngine: 'piper-tts (not probed)',
    vadMode: 'energy-rms',
    warnings: []
  },
  voiceSpeaking: false,
  voiceNote: null,
  downloads: [],
  browserActionHistory: [],
  lastActionResult: null,
  autopilotState: {
    enabled: false,
    taskId: null,
    instruction: '',
    plannerUsed: '',
    status: 'idle',
    currentStepIndex: -1,
    steps: [],
    rejectedSteps: [],
    warnings: [],
    error: null
  },
  automationHistory: [],
  lastIntelligenceResult: null,
  scheduledTasks: [],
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

    const unsubscribeDownloads = api.downloads.onUpdated((downloads) => {
      set({ downloads });
    });

    const unsubscribeAutopilot = api.autopilot.onStateChanged((autopilotState) => {
      autopilotSeq += 1;
      set({ autopilotState });
      void api.autopilot.listHistory(60).then((automationHistory) => {
        set({ automationHistory });
      });
    });

    const unsubscribeScheduler = api.scheduler.onUpdated((scheduledTasks) => {
      set({ scheduledTasks });
    });

    const [
      browser,
      settings,
      bookmarks,
      searchHistory,
      researchSessions,
      liveConversations,
      ollamaStatus,
      voiceConfig,
      voiceStatus,
      downloads,
      browserActionHistory,
      autopilotState,
      automationHistory,
      scheduledTasks,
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
      api.live.listConversations(),
      api.live.getOllamaStatus(),
      api.live.getVoiceConfig(),
      api.voice.getStatus(),
      api.downloads.list(),
      api.actions.listHistory(60),
      api.autopilot.getState(),
      api.autopilot.listHistory(60),
      api.scheduler.listTasks(),
      api.privacy.getSnapshot(),
      api.system.getVersions(),
      api.system.getMetrics(),
      api.aiCore.getHealth(true)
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
      liveConversations,
      activeConversationId: liveConversations[0]?.id ?? null,
      ollamaStatus,
      voiceConfig,
      voiceStatus,
      downloads,
      browserActionHistory,
      autopilotState,
      automationHistory,
      scheduledTasks,
      privacy,
      versions,
      metrics,
      aiCore
    });

    let pollCount = 0;
    const intervalId = window.setInterval(async () => {
      pollCount += 1;
      const prev = get().aiCore;
      const shouldProbeOllama = !prev.reachable || pollCount % 3 === 0;
      const [nextPrivacy, nextHealth] = await Promise.all([
        api.privacy.getSnapshot(),
        api.aiCore.getHealth(shouldProbeOllama)
      ]);

      const mergedHealth = shouldProbeOllama
        ? nextHealth
        : {
            ...nextHealth,
            ollamaReachable: prev.ollamaReachable,
            ollamaModels: prev.ollamaModels
          };

      if (shouldProbeOllama && nextHealth.reachable) {
        const [nextOllamaStatus, nextModels] = await Promise.all([
          api.live.getOllamaStatus(),
          api.assistant.listOllamaModels()
        ]);
        set({
          privacy: nextPrivacy,
          aiCore: mergedHealth,
          ollamaStatus: nextOllamaStatus,
          ollamaModels: nextModels
        });
      } else {
        set({ privacy: nextPrivacy, aiCore: mergedHealth });
      }
    }, 3000);

    return () => {
      unsubscribeState();
      unsubscribePrompt();
      unsubscribeDownloads();
      unsubscribeAutopilot();
      unsubscribeScheduler();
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

    if (
      patch.ollamaEndpoint !== undefined ||
      patch.preferredLocalModel !== undefined ||
      patch.aiMode !== undefined
    ) {
      const [aiCore, ollamaStatus, ollamaModels] = await Promise.all([
        api.aiCore.getHealth(true),
        api.live.getOllamaStatus(),
        api.assistant.listOllamaModels()
      ]);
      set({ aiCore, ollamaStatus, ollamaModels });
    }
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
    const prev = get().aiCore;
    const next = await api.aiCore.getHealth(checkOllama);
    const aiCore = checkOllama
      ? next
      : {
          ...next,
          ollamaReachable: prev.ollamaReachable,
          ollamaModels: prev.ollamaModels
        };
    if (checkOllama) {
      const [ollamaStatus, ollamaModels] = await Promise.all([
        api.live.getOllamaStatus(),
        api.assistant.listOllamaModels()
      ]);
      set({ aiCore, ollamaStatus, ollamaModels });
    } else {
      set({ aiCore });
    }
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
  },

  selectLiveConversation: (conversationId) => {
    set({ activeConversationId: conversationId });
  },

  createLiveConversation: async (title) => {
    const api = window.octaAPI;
    if (!api) return null;
    const created = await api.live.createConversation(title);
    set((state) => ({
      liveConversations: [created, ...state.liveConversations],
      activeConversationId: created.id
    }));
    return created;
  },

  sendLiveMessage: async (message) => {
    const api = window.octaAPI;
    if (!api || !message.trim()) return;

    let convId = get().activeConversationId;
    if (!convId) {
      const created = await api.live.createConversation('New Conversation');
      set((state) => ({
        liveConversations: [created, ...state.liveConversations],
        activeConversationId: created.id
      }));
      convId = created.id;
    }

    set({ liveLoading: true });
    try {
      const result = await api.live.sendMessage({
        conversationId: convId,
        message: message.trim(),
        selectedTabIds: get().selectedAssistantTabIds
      });
      const privacy = await api.privacy.getSnapshot();
      set((state) => ({
        liveConversations: state.liveConversations.map((c) =>
          c.id === result.conversation.id ? result.conversation : c
        ),
        privacy
      }));
      const lastAssistant = [...result.conversation.messages]
        .reverse()
        .find((m) => m.role === 'assistant');
      if (lastAssistant && get().voiceConfig.ttsEnabled) {
        void get().speakText(lastAssistant.content);
      }
    } finally {
      set({ liveLoading: false });
    }
  },

  stopLiveResponse: async () => {
    const api = window.octaAPI;
    const convId = get().activeConversationId;
    if (!api || !convId) return;
    await api.live.stopResponse(convId);
    set({ liveLoading: false });
  },

  clearLiveConversation: async (conversationId) => {
    const api = window.octaAPI;
    if (!api) return;
    const cleared = await api.live.clearConversation(conversationId);
    if (!cleared) return;
    set((state) => ({
      liveConversations: state.liveConversations.map((c) =>
        c.id === cleared.id ? cleared : c
      )
    }));
  },

  deleteLiveConversation: async (conversationId) => {
    const api = window.octaAPI;
    if (!api) return;
    const liveConversations = await api.live.deleteConversation(conversationId);
    set((state) => ({
      liveConversations,
      activeConversationId:
        state.activeConversationId === conversationId
          ? (liveConversations[0]?.id ?? null)
          : state.activeConversationId
    }));
  },

  refreshOllamaStatus: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const ollamaStatus = await api.live.getOllamaStatus();
    set({ ollamaStatus });
  },

  saveVoiceConfig: async (patch) => {
    const api = window.octaAPI;
    if (!api) return;
    const voiceConfig = await api.live.saveVoiceConfig(patch);
    set({ voiceConfig });
    const voiceStatus = await api.voice.getStatus();
    set({ voiceStatus });
  },

  refreshVoiceStatus: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const voiceStatus = await api.voice.getStatus();
    set({ voiceStatus });
  },

  transcribeAndSendVoice: async (audioBase64) => {
    const api = window.octaAPI;
    if (!api) return null;
    const result = await api.voice.transcribeAudio(audioBase64);
    if (!result.available || !result.vadDetectedSpeech || !result.transcript.trim()) {
      set({
        voiceNote:
          result.fallbackReason ?? 'No speech transcript captured by local whisper.cpp.'
      });
      return result;
    }
    set({ voiceNote: null });
    await get().sendLiveMessage(result.transcript.trim());
    return result;
  },

  speakText: async (text) => {
    const api = window.octaAPI;
    if (!api || !get().voiceConfig.ttsEnabled) return;
    const res = await api.voice.synthesizeSpeech(text);
    if (!res.available || !res.audioBase64) {
      set({
        voiceSpeaking: false,
        voiceNote: res.fallbackReason ?? 'Piper TTS is not installed locally.'
      });
      return;
    }
    set({ voiceSpeaking: true, voiceNote: null });
    try {
      await playBase64Wav(res.audioBase64, res.mimeType, () => {
        set({ voiceSpeaking: false });
      });
    } catch {
      set({ voiceSpeaking: false });
    }
  },

  stopVoiceOutput: () => {
    stopActiveAudio();
    set({ voiceSpeaking: false });
  },

  setVoiceNote: (note) => {
    set({ voiceNote: note });
  },

  executeBrowserAction: async (req) => {
    const api = window.octaAPI;
    if (!api) return null;
    const lastActionResult = await api.actions.execute(req);
    const browserActionHistory = await api.actions.listHistory(60);
    set({ lastActionResult, browserActionHistory });
    return lastActionResult;
  },

  refreshBrowserActionHistory: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const browserActionHistory = await api.actions.listHistory(60);
    set({ browserActionHistory });
  },

  clearBrowserActionHistory: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const browserActionHistory = await api.actions.clearHistory();
    set({ browserActionHistory });
  },

  refreshDownloads: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const downloads = await api.downloads.list();
    set({ downloads });
  },

  clearDownloads: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const downloads = await api.downloads.clear();
    set({ downloads });
  },

  deleteDownloadFile: async (downloadId) => {
    const api = window.octaAPI;
    if (!api) return;
    const downloads = await api.downloads.deleteFile(downloadId);
    set({ downloads });
  },

  setAutopilotEnabled: async (enabled) => {
    const api = window.octaAPI;
    if (!api) return;
    const seqBefore = autopilotSeq;
    const autopilotState = await api.autopilot.setEnabled(enabled);
    if (autopilotSeq === seqBefore) {
      set({ autopilotState });
    }
  },

  startAutopilotTask: async (instruction) => {
    const api = window.octaAPI;
    if (!api) return;
    const seqBefore = autopilotSeq;
    const autopilotState = await api.autopilot.startTask(instruction);
    if (autopilotSeq === seqBefore) {
      set({ autopilotState });
    }
  },

  approveAutopilotStep: async (approved) => {
    const api = window.octaAPI;
    if (!api) return;
    const seqBefore = autopilotSeq;
    const autopilotState = await api.autopilot.approveStep(approved);
    if (autopilotSeq === seqBefore) {
      set({ autopilotState });
    }
  },

  emergencyStopAutopilot: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const autopilotState = await api.autopilot.emergencyStop();
    const automationHistory = await api.autopilot.listHistory(60);
    set({ autopilotState, automationHistory });
  },

  refreshAutomationHistory: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const automationHistory = await api.autopilot.listHistory(60);
    set({ automationHistory });
  },

  clearAutomationHistory: async () => {
    const api = window.octaAPI;
    if (!api) return;
    const automationHistory = await api.autopilot.clearHistory();
    set({ automationHistory, browserActionHistory: [] });
  },

  runIntelligenceCommand: async (command, providerPreference = 'auto', cloudAuthorized = false) => {
    const api = window.octaAPI;
    if (!api) return null;
    set({ liveLoading: true });
    try {
      const res = await api.intelligence.runCommand({
        command,
        selectedTabIds: get().selectedAssistantTabIds,
        conversationId: get().activeConversationId,
        activeSessionId: get().activeResearchSessionId,
        providerPreference,
        cloudAuthorized
      });
      if (!res) {
        set({ liveLoading: false });
        return null;
      }

      const conv = res.conversation;
      const sessions = res.createdSessionId
        ? await api.research.listSessions()
        : get().researchSessions;

      set((state) => {
        const exists = conv ? state.liveConversations.some((c) => c.id === conv.id) : false;
        const liveConversations = conv
          ? exists
            ? state.liveConversations.map((c) => (c.id === conv.id ? conv : c))
            : [conv, ...state.liveConversations]
          : state.liveConversations;
        return {
          liveLoading: false,
          lastIntelligenceResult: res,
          liveConversations,
          activeConversationId: conv ? conv.id : state.activeConversationId,
          researchSessions: sessions,
          activeResearchSessionId: res.createdSessionId ?? state.activeResearchSessionId
        };
      });
      return res;
    } catch {
      set({ liveLoading: false });
      return null;
    }
  },

  createScheduledTask: async (input) => {
    const api = window.octaAPI;
    if (!api) return;
    const scheduledTasks = await api.scheduler.createTask(input);
    set({ scheduledTasks });
  },

  toggleScheduledTask: async (taskId, enabled) => {
    const api = window.octaAPI;
    if (!api) return;
    const scheduledTasks = await api.scheduler.toggleTask(taskId, enabled);
    set({ scheduledTasks });
  },

  runScheduledTaskNow: async (taskId) => {
    const api = window.octaAPI;
    if (!api) return;
    const scheduledTasks = await api.scheduler.runNow(taskId);
    const researchSessions = await api.research.listSessions();
    set({ scheduledTasks, researchSessions });
  },

  deleteScheduledTask: async (taskId) => {
    const api = window.octaAPI;
    if (!api) return;
    const scheduledTasks = await api.scheduler.deleteTask(taskId);
    set({ scheduledTasks });
  }
}));
