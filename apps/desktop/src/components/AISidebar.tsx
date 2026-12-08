import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  Cpu,
  Eraser,
  FileText,
  Heading,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import type {
  AppSettings,
  AssistantAnalyzeInput,
  AssistantAnalyzeResponse,
  AssistantTaskType,
  AutomationHistoryEntry,
  AutopilotTaskState,
  BrowserActionRequest,
  BrowserActionResult,
  IntelligenceCommandResult,
  LiveConversation,
  OllamaModelsResult,
  OllamaStatus,
  ProviderPreference,
  TabInfo,
  VoiceConfiguration,
  VoicePipelineStatus,
  VoiceTranscribeResult
} from '@octa/shared-types';
import { startLocalWavRecording, type ActiveWavRecorder } from '../utils/audioRecorder';
import { AutopilotPanel } from './AutopilotPanel';

interface AISidebarProps {
  tabs: TabInfo[];
  activeTab: TabInfo | undefined;
  settings: AppSettings;
  selectedTabIds: string[];
  result: AssistantAnalyzeResponse | null;
  loading: boolean;
  ollamaModels: OllamaModelsResult;
  liveConversations: LiveConversation[];
  activeConversationId: string | null;
  liveLoading: boolean;
  ollamaStatus: OllamaStatus;
  voiceConfig: VoiceConfiguration;
  voiceStatus: VoicePipelineStatus;
  voiceSpeaking: boolean;
  voiceNote: string | null;
  lastActionResult: BrowserActionResult | null;
  autopilotState: AutopilotTaskState;
  automationHistory: AutomationHistoryEntry[];
  onToggleTab: (tabId: string) => void;
  onAnalyze: (input: AssistantAnalyzeInput) => Promise<void>;
  onExecuteAction: (req: BrowserActionRequest) => Promise<BrowserActionResult | null>;
  onSetAutopilotEnabled: (enabled: boolean) => Promise<void>;
  onStartAutopilotTask: (instruction: string) => Promise<void>;
  onApproveAutopilotStep: (approved: boolean) => Promise<void>;
  onEmergencyStopAutopilot: () => Promise<void>;
  onRefreshAutomationHistory: () => Promise<void>;
  onClearAutomationHistory: () => Promise<void>;
  onRefreshModels: () => Promise<void>;
  onRefreshOllamaStatus: () => Promise<void>;
  onSelectConversation: (conversationId: string) => void;
  onCreateConversation: (title?: string) => Promise<LiveConversation | null>;
  onSendLiveMessage: (message: string) => Promise<void>;
  onRunIntelligenceCommand: (
    command: string,
    providerPreference?: ProviderPreference,
    cloudAuthorized?: boolean
  ) => Promise<IntelligenceCommandResult | null>;
  onStopLiveResponse: () => Promise<void>;
  onClearConversation: (conversationId: string) => Promise<void>;
  onDeleteConversation: (conversationId: string) => Promise<void>;
  onSaveVoiceConfig: (patch: Partial<VoiceConfiguration>) => Promise<void>;
  onRefreshVoiceStatus: () => Promise<void>;
  onTranscribeAndSendVoice: (audioBase64: string) => Promise<VoiceTranscribeResult | null>;
  onStopVoiceOutput: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export const AISidebar: React.FC<AISidebarProps> = ({
  tabs,
  activeTab,
  settings,
  selectedTabIds,
  result,
  loading,
  ollamaModels,
  liveConversations,
  activeConversationId,
  liveLoading,
  ollamaStatus,
  voiceConfig,
  voiceStatus,
  voiceSpeaking,
  voiceNote,
  lastActionResult,
  autopilotState,
  automationHistory,
  onToggleTab,
  onAnalyze,
  onExecuteAction,
  onSetAutopilotEnabled,
  onStartAutopilotTask,
  onApproveAutopilotStep,
  onEmergencyStopAutopilot,
  onRefreshAutomationHistory,
  onClearAutomationHistory,
  onRefreshModels,
  onRefreshOllamaStatus,
  onSelectConversation,
  onCreateConversation,
  onSendLiveMessage,
  onRunIntelligenceCommand,
  onStopLiveResponse,
  onClearConversation,
  onDeleteConversation,
  onSaveVoiceConfig,
  onRefreshVoiceStatus,
  onTranscribeAndSendVoice,
  onStopVoiceOutput,
  onOpenSettings,
  onClose
}) => {
  const [sidebarMode, setSidebarMode] = useState<'live' | 'analyze' | 'autopilot'>('live');
  const [prompt, setPrompt] = useState('');
  const [recordingVoice, setRecordingVoice] = useState(false);
  const recorderRef = useRef<ActiveWavRecorder | null>(null);
  const [voiceLocalError, setVoiceLocalError] = useState<string | null>(null);
  const [findQuery, setFindQuery] = useState('');
  const [pendingPagePermissionPrompt, setPendingPagePermissionPrompt] = useState<string | null>(
    null
  );
  const [providerPref, setProviderPref] = useState<ProviderPreference>('auto');
  const [cloudAuthorized, setCloudAuthorized] = useState(false);

  const webTabs = tabs.filter((t) => !t.isInternal);
  const usingCloud =
    settings.aiMode === 'cloud' || (settings.aiMode === 'hybrid' && providerPref === 'cloud');

  const activeConversation =
    liveConversations.find((c) => c.id === activeConversationId) ?? liveConversations[0] ?? null;

  useEffect(() => {
    void onRefreshModels();
    void onRefreshOllamaStatus();
    void onRefreshVoiceStatus();
  }, [onRefreshModels, onRefreshOllamaStatus, onRefreshVoiceStatus]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
      onStopVoiceOutput();
    };
  }, [onStopVoiceOutput]);

  const handleToggleVoiceCapture = async () => {
    setVoiceLocalError(null);
    if (recordingVoice && recorderRef.current) {
      setRecordingVoice(false);
      try {
        const wavB64 = await recorderRef.current.stop();
        recorderRef.current = null;
        await onTranscribeAndSendVoice(wavB64);
      } catch (err) {
        setVoiceLocalError(err instanceof Error ? err.message : 'Failed to transcribe local audio.');
      }
      return;
    }

    try {
      const rec = await startLocalWavRecording();
      recorderRef.current = rec;
      setRecordingVoice(true);
    } catch (err) {
      setVoiceLocalError(err instanceof Error ? err.message : 'Microphone access unavailable.');
    }
  };

  const submitTask = async (task: AssistantTaskType, customPrompt?: string) => {
    setSidebarMode('analyze');
    const text = (customPrompt ?? prompt).trim() || 'Summarize the selected webpage content.';
    await onAnalyze({
      prompt: text,
      task,
      providerPreference: providerPref,
      selectedTabIds,
      cloudAuthorized: usingCloud ? cloudAuthorized : false
    });
  };

  const looksLikeActivePageRequest = (text: string): boolean => {
    const lower = text.toLowerCase();
    return (
      lower.includes('this page') ||
      lower.includes('this webpage') ||
      lower.includes('this site') ||
      lower.includes('current tab')
    );
  };

  const looksLikeMultiTabIntelligenceCommand = (text: string): boolean => {
    const lower = text.toLowerCase();
    return (
      lower.includes('selected tab') ||
      lower.includes('my tabs') ||
      (lower.includes('compare') &&
        (lower.includes('website') ||
          lower.includes('tab') ||
          lower.includes('page') ||
          lower.includes('these'))) ||
      lower.includes('differences between') ||
      lower.includes('difference between') ||
      (lower.includes('research') &&
        (lower.includes('website') ||
          lower.includes('three') ||
          lower.includes('save it') ||
          lower.includes('my research')))
    );
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned) return;

    if (sidebarMode === 'live' && looksLikeMultiTabIntelligenceCommand(cleaned)) {
      setPrompt('');
      await onRunIntelligenceCommand(cleaned, providerPref, usingCloud ? cloudAuthorized : false);
      return;
    }

    if (
      sidebarMode === 'live' &&
      selectedTabIds.length === 0 &&
      activeTab &&
      !activeTab.isInternal &&
      looksLikeActivePageRequest(cleaned)
    ) {
      setPendingPagePermissionPrompt(cleaned);
      return;
    }

    setPrompt('');
    if (sidebarMode === 'live') {
      await onSendLiveMessage(cleaned);
    } else {
      await submitTask('qa', cleaned);
    }
  };

  return (
    <aside
      aria-label="OCTA AI Assistant Sidebar"
      className="flex h-full w-[380px] shrink-0 flex-col border-l border-octa-border bg-octa-surface"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-octa-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-octa-accent" />
          <span className="text-xs font-semibold tracking-wide text-octa-text">
            OCTA Live & Assistant
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              void onSaveVoiceConfig({ micEnabled: !voiceConfig.micEnabled })
            }
            title={
              voiceConfig.micEnabled
                ? 'Microphone enabled (whisper.cpp local STT)'
                : 'Enable local microphone (whisper.cpp STT)'
            }
            aria-label="Toggle microphone"
            aria-pressed={voiceConfig.micEnabled}
            className={`rounded p-1 ${
              voiceConfig.micEnabled
                ? 'bg-octa-accentSoft text-octa-accent'
                : 'text-octa-muted hover:bg-octa-elevated hover:text-octa-text'
            }`}
          >
            {voiceConfig.micEnabled ? (
              <Mic className="h-3.5 w-3.5" />
            ) : (
              <MicOff className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              if (voiceConfig.ttsEnabled) {
                onStopVoiceOutput();
              }
              void onSaveVoiceConfig({ ttsEnabled: !voiceConfig.ttsEnabled });
            }}
            title={
              voiceConfig.ttsEnabled
                ? 'Voice output enabled (Piper TTS)'
                : 'Enable local voice output (Piper TTS)'
            }
            aria-label="Toggle voice output"
            aria-pressed={voiceConfig.ttsEnabled}
            className={`rounded p-1 ${
              voiceConfig.ttsEnabled
                ? 'bg-octa-teal/20 text-octa-teal'
                : 'text-octa-muted hover:bg-octa-elevated hover:text-octa-text'
            }`}
          >
            {voiceConfig.ttsEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            aria-label="Close AI Assistant"
            onClick={onClose}
            className="rounded p-1 text-octa-muted hover:bg-octa-elevated hover:text-octa-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex border-b border-octa-border bg-octa-bg px-3 py-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => setSidebarMode('live')}
          className={`flex-1 rounded-md py-1 font-medium transition-colors ${
            sidebarMode === 'live'
              ? 'bg-octa-surface text-octa-accent shadow-sm'
              : 'text-octa-muted hover:text-octa-text'
          }`}
        >
          OCTA Live Chat
        </button>
        <button
          type="button"
          onClick={() => setSidebarMode('analyze')}
          className={`flex-1 rounded-md py-1 font-medium transition-colors ${
            sidebarMode === 'analyze'
              ? 'bg-octa-surface text-octa-teal shadow-sm'
              : 'text-octa-muted hover:text-octa-text'
          }`}
        >
          Quick Page Tools
        </button>
        <button
          type="button"
          onClick={() => setSidebarMode('autopilot')}
          className={`flex-1 rounded-md py-1 font-medium transition-colors ${
            sidebarMode === 'autopilot'
              ? 'bg-octa-surface text-octa-warning shadow-sm'
              : 'text-octa-muted hover:text-octa-text'
          }`}
        >
          Autopilot
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5">
        {/* Local Model & Connection Status */}
        <div className="rounded-xl border border-octa-border bg-octa-bg p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-medium text-octa-text">
              <Cpu
                className={`h-3.5 w-3.5 ${
                  ollamaStatus.ollamaReachable ? 'text-octa-teal' : 'text-octa-warning'
                }`}
              />
              <span>
                Ollama: {ollamaStatus.ollamaReachable ? 'Online (Local)' : 'Offline'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                void onRefreshModels();
                void onRefreshOllamaStatus();
              }}
              title="Refresh Ollama connection and model status"
              className="inline-flex items-center gap-1 text-[11px] text-octa-accent hover:underline"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Probe</span>
            </button>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-octa-muted">
            <span>
              Mode: {settings.aiMode.toUpperCase()} · Model: {settings.preferredLocalModel}
              {ollamaModels.models.length > 0 ? ` (${ollamaModels.models.length} local)` : ''}
            </span>
            <span
              className={
                ollamaStatus.modelAvailable ? 'text-octa-teal' : 'text-octa-warning'
              }
            >
              {ollamaStatus.modelAvailable ? 'Available' : 'Not Pulled / Offline'}
            </span>
          </div>

          {settings.aiMode === 'hybrid' && (
            <div className="mt-2.5">
              <label
                htmlFor="hybrid-routing"
                className="block text-[11px] font-medium text-octa-muted"
              >
                Hybrid Routing Target
              </label>
              <select
                id="hybrid-routing"
                value={providerPref}
                onChange={(e) => {
                  setProviderPref(e.target.value as ProviderPreference);
                  setCloudAuthorized(false);
                }}
                className="mt-1 w-full rounded-md border border-octa-border bg-octa-surface px-2.5 py-1.5 text-xs text-octa-text"
              >
                <option value="auto">Local First (Ollama)</option>
                <option value="local">Local Only (Ollama)</option>
                <option value="cloud">Cloud Provider (Requires Authorization)</option>
              </select>
            </div>
          )}

          {usingCloud && (
            <div className="mt-2.5 rounded-lg border border-octa-warning/40 bg-octa-warning/10 p-2 text-[11px] text-octa-warning">
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={cloudAuthorized}
                  onChange={(e) => setCloudAuthorized(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-octa-warning"
                />
                <span>
                  I authorize sending my prompt and the selected tab content to{' '}
                  <strong className="font-mono">{settings.cloudEndpoint}</strong>.
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Explicit Tab Selection */}
        <div className="rounded-xl border border-octa-border bg-octa-bg p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-octa-text">
              Selected Webpages ({selectedTabIds.length})
            </span>
            <ShieldCheck className="h-3.5 w-3.5 text-octa-teal" />
          </div>
          <p className="mb-2 text-[11px] text-octa-muted">
            Unselected tabs are never read or transmitted. Explicitly check the tabs to include:
          </p>

          {webTabs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-octa-border p-2.5 text-center text-[11px] text-octa-muted">
              No remote website tabs open.
            </div>
          ) : (
            <div className="flex max-h-28 flex-col gap-1.5 overflow-y-auto">
              {webTabs.map((tab) => {
                const checked = selectedTabIds.includes(tab.id);
                return (
                  <label
                    key={tab.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      checked
                        ? 'border-octa-accent bg-octa-accentSoft/40 text-octa-text'
                        : 'border-octa-border bg-octa-surface text-octa-muted hover:text-octa-text'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleTab(tab.id)}
                      className="h-3.5 w-3.5 accent-octa-accent"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-octa-text">{tab.title}</div>
                      <div className="truncate font-mono text-[10px] text-octa-muted">{tab.url}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              disabled={loading || selectedTabIds.length === 0}
              onClick={() => void submitTask('summarize', 'Summarize the selected webpage(s).')}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-octa-border bg-octa-surface px-2.5 py-1.5 text-xs font-medium text-octa-text hover:border-octa-accent disabled:opacity-45"
            >
              <FileText className="h-3.5 w-3.5 text-octa-accent" />
              <span>Summarize Page</span>
            </button>
            <button
              type="button"
              disabled={loading || selectedTabIds.length === 0}
              onClick={() =>
                void submitTask('key_points', 'Extract key takeaways from the selected webpage(s).')
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-octa-border bg-octa-surface px-2.5 py-1.5 text-xs font-medium text-octa-text hover:border-octa-teal disabled:opacity-45"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-octa-teal" />
              <span>Key Points</span>
            </button>
          </div>
        </div>

        {/* OCTA Live Continuous Chat / Quick Page Tools / Autopilot */}
        {sidebarMode === 'autopilot' ? (
          <AutopilotPanel
            state={autopilotState}
            history={automationHistory}
            onSetEnabled={onSetAutopilotEnabled}
            onStartTask={onStartAutopilotTask}
            onApproveStep={onApproveAutopilotStep}
            onEmergencyStop={onEmergencyStopAutopilot}
            onRefreshHistory={onRefreshAutomationHistory}
            onClearHistory={onClearAutomationHistory}
          />
        ) : sidebarMode === 'live' ? (
          <div className="flex flex-1 flex-col gap-2.5 rounded-xl border border-octa-border bg-octa-bg p-3">
            {(voiceConfig.micEnabled || voiceConfig.ttsEnabled || voiceSpeaking || voiceNote || voiceLocalError) && (
              <div className="flex flex-col gap-1 rounded-lg border border-octa-border bg-octa-surface px-2.5 py-2 text-[10px]">
                <div className="flex items-center justify-between gap-2 font-mono text-octa-muted">
                  <span>
                    STT: {voiceStatus.sttAvailable ? 'whisper.cpp Ready' : 'Not Installed'} · TTS:{' '}
                    {voiceStatus.ttsAvailable ? 'Piper Ready' : 'Not Installed'} · VAD:{' '}
                    {voiceStatus.vadMode}
                  </span>
                  {voiceSpeaking && (
                    <button
                      type="button"
                      onClick={() => onStopVoiceOutput()}
                      aria-label="Stop audio output"
                      className="rounded bg-octa-danger/20 px-2 py-0.5 font-semibold text-octa-danger hover:bg-octa-danger/30"
                    >
                      Stop Audio
                    </button>
                  )}
                </div>
                {(voiceNote || voiceLocalError) && (
                  <div className="text-[11px] text-octa-warning">
                    {voiceLocalError ?? voiceNote}
                  </div>
                )}
              </div>
            )}
            {pendingPagePermissionPrompt && activeTab && !activeTab.isInternal && (
              <div className="rounded-lg border border-octa-warning/40 bg-octa-warning/10 p-2.5 text-[11px] text-octa-warning">
                <p>
                  Permit OCTA Live to extract readable text from{' '}
                  <strong className="font-mono">{activeTab.title}</strong>?
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const msg = pendingPagePermissionPrompt;
                      setPendingPagePermissionPrompt(null);
                      setPrompt('');
                      if (!selectedTabIds.includes(activeTab.id)) {
                        onToggleTab(activeTab.id);
                      }
                      window.setTimeout(() => {
                        void onSendLiveMessage(msg);
                      }, 0);
                    }}
                    className="rounded bg-octa-teal px-2 py-1 font-semibold text-slate-950"
                  >
                    Permit Active Tab & Send
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const msg = pendingPagePermissionPrompt;
                      setPendingPagePermissionPrompt(null);
                      setPrompt('');
                      void onSendLiveMessage(msg);
                    }}
                    className="rounded border border-octa-border bg-octa-surface px-2 py-1 text-octa-text"
                  >
                    Send Without Page
                  </button>
                </div>
              </div>
            )}
            {/* Session Controls */}
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Conversation history selector"
                value={activeConversation?.id ?? ''}
                onChange={(e) => onSelectConversation(e.target.value)}
                className="min-w-0 flex-1 rounded-md border border-octa-border bg-octa-surface px-2 py-1 text-[11px] text-octa-text"
              >
                {liveConversations.length === 0 ? (
                  <option value="">New Conversation</option>
                ) : (
                  liveConversations.map((conv) => (
                    <option key={conv.id} value={conv.id}>
                      {conv.title} ({conv.messages.length})
                    </option>
                  ))
                )}
              </select>

              <button
                type="button"
                aria-label="New conversation"
                title="New conversation"
                onClick={() => void onCreateConversation('New Conversation')}
                className="rounded border border-octa-border bg-octa-surface p-1 text-octa-muted hover:text-octa-accent"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
              </button>

              {activeConversation && (
                <>
                  <button
                    type="button"
                    aria-label="Clear conversation"
                    title="Clear conversation messages"
                    onClick={() => void onClearConversation(activeConversation.id)}
                    className="rounded border border-octa-border bg-octa-surface p-1 text-octa-muted hover:text-octa-warning"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete conversation"
                    title="Delete conversation"
                    onClick={() => void onDeleteConversation(activeConversation.id)}
                    className="rounded border border-octa-border bg-octa-surface p-1 text-octa-muted hover:text-octa-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>

            {/* Chat Thread */}
            <div className="flex min-h-[180px] flex-1 flex-col gap-2 overflow-y-auto">
              {!activeConversation || activeConversation.messages.length === 0 ? (
                <div className="my-auto rounded-lg border border-dashed border-octa-border p-4 text-center text-[11px] text-octa-muted">
                  Ask a question below or check a webpage tab above and ask{' '}
                  <em>&ldquo;OCTA, explain this webpage.&rdquo;</em> Follow-up turns retain
                  conversation history locally in SQLite.
                </div>
              ) : (
                activeConversation.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      msg.role === 'user'
                        ? 'ml-4 border-octa-accent/40 bg-octa-accentSoft/30 text-octa-text'
                        : 'mr-2 border-octa-border bg-octa-surface text-octa-text'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-octa-muted">
                      <span>{msg.role === 'user' ? 'You' : `OCTA · ${msg.modelUsed ?? 'local'}`}</span>
                      <span>{new Date(msg.createdAt).toLocaleTimeString()}</span>
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    {msg.pagesProcessed.length > 0 && (
                      <div className="mt-1.5 border-t border-octa-border pt-1 font-mono text-[10px] text-octa-muted">
                        Context: {msg.pagesProcessed.join(', ')}
                      </div>
                    )}
                  </div>
                ))
              )}

              {liveLoading && (
                <div className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-surface px-3 py-2 text-xs text-octa-muted">
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-octa-accent" />
                    <span>Processing locally...</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void onStopLiveResponse()}
                    className="inline-flex items-center gap-1 rounded bg-octa-danger/20 px-2 py-0.5 text-[11px] font-medium text-octa-danger hover:bg-octa-danger/30"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" />
                    <span>Stop</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Phase 3 & 4 Validated Page Context & Quick Action Tools */}
            {activeTab && !activeTab.isInternal && (
              <div className="flex flex-col gap-2 rounded-xl border border-octa-border bg-octa-bg p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-octa-text">Active Webpage Tools</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void onExecuteAction({
                          action: 'extract_context',
                          tabId: activeTab.id
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-octa-border bg-octa-surface px-2 py-1 text-[11px] hover:border-octa-accent"
                    >
                      <Heading className="h-3 w-3 text-octa-accent" />
                      <span>Outline</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onExecuteAction({
                          action: 'screenshot',
                          tabId: activeTab.id
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-octa-border bg-octa-surface px-2 py-1 text-[11px] hover:border-octa-teal"
                    >
                      <Camera className="h-3 w-3 text-octa-teal" />
                      <span>Shot</span>
                    </button>
                  </div>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={findQuery}
                    onChange={(e) => setFindQuery(e.target.value)}
                    placeholder="Find in page..."
                    aria-label="Find in page"
                    className="min-w-0 flex-1 rounded border border-octa-border bg-octa-surface px-2 py-1 text-[11px] text-octa-text"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void onExecuteAction({
                        action: 'find_in_page',
                        tabId: activeTab.id,
                        value: findQuery
                      })
                    }
                    aria-label="Run find in page"
                    className="rounded border border-octa-border bg-octa-surface px-2 py-1 text-[11px] hover:border-octa-accent"
                  >
                    <Search className="h-3 w-3" />
                  </button>
                </div>

                {lastActionResult && (
                  <div className="rounded-lg border border-octa-border bg-octa-surface p-2 text-[11px]">
                    <div className="font-mono text-octa-teal">{lastActionResult.message}</div>
                    {lastActionResult.pageContext && (
                      <div className="mt-1.5 space-y-1 text-octa-muted">
                        <div>
                          Headings ({lastActionResult.pageContext.headings.length}):{' '}
                          {lastActionResult.pageContext.headings
                            .slice(0, 4)
                            .map((h) => `H${h.level}:${h.text}`)
                            .join(' · ') || 'None'}
                        </div>
                        <div>Links extracted: {lastActionResult.pageContext.links.length}</div>
                      </div>
                    )}
                    {lastActionResult.screenshotDataUrl && (
                      <img
                        src={lastActionResult.screenshotDataUrl}
                        alt="Captured tab screenshot"
                        className="mt-2 max-h-28 w-full rounded border border-octa-border object-cover"
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {loading && (
              <div className="flex items-center gap-2 rounded-xl border border-octa-border bg-octa-bg p-4 text-xs text-octa-muted">
                <Loader2 className="h-4 w-4 animate-spin text-octa-accent" />
                <span>Analyzing explicitly selected content...</span>
              </div>
            )}

            {!loading && result && (
              <div className="flex flex-col gap-3 rounded-xl border border-octa-border bg-octa-bg p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-octa-border pb-2">
                  <span className="font-mono text-[11px] font-semibold text-octa-accent">
                    {result.providerUsed}
                  </span>
                  <span className="font-mono text-[10px] uppercase text-octa-muted">
                    {result.inferenceLocation} · {result.latencyMs} ms
                  </span>
                </div>

                {result.requiresUserDecision && result.fallbackReason && (
                  <div className="flex flex-col gap-1.5 rounded-lg border border-octa-warning/40 bg-octa-warning/10 p-2.5 text-[11px] text-octa-warning">
                    <div className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{result.fallbackReason}</span>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="self-start font-semibold underline"
                    >
                      Open Provider Settings
                    </button>
                  </div>
                )}

                <p className="leading-relaxed text-octa-text">{result.answer}</p>

                {result.claims.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    {result.claims.map((claim, idx) => (
                      <div
                        key={idx}
                        className="rounded-md border border-octa-border bg-octa-surface p-2 text-[11px]"
                      >
                        <span className="mr-1.5 font-mono text-[10px] uppercase text-octa-teal">
                          [{claim.claimType}]
                        </span>
                        <span className="text-octa-text">{claim.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="border-t border-octa-border pt-2 font-mono text-[10px] text-octa-muted">
                  Pages processed ({result.pagesProcessed.length}):{' '}
                  {result.pagesProcessed.length === 0 ? 'None' : result.pagesProcessed.join(', ')}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Chat / Question Input */}
      <form
        onSubmit={(e) => void handleFormSubmit(e)}
        className="border-t border-octa-border bg-octa-bg p-3"
      >
        <div className="flex items-center gap-2 rounded-lg border border-octa-border bg-octa-surface px-3 py-2 focus-within:border-octa-accent">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              sidebarMode === 'live'
                ? 'Message OCTA Live (e.g. "Explain this webpage")...'
                : 'Ask a contextual question...'
            }
            aria-label="Ask AI Assistant"
            className="min-w-0 flex-1 bg-transparent text-xs text-octa-text placeholder:text-octa-muted focus:outline-none"
          />
          {sidebarMode === 'live' && voiceConfig.micEnabled && (
            <button
              type="button"
              onClick={() => void handleToggleVoiceCapture()}
              aria-label={recordingVoice ? 'Stop voice recording' : 'Record voice message'}
              title={recordingVoice ? 'Stop and transcribe' : 'Speak into local microphone'}
              className={`rounded-md p-1.5 ${
                recordingVoice
                  ? 'animate-pulse bg-octa-danger text-white'
                  : 'border border-octa-border bg-octa-bg text-octa-accent hover:border-octa-accent'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
            </button>
          )}
          {liveLoading ? (
            <button
              type="button"
              onClick={() => {
                onStopVoiceOutput();
                void onStopLiveResponse();
              }}
              aria-label="Stop response"
              className="rounded-md bg-octa-danger p-1.5 text-white hover:opacity-90"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={loading}
              aria-label="Send to AI Assistant"
              className="rounded-md bg-octa-accent p-1.5 text-slate-950 hover:opacity-90 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </form>
    </aside>
  );
};
