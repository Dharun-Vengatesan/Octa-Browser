import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  FileText,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  X
} from 'lucide-react';
import type {
  AppSettings,
  AssistantAnalyzeInput,
  AssistantAnalyzeResponse,
  AssistantTaskType,
  OllamaModelsResult,
  ProviderPreference,
  TabInfo
} from '@octa/shared-types';

interface AISidebarProps {
  tabs: TabInfo[];
  settings: AppSettings;
  selectedTabIds: string[];
  result: AssistantAnalyzeResponse | null;
  loading: boolean;
  ollamaModels: OllamaModelsResult;
  onToggleTab: (tabId: string) => void;
  onAnalyze: (input: AssistantAnalyzeInput) => Promise<void>;
  onRefreshModels: () => Promise<void>;
  onOpenSettings: () => void;
  onClose: () => void;
}

export const AISidebar: React.FC<AISidebarProps> = ({
  tabs,
  settings,
  selectedTabIds,
  result,
  loading,
  ollamaModels,
  onToggleTab,
  onAnalyze,
  onRefreshModels,
  onOpenSettings,
  onClose
}) => {
  const [prompt, setPrompt] = useState('');
  const [providerPref, setProviderPref] = useState<ProviderPreference>('auto');
  const [cloudAuthorized, setCloudAuthorized] = useState(false);

  const webTabs = tabs.filter((t) => !t.isInternal);
  const usingCloud =
    settings.aiMode === 'cloud' || (settings.aiMode === 'hybrid' && providerPref === 'cloud');

  useEffect(() => {
    void onRefreshModels();
  }, [onRefreshModels]);

  const submitTask = async (task: AssistantTaskType, customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim() || 'Summarize the selected webpage content.';
    await onAnalyze({
      prompt: text,
      task,
      providerPreference: providerPref,
      selectedTabIds,
      cloudAuthorized: usingCloud ? cloudAuthorized : false
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() && selectedTabIds.length === 0) return;
    void submitTask('qa');
  };

  return (
    <aside
      aria-label="OCTA AI Assistant Sidebar"
      className="flex h-full w-[380px] shrink-0 flex-col border-l border-octa-border bg-octa-surface"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-octa-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-octa-accent" />
          <span className="text-xs font-semibold tracking-wide text-octa-text">
            OCTA AI Assistant
          </span>
        </div>
        <button
          type="button"
          aria-label="Close AI Assistant"
          onClick={onClose}
          className="rounded p-1 text-octa-muted hover:bg-octa-elevated hover:text-octa-text"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {/* Provider & Mode Status */}
        <div className="rounded-xl border border-octa-border bg-octa-bg p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-medium text-octa-text">
              <Cpu className="h-3.5 w-3.5 text-octa-accent" />
              <span>Mode: {settings.aiMode.toUpperCase()}</span>
            </span>
            <button
              type="button"
              onClick={() => void onRefreshModels()}
              title="Refresh local Ollama models"
              className="inline-flex items-center gap-1 text-[11px] text-octa-accent hover:underline"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Probe Ollama</span>
            </button>
          </div>

          <div className="mt-1.5 font-mono text-[11px] text-octa-muted">
            {ollamaModels.reachable
              ? `Ollama ready (${ollamaModels.models.length} model(s): ${ollamaModels.models.slice(0, 2).join(', ')})`
              : `Ollama not detected · Local extractive fallback active`}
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
            <div className="mt-3 rounded-lg border border-octa-warning/40 bg-octa-warning/10 p-2.5 text-[11px] text-octa-warning">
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
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-octa-text">
              Selected Webpages ({selectedTabIds.length})
            </span>
            <ShieldCheck className="h-3.5 w-3.5 text-octa-teal" />
          </div>
          <p className="mb-2.5 text-[11px] text-octa-muted">
            Unselected tabs are never read or transmitted. Explicitly check the tabs to analyze:
          </p>

          {webTabs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-octa-border p-3 text-center text-[11px] text-octa-muted">
              No remote website tabs open. Open a webpage to select it for analysis.
            </div>
          ) : (
            <div className="flex max-h-36 flex-col gap-1.5 overflow-y-auto">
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

          <div className="mt-3 flex gap-2">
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

        {/* Loading Indicator */}
        {loading && (
          <div className="flex items-center gap-2 rounded-xl border border-octa-border bg-octa-bg p-4 text-xs text-octa-muted">
            <Loader2 className="h-4 w-4 animate-spin text-octa-accent" />
            <span>Analyzing explicitly selected content...</span>
          </div>
        )}

        {/* Response Card */}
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
      </div>

      {/* Contextual Question Input */}
      <form
        onSubmit={handleFormSubmit}
        className="border-t border-octa-border bg-octa-bg p-3"
      >
        <div className="flex items-center gap-2 rounded-lg border border-octa-border bg-octa-surface px-3 py-2 focus-within:border-octa-accent">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask a contextual question..."
            aria-label="Ask AI Assistant"
            className="min-w-0 flex-1 bg-transparent text-xs text-octa-text placeholder:text-octa-muted focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            aria-label="Send to AI Assistant"
            className="rounded-md bg-octa-accent p-1.5 text-slate-950 hover:opacity-90 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );
};
