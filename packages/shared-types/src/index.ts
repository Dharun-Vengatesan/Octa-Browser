export type AIMode = 'local' | 'cloud' | 'hybrid' | 'offline';

export type SearchProviderId = 'duckduckgo' | 'brave' | 'startpage' | 'google';

export type ThemeMode = 'obsidian' | 'daylight';

export type PermissionPolicy = 'deny' | 'ask' | 'allow';

export type PermissionKey =
  | 'geolocation'
  | 'notifications'
  | 'media'
  | 'midi'
  | 'clipboardRead';

export type PermissionPolicies = Record<PermissionKey, PermissionPolicy>;

export type CookiePolicy = 'allow_all' | 'block_third_party' | 'block_all';

export type DohProviderId = 'system' | 'quad9' | 'cloudflare' | 'mullvad';

export interface SitePermissionOverride {
  origin: string;
  permission: PermissionKey;
  decision: 'allow' | 'deny';
  updatedAt: string;
}

export interface PendingPermissionPrompt {
  id: string;
  tabId: string;
  origin: string;
  permission: PermissionKey;
  rawPermission: string;
  createdAt: string;
}

export interface ClearDataOptions {
  cache: boolean;
  cookiesAndStorage: boolean;
  history: boolean;
  searchHistory: boolean;
  sitePermissions: boolean;
  telemetry: boolean;
}

export interface SearchHistoryEntry {
  id: string;
  query: string;
  searchProvider: SearchProviderId;
  aiMode: AIMode;
  createdAt: string;
}

export interface AISearchRequestInput {
  query: string;
  cloudAuthorized?: boolean;
  useDemoFallback?: boolean;
  maxSources?: number;
}

export interface AISearchResultItem {
  index: number;
  title: string;
  url: string;
  snippet: string;
  domain: string;
  score: number;
  isDemo: boolean;
}

export interface ExtractedSource {
  index: number;
  title: string;
  url: string;
  domain: string;
  excerpt: string;
  keySentences: string[];
  fetchStatus: 'extracted' | 'snippet-only' | 'failed' | 'demo';
  isDemo: boolean;
}

export interface AnswerClaim {
  text: string;
  claimType: 'source-grounded' | 'synthesis' | 'uncertainty';
  citationIndices: number[];
  verified: boolean;
  supportingQuote?: string | null;
}

export interface SearchDisclosure {
  aiMode: AIMode;
  aiProviderUsed: string;
  inferenceLocation: 'local' | 'cloud' | 'extractive-local' | 'none';
  searchProviderUsed: string;
  searchContactedExternal: boolean;
  demoMode: boolean;
  warnings: string[];
}

export interface AISearchResponse {
  query: string;
  normalizedQuery: string;
  intent: string;
  results: AISearchResultItem[];
  extractedSources: ExtractedSource[];
  claims: AnswerClaim[];
  summaryMarkdown: string;
  uncertaintyNote?: string | null;
  disclosure: SearchDisclosure;
  latencyMs: number;
}

export interface RequestLogEntry {
  id: string;
  tabId?: string;
  hostname: string;
  origin: string;
  resourceType: string;
  action: 'allowed' | 'blocked';
  reason?: string;
  thirdParty: boolean;
  cookieStripped: boolean;
  timestamp: string;
}

export interface ExternalServiceSummary {
  hostname: string;
  category: 'website' | 'search' | 'tracker' | 'ai-cloud';
  allowedCount: number;
  blockedCount: number;
  cookiesStrippedCount: number;
  lastSeenAt: string;
}

export interface TabInfo {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  isLoading: boolean;
  isHibernated: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  isInternal: boolean;
  isSecure: boolean;
  lastError?: string | null;
}

export interface SystemMetrics {
  processCount: number;
  totalWorkingSetMb: number;
  mainRssMb: number;
  activeTabsCount: number;
  hibernatedTabsCount: number;
}

export interface BrowserState {
  tabs: TabInfo[];
  activeTabId: string;
  isMaximized: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  homepageUrl: string;
  searchProvider: SearchProviderId;
  aiMode: AIMode;
  ollamaEndpoint: string;
  preferredLocalModel: string;
  maxContextChars: number;
  cloudEndpoint: string;
  cloudModel: string;
  hasCloudApiKey: boolean;
  trackerGuardEnabled: boolean;
  cookiePolicy: CookiePolicy;
  sendDoNotTrack: boolean;
  httpsOnlyMode: boolean;
  dohProvider: DohProviderId;
  webrtcIpLock: boolean;
  saveBrowsingHistory: boolean;
  saveSearchHistory: boolean;
  preferAISearchFromHome: boolean;
  autoHibernateMinutes: number;
  permissions: PermissionPolicies;
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  createdAt: string;
}

export interface HistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: string;
}

export interface PermissionEvent {
  id: string;
  origin: string;
  permission: string;
  decision: 'allowed' | 'denied';
  source: 'site-override' | 'global-policy' | 'user-prompt' | 'fallback';
  timestamp: string;
}

export interface SecurityHeaderAudit {
  url: string;
  isHttps: boolean;
  csp: boolean;
  hsts: boolean;
  xFrameOptions: boolean;
  xContentTypeOptions: boolean;
  referrerPolicy: boolean;
  permissionsPolicy: boolean;
  auditedAt: string;
}

export interface SecurityDefenseAlert {
  id: string;
  category:
    | 'html-smuggling'
    | 'dangerous-download'
    | 'cryptominer'
    | 'tracking-param'
    | 'https-upgrade';
  severity: 'high' | 'medium' | 'info';
  detail: string;
  target: string;
  timestamp: string;
}

export interface PrivacyRuntimeSnapshot {
  aiMode: AIMode;
  aiProviderName: string;
  processingLocation: 'local' | 'none' | 'cloud';
  searchProvider: SearchProviderId;
  trackerGuardEnabled: boolean;
  cookiePolicy: CookiePolicy;
  blockedRequestsCount: number;
  allowedRequestsCount: number;
  cookiesStrippedCount: number;
  strippedParamsCount: number;
  blockedDownloadsCount: number;
  recentBlockedDomains: string[];
  recentRequests: RequestLogEntry[];
  recentSecurityAlerts: SecurityDefenseAlert[];
  latestHeaderAudit: SecurityHeaderAudit | null;
  externalServices: ExternalServiceSummary[];
  recentPermissionEvents: PermissionEvent[];
  sitePermissions: SitePermissionOverride[];
  activeOriginPermissions: Array<{
    permission: PermissionKey;
    effective: PermissionPolicy;
    source: 'site-override' | 'global-policy';
  }>;
  activeTabOrigin: string | null;
  sessionPartition: string;
  webpageContentSharedWithAI: boolean;
  aiSharedOrigins: string[];
}

export interface AICoreHealth {
  reachable: boolean;
  status: 'ok' | 'unavailable' | 'starting';
  service: string;
  version: string;
  bindHost: string;
  port: number;
  authenticated: boolean;
  aiMode: AIMode;
  ollamaReachable: boolean;
  ollamaModels: string[];
  checkedAt: string;
  error?: string;
}

export interface RuntimeVersions {
  octa: string;
  electron: string;
  chromium: string;
  node: string;
  v8: string;
  platform: string;
  arch: string;
}

export type AssistantTaskType = 'summarize' | 'qa' | 'key_points' | 'explain';

export type ProviderPreference = 'auto' | 'local' | 'cloud';

export interface SelectedPageContext {
  tabId: string;
  title: string;
  url: string;
  text: string;
}

export interface AssistantAnalyzeInput {
  prompt: string;
  task: AssistantTaskType;
  providerPreference?: ProviderPreference;
  selectedTabIds: string[];
  cloudAuthorized?: boolean;
}

export interface AssistantAnalyzeResponse {
  answer: string;
  claims: AnswerClaim[];
  providerUsed: string;
  inferenceLocation: 'local' | 'cloud' | 'extractive-local' | 'none';
  modelUsed: string;
  pagesProcessed: string[];
  fallbackUsed: boolean;
  fallbackReason?: string | null;
  requiresUserDecision: boolean;
  warnings: string[];
  latencyMs: number;
}

export interface OllamaModelsResult {
  reachable: boolean;
  endpoint: string;
  models: string[];
}

export type ResearchAction = 'summarize' | 'compare' | 'qa';

export interface ResearchComparisonRow {
  topic: string;
  agreement: string;
  differences: string;
  citationIndices: number[];
}

export interface ResearchCitation {
  index: number;
  title: string;
  url: string;
  excerpt: string;
  supportingClaimsCount: number;
}

export interface ResearchSourceRecord {
  id: string;
  tabId?: string | null;
  title: string;
  url: string;
  excerpt: string;
  text: string;
  excluded: boolean;
  addedAt: string;
}

export interface ResearchRunRecord {
  id: string;
  action: ResearchAction;
  prompt: string;
  answer: string;
  claims: AnswerClaim[];
  comparisonMatrix: ResearchComparisonRow[];
  citations: ResearchCitation[];
  providerUsed: string;
  inferenceLocation: 'local' | 'cloud' | 'extractive-local' | 'none';
  sourcesProcessed: string[];
  fallbackUsed: boolean;
  fallbackReason?: string | null;
  requiresUserDecision: boolean;
  warnings: string[];
  latencyMs: number;
  createdAt: string;
}

export interface ResearchSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  sources: ResearchSourceRecord[];
  runs: ResearchRunRecord[];
}

export interface ResearchExportPayload {
  markdown: string;
  json: string;
  suggestedFilename: string;
}

export interface LiveMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  modelUsed?: string | null;
  inferenceLocation?: 'local' | 'extractive-local' | 'none' | null;
  pagesProcessed: string[];
  errorStatus?: string | null;
  createdAt: string;
}

export interface LiveConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: LiveMessage[];
}

export interface LiveChatSendInput {
  conversationId: string;
  message: string;
  selectedTabIds: string[];
}

export interface LiveChatResult {
  conversation: LiveConversation;
  ollamaReachable: boolean;
  modelAvailable: boolean;
  fallbackUsed: boolean;
  fallbackReason?: string | null;
  aborted?: boolean;
}

export interface OllamaStatus {
  ollamaReachable: boolean;
  endpoint: string;
  configuredModel: string;
  modelAvailable: boolean;
  availableModels: string[];
}

export interface VoiceConfiguration {
  micEnabled: boolean;
  ttsEnabled: boolean;
  ttsVoice: string;
  silenceMs: number;
  updatedAt: string;
}

export interface VoicePipelineStatus {
  sttAvailable: boolean;
  ttsAvailable: boolean;
  sttEngine: string;
  ttsEngine: string;
  vadMode: 'silero-vad' | 'energy-rms';
  sttBinaryPath?: string | null;
  sttModelPath?: string | null;
  ttsBinaryPath?: string | null;
  ttsModelPath?: string | null;
  warnings: string[];
}

export interface VoiceTranscribeResult {
  available: boolean;
  vadDetectedSpeech: boolean;
  transcript: string;
  sttEngine: string;
  vadMode: 'silero-vad' | 'energy-rms';
  fallbackReason?: string | null;
  latencyMs: number;
}

export interface VoiceSynthesizeResult {
  available: boolean;
  audioBase64?: string | null;
  mimeType: string;
  ttsEngine: string;
  fallbackReason?: string | null;
  latencyMs: number;
}

export interface PageHeading {
  level: number;
  text: string;
}

export interface PageLink {
  text: string;
  href: string;
}

export interface PageContextSnapshot {
  tabId: string;
  title: string;
  url: string;
  text: string;
  headings: PageHeading[];
  links: PageLink[];
}

export type BrowserActionType =
  | 'navigate'
  | 'back'
  | 'forward'
  | 'reload'
  | 'scroll'
  | 'click'
  | 'fill'
  | 'find_in_page'
  | 'screenshot'
  | 'extract_context';

export interface BrowserActionRequest {
  tabId?: string;
  action: BrowserActionType;
  url?: string;
  direction?: 'up' | 'down' | 'top' | 'bottom';
  amountPx?: number;
  target?: string;
  value?: string;
  confirmed?: boolean;
}

export interface BrowserActionResult {
  success: boolean;
  action: BrowserActionType;
  message: string;
  requiresConfirmation?: boolean;
  confirmationReason?: string;
  screenshotDataUrl?: string;
  pageContext?: PageContextSnapshot;
  matchesFound?: number;
}

export interface BrowserActionRecord {
  id: string;
  tabId: string;
  actionType: BrowserActionType;
  target: string;
  status: 'succeeded' | 'blocked' | 'confirmation_required' | 'failed';
  detail: string;
  createdAt: string;
}

export interface DownloadEntry {
  id: string;
  filename: string;
  url: string;
  savePath: string;
  totalBytes: number;
  receivedBytes: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
  riskLevel?: 'safe' | 'caution' | 'high-risk';
  riskReason?: string | null;
  sha256?: string | null;
  startedAt: string;
}

export type AutopilotToolName =
  | 'open_tab'
  | 'switch_tab'
  | 'close_tab'
  | 'navigate'
  | 'back'
  | 'forward'
  | 'reload'
  | 'scroll'
  | 'click'
  | 'fill'
  | 'find_in_page'
  | 'extract_context'
  | 'screenshot';

export type AutopilotStepStatus =
  | 'pending'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'blocked'
  | 'failed'
  | 'stopped';

export interface AutopilotStepState {
  stepIndex: number;
  tool: AutopilotToolName;
  description: string;
  url?: string | null;
  tabId?: string | null;
  direction?: 'up' | 'down' | 'top' | 'bottom' | null;
  amountPx?: number | null;
  target?: string | null;
  value?: string | null;
  requiresConfirmation: boolean;
  confirmationReason?: string | null;
  status: AutopilotStepStatus;
  resultMessage?: string | null;
}

export type AutopilotRunStatus =
  | 'idle'
  | 'planning'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'stopped'
  | 'failed';

export interface AutopilotTaskState {
  enabled: boolean;
  taskId: string | null;
  instruction: string;
  plannerUsed: string;
  status: AutopilotRunStatus;
  currentStepIndex: number;
  steps: AutopilotStepState[];
  rejectedSteps: string[];
  warnings: string[];
  error?: string | null;
}

export interface AutomationHistoryEntry {
  id: string;
  taskId: string;
  stepIndex: number;
  tool: string;
  detail: string;
  status: string;
  createdAt: string;
}

export type IntelligenceIntent =
  | 'summarize_tabs'
  | 'compare_tabs'
  | 'diff_products'
  | 'research_topic'
  | 'save_research'
  | 'chat';

export interface IntelligenceCommandInput {
  command: string;
  selectedTabIds: string[];
  conversationId?: string | null;
  activeSessionId?: string | null;
  providerPreference?: ProviderPreference;
  cloudAuthorized?: boolean;
}

export interface IntelligenceCommandResult {
  intent: IntelligenceIntent;
  answer: string;
  claims: AnswerClaim[];
  comparisonMatrix: ResearchComparisonRow[];
  citations: ResearchCitation[];
  sourcesProcessed: string[];
  providerUsed: string;
  inferenceLocation: 'local' | 'cloud' | 'extractive-local' | 'none';
  requiresTabSelection: boolean;
  savedFilePath?: string | null;
  createdSessionId?: string | null;
  conversation?: LiveConversation | null;
  warnings: string[];
  latencyMs: number;
}

export type ScheduledTaskType = 'topic_search' | 'session_refresh';

export interface ScheduledResearchTask {
  id: string;
  title: string;
  taskType: ScheduledTaskType;
  target: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt?: string | null;
  nextRunAt: string;
  lastStatus: 'pending' | 'succeeded' | 'failed';
  lastSummary?: string | null;
  createdAt: string;
}

export interface ViewportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
