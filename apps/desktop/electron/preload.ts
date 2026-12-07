import { contextBridge, ipcRenderer } from 'electron';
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
  SystemMetrics,
  TabInfo,
  ViewportBounds
} from '@octa/shared-types';
import { IPC_CHANNELS } from './ipc/channels';

export interface OctaBridgeAPI {
  browser: {
    getState: () => Promise<BrowserState>;
    newTab: (initialUrl?: string) => Promise<TabInfo>;
    closeTab: (tabId: string) => Promise<BrowserState>;
    switchTab: (tabId: string) => Promise<BrowserState>;
    navigate: (tabId: string, input: string) => Promise<BrowserState>;
    goBack: (tabId: string) => Promise<BrowserState>;
    goForward: (tabId: string) => Promise<BrowserState>;
    reload: (tabId: string) => Promise<BrowserState>;
    stop: (tabId: string) => Promise<BrowserState>;
    setBounds: (bounds: ViewportBounds) => Promise<void>;
    setOverlayOpen: (open: boolean) => Promise<void>;
    hibernateInactive: (force?: boolean) => Promise<number>;
    onStateChanged: (listener: (state: BrowserState) => void) => () => void;
  };
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    close: () => Promise<void>;
  };
  settings: {
    get: () => Promise<AppSettings>;
    update: (patch: Partial<AppSettings>) => Promise<AppSettings>;
    setCloudApiKey: (apiKey: string | null) => Promise<AppSettings>;
  };
  bookmarks: {
    list: () => Promise<BookmarkItem[]>;
    toggle: (url: string, title: string) => Promise<{ bookmarked: boolean; bookmarks: BookmarkItem[] }>;
  };
  history: {
    list: (limit?: number) => Promise<HistoryEntry[]>;
  };
  privacy: {
    getSnapshot: () => Promise<PrivacyRuntimeSnapshot>;
    clearData: (options?: Partial<ClearDataOptions>) => Promise<PrivacyRuntimeSnapshot>;
    setSitePermission: (
      origin: string,
      permission: PermissionKey,
      decision: 'allow' | 'deny'
    ) => Promise<PrivacyRuntimeSnapshot>;
    removeSitePermission: (
      origin: string,
      permission: PermissionKey
    ) => Promise<PrivacyRuntimeSnapshot>;
    onPermissionPrompt: (listener: (prompt: PendingPermissionPrompt) => void) => () => void;
    respondPermissionPrompt: (
      promptId: string,
      decision: 'allow' | 'deny',
      rememberForSite: boolean
    ) => Promise<PrivacyRuntimeSnapshot>;
  };
  aiCore: {
    getHealth: (checkOllama?: boolean) => Promise<AICoreHealth>;
  };
  search: {
    run: (input: AISearchRequestInput) => Promise<AISearchResponse>;
    listHistory: (limit?: number) => Promise<SearchHistoryEntry[]>;
    clearHistory: () => Promise<SearchHistoryEntry[]>;
  };
  assistant: {
    analyze: (input: AssistantAnalyzeInput) => Promise<AssistantAnalyzeResponse>;
    listOllamaModels: () => Promise<OllamaModelsResult>;
  };
  research: {
    listSessions: () => Promise<ResearchSession[]>;
    createSession: (title: string) => Promise<ResearchSession>;
    deleteSession: (sessionId: string) => Promise<ResearchSession[]>;
    addSelectedTabs: (sessionId: string, tabIds: string[]) => Promise<ResearchSession | null>;
    toggleSourceExcluded: (sessionId: string, sourceId: string) => Promise<ResearchSession | null>;
    removeSource: (sessionId: string, sourceId: string) => Promise<ResearchSession | null>;
    analyzeSession: (input: {
      sessionId: string;
      action: ResearchAction;
      prompt: string;
      providerPreference?: ProviderPreference;
      cloudAuthorized?: boolean;
    }) => Promise<ResearchSession | null>;
    exportSession: (sessionId: string) => Promise<ResearchExportPayload | null>;
    saveExportFile: (
      sessionId: string,
      format: 'markdown' | 'json'
    ) => Promise<{ saved: boolean; filePath: string | null }>;
  };
  system: {
    getVersions: () => Promise<RuntimeVersions>;
    getMetrics: () => Promise<SystemMetrics>;
  };
}

const octaAPI: OctaBridgeAPI = {
  browser: {
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_GET_STATE),
    newTab: (initialUrl) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_NEW_TAB, initialUrl),
    closeTab: (tabId) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_CLOSE_TAB, tabId),
    switchTab: (tabId) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_SWITCH_TAB, tabId),
    navigate: (tabId, input) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_NAVIGATE, tabId, input),
    goBack: (tabId) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_GO_BACK, tabId),
    goForward: (tabId) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_GO_FORWARD, tabId),
    reload: (tabId) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_RELOAD, tabId),
    stop: (tabId) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_STOP, tabId),
    setBounds: (bounds) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_SET_BOUNDS, bounds),
    setOverlayOpen: (open) => ipcRenderer.invoke(IPC_CHANNELS.BROWSER_SET_OVERLAY_OPEN, open),
    hibernateInactive: (force = true) =>
      ipcRenderer.invoke(IPC_CHANNELS.BROWSER_HIBERNATE_INACTIVE, force),
    onStateChanged: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, state: BrowserState) => listener(state);
      ipcRenderer.on(IPC_CHANNELS.BROWSER_STATE_CHANGED, wrapped);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.BROWSER_STATE_CHANGED, wrapped);
      };
    }
  },
  window: {
    minimize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
    toggleMaximize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MAXIMIZE_TOGGLE),
    close: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
    update: (patch) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch),
    setCloudApiKey: (apiKey) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_SET_CLOUD_API_KEY, apiKey)
  },
  bookmarks: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_LIST),
    toggle: (url, title) => ipcRenderer.invoke(IPC_CHANNELS.BOOKMARKS_TOGGLE, url, title)
  },
  history: {
    list: (limit) => ipcRenderer.invoke(IPC_CHANNELS.HISTORY_LIST, limit)
  },
  privacy: {
    getSnapshot: () => ipcRenderer.invoke(IPC_CHANNELS.PRIVACY_GET_SNAPSHOT),
    clearData: (options) => ipcRenderer.invoke(IPC_CHANNELS.PRIVACY_CLEAR_DATA, options),
    setSitePermission: (origin, permission, decision) =>
      ipcRenderer.invoke(IPC_CHANNELS.PRIVACY_SET_SITE_PERMISSION, origin, permission, decision),
    removeSitePermission: (origin, permission) =>
      ipcRenderer.invoke(IPC_CHANNELS.PRIVACY_REMOVE_SITE_PERMISSION, origin, permission),
    onPermissionPrompt: (listener) => {
      const wrapped = (_event: Electron.IpcRendererEvent, prompt: PendingPermissionPrompt) =>
        listener(prompt);
      ipcRenderer.on(IPC_CHANNELS.PRIVACY_PERMISSION_PROMPT, wrapped);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.PRIVACY_PERMISSION_PROMPT, wrapped);
      };
    },
    respondPermissionPrompt: (promptId, decision, rememberForSite) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.PRIVACY_RESPOND_PERMISSION_PROMPT,
        promptId,
        decision,
        rememberForSite
      )
  },
  aiCore: {
    getHealth: (checkOllama = false) => ipcRenderer.invoke(IPC_CHANNELS.AI_CORE_HEALTH, checkOllama)
  },
  search: {
    run: (input) => ipcRenderer.invoke(IPC_CHANNELS.AI_SEARCH_RUN, input),
    listHistory: (limit) => ipcRenderer.invoke(IPC_CHANNELS.SEARCH_HISTORY_LIST, limit),
    clearHistory: () => ipcRenderer.invoke(IPC_CHANNELS.SEARCH_HISTORY_CLEAR)
  },
  assistant: {
    analyze: (input) => ipcRenderer.invoke(IPC_CHANNELS.AI_ASSISTANT_ANALYZE, input),
    listOllamaModels: () => ipcRenderer.invoke(IPC_CHANNELS.AI_OLLAMA_MODELS)
  },
  research: {
    listSessions: () => ipcRenderer.invoke(IPC_CHANNELS.RESEARCH_LIST_SESSIONS),
    createSession: (title) => ipcRenderer.invoke(IPC_CHANNELS.RESEARCH_CREATE_SESSION, title),
    deleteSession: (sessionId) => ipcRenderer.invoke(IPC_CHANNELS.RESEARCH_DELETE_SESSION, sessionId),
    addSelectedTabs: (sessionId, tabIds) =>
      ipcRenderer.invoke(IPC_CHANNELS.RESEARCH_ADD_TABS, sessionId, tabIds),
    toggleSourceExcluded: (sessionId, sourceId) =>
      ipcRenderer.invoke(IPC_CHANNELS.RESEARCH_TOGGLE_EXCLUDED, sessionId, sourceId),
    removeSource: (sessionId, sourceId) =>
      ipcRenderer.invoke(IPC_CHANNELS.RESEARCH_REMOVE_SOURCE, sessionId, sourceId),
    analyzeSession: (input) => ipcRenderer.invoke(IPC_CHANNELS.RESEARCH_ANALYZE, input),
    exportSession: (sessionId) => ipcRenderer.invoke(IPC_CHANNELS.RESEARCH_EXPORT, sessionId),
    saveExportFile: (sessionId, format) =>
      ipcRenderer.invoke(IPC_CHANNELS.RESEARCH_SAVE_EXPORT_FILE, sessionId, format)
  },
  system: {
    getVersions: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_VERSIONS),
    getMetrics: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_METRICS)
  }
};

contextBridge.exposeInMainWorld('octaAPI', octaAPI);
