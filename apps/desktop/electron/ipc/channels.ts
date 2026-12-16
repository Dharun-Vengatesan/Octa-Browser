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

  // OCTA Live continuous chat & model/voice configuration
  LIVE_LIST_CONVERSATIONS: 'octa:live:list-conversations',
  LIVE_CREATE_CONVERSATION: 'octa:live:create-conversation',
  LIVE_SEND_MESSAGE: 'octa:live:send-message',
  LIVE_STOP_RESPONSE: 'octa:live:stop-response',
  LIVE_CLEAR_CONVERSATION: 'octa:live:clear-conversation',
  LIVE_DELETE_CONVERSATION: 'octa:live:delete-conversation',
  LIVE_OLLAMA_STATUS: 'octa:live:ollama-status',
  LIVE_GET_VOICE_CONFIG: 'octa:live:get-voice-config',
  LIVE_SAVE_VOICE_CONFIG: 'octa:live:save-voice-config',

  // BrowserActionService & Downloads (Phase 3 & 4)
  ACTION_EXECUTE: 'octa:actions:execute',
  ACTION_LIST_HISTORY: 'octa:actions:list-history',
  ACTION_CLEAR_HISTORY: 'octa:actions:clear-history',
  DOWNLOADS_LIST: 'octa:downloads:list',
  DOWNLOADS_CLEAR: 'octa:downloads:clear',
  DOWNLOADS_DELETE_FILE: 'octa:downloads:delete-file',
  DOWNLOADS_UPDATED: 'octa:downloads:updated',

  // OCTA Autopilot (Phase 5)
  AUTOPILOT_GET_STATE: 'octa:autopilot:get-state',
  AUTOPILOT_SET_ENABLED: 'octa:autopilot:set-enabled',
  AUTOPILOT_START_TASK: 'octa:autopilot:start-task',
  AUTOPILOT_APPROVE_STEP: 'octa:autopilot:approve-step',
  AUTOPILOT_STOP: 'octa:autopilot:stop',
  AUTOPILOT_LIST_HISTORY: 'octa:autopilot:list-history',
  AUTOPILOT_CLEAR_HISTORY: 'octa:autopilot:clear-history',
  AUTOPILOT_STATE_CHANGED: 'octa:autopilot:state-changed',

  // OCTA Intelligence & Scheduled Research (Phase 6)
  INTELLIGENCE_RUN_COMMAND: 'octa:intelligence:run-command',
  SCHEDULER_LIST: 'octa:scheduler:list',
  SCHEDULER_CREATE: 'octa:scheduler:create',
  SCHEDULER_TOGGLE: 'octa:scheduler:toggle',
  SCHEDULER_RUN_NOW: 'octa:scheduler:run-now',
  SCHEDULER_DELETE: 'octa:scheduler:delete',
  SCHEDULER_UPDATED: 'octa:scheduler:updated',

  // Local Voice Pipeline (Phase 7)
  VOICE_GET_STATUS: 'octa:voice:get-status',
  VOICE_TRANSCRIBE: 'octa:voice:transcribe',
  VOICE_SYNTHESIZE: 'octa:voice:synthesize',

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
