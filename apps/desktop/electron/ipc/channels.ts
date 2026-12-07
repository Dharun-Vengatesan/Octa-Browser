export const IPC_CHANNELS = {
  // Browser tab & navigation commands
  BROWSER_GET_STATE: 'octa:browser:get-state',
  BROWSER_NEW_TAB: 'octa:browser:new-tab',
  BROWSER_CLOSE_TAB: 'octa:browser:close-tab',
  BROWSER_SWITCH_TAB: 'octa:browser:switch-tab',
  BROWSER_NAVIGATE: 'octa:browser:navigate',
  BROWSER_GO_BACK: 'octa:browser:go-back',
  BROWSER_GO_FORWARD: 'octa:browser:go-forward',
  BROWSER_RELOAD: 'octa:browser:reload',
  BROWSER_STOP: 'octa:browser:stop',
  BROWSER_SET_BOUNDS: 'octa:browser:set-bounds',
  BROWSER_SET_OVERLAY_OPEN: 'octa:browser:set-overlay-open',
  BROWSER_HIBERNATE_INACTIVE: 'octa:browser:hibernate-inactive',
  BROWSER_STATE_CHANGED: 'octa:browser:state-changed',

  // Window controls
  WINDOW_MINIMIZE: 'octa:window:minimize',
  WINDOW_MAXIMIZE_TOGGLE: 'octa:window:maximize-toggle',
  WINDOW_CLOSE: 'octa:window:close',

  // Settings & storage
  SETTINGS_GET: 'octa:settings:get',
  SETTINGS_UPDATE: 'octa:settings:update',
  SETTINGS_SET_CLOUD_API_KEY: 'octa:settings:set-cloud-api-key',
  BOOKMARKS_LIST: 'octa:bookmarks:list',
  BOOKMARKS_TOGGLE: 'octa:bookmarks:toggle',
  HISTORY_LIST: 'octa:history:list',

  // Privacy & permissions (Phase 2)
  PRIVACY_GET_SNAPSHOT: 'octa:privacy:get-snapshot',
  PRIVACY_CLEAR_DATA: 'octa:privacy:clear-data',
  PRIVACY_SET_SITE_PERMISSION: 'octa:privacy:set-site-permission',
  PRIVACY_REMOVE_SITE_PERMISSION: 'octa:privacy:remove-site-permission',
  PRIVACY_PERMISSION_PROMPT: 'octa:privacy:permission-prompt',
  PRIVACY_RESPOND_PERMISSION_PROMPT: 'octa:privacy:respond-permission-prompt',

  // Private Research Workspace (Phase 5)
  RESEARCH_LIST_SESSIONS: 'octa:research:list-sessions',
  RESEARCH_CREATE_SESSION: 'octa:research:create-session',
  RESEARCH_DELETE_SESSION: 'octa:research:delete-session',
  RESEARCH_ADD_TABS: 'octa:research:add-tabs',
  RESEARCH_TOGGLE_EXCLUDED: 'octa:research:toggle-excluded',
  RESEARCH_REMOVE_SOURCE: 'octa:research:remove-source',
  RESEARCH_ANALYZE: 'octa:research:analyze',
  RESEARCH_EXPORT: 'octa:research:export',
  RESEARCH_SAVE_EXPORT_FILE: 'octa:research:save-export-file',

  // AI Core health, AI search, AI assistant & system versions
  AI_CORE_HEALTH: 'octa:ai-core:health',
  AI_SEARCH_RUN: 'octa:ai-search:run',
  AI_ASSISTANT_ANALYZE: 'octa:ai-assistant:analyze',
  AI_OLLAMA_MODELS: 'octa:ai-assistant:ollama-models',
  SEARCH_HISTORY_LIST: 'octa:search-history:list',
  SEARCH_HISTORY_CLEAR: 'octa:search-history:clear',
  SYSTEM_VERSIONS: 'octa:system:versions',
  SYSTEM_METRICS: 'octa:system:metrics'
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
