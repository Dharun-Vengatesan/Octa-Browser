import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderPlus,
  GitCompare,
  Loader2,
  Plus,
  Send,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import type {
  AppSettings,
  ProviderPreference,
  ResearchAction,
  ResearchExportPayload,
  ResearchSession,
  ScheduledResearchTask,
  ScheduledTaskType,
  TabInfo
} from '@octa/shared-types';

interface ResearchPageProps {
  sessions: ResearchSession[];
  activeSessionId: string | null;
  tabs: TabInfo[];
  settings: AppSettings;
  loading: boolean;
  exportPreview: ResearchExportPayload | null;
  scheduledTasks: ScheduledResearchTask[];
  onSelectSession: (sessionId: string) => void;
  onCreateSession: (title: string) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onAddTabs: (sessionId: string, tabIds: string[]) => Promise<void>;
  onToggleExcluded: (sessionId: string, sourceId: string) => Promise<void>;
  onRemoveSource: (sessionId: string, sourceId: string) => Promise<void>;
  onAnalyze: (input: {
    sessionId: string;
    action: ResearchAction;
    prompt: string;
    providerPreference?: ProviderPreference;
    cloudAuthorized?: boolean;
  }) => Promise<void>;
  onExportPreview: (sessionId: string) => Promise<void>;
  onSaveExportFile: (sessionId: string, format: 'markdown' | 'json') => Promise<void>;
  onCreateScheduledTask: (input: {
    title: string;
    taskType: ScheduledTaskType;
    target: string;
    intervalMinutes: number;
  }) => Promise<void>;
  onToggleScheduledTask: (taskId: string, enabled: boolean) => Promise<void>;
  onRunScheduledTaskNow: (taskId: string) => Promise<void>;
  onDeleteScheduledTask: (taskId: string) => Promise<void>;
  onOpenNewTab: (url: string) => void;
}

export const ResearchPage: React.FC<ResearchPageProps> = ({
  sessions,
  activeSessionId,
  tabs,
  settings,
  loading,
  exportPreview,
  scheduledTasks,
  onSelectSession,
  onCreateSession,
  onDeleteSession,
  onAddTabs,
  onToggleExcluded,
  onRemoveSource,
  onAnalyze,
  onExportPreview,
  onSaveExportFile,
  onCreateScheduledTask,
  onToggleScheduledTask,
  onRunScheduledTaskNow,
  onDeleteScheduledTask,
  onOpenNewTab
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [selectedImportTabIds, setSelectedImportTabIds] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [cloudAuthorized, setCloudAuthorized] = useState(false);
  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleTarget, setScheduleTarget] = useState('');
  const [scheduleInterval, setScheduleInterval] = useState(60);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;
  const webTabs = tabs.filter((t) => !t.isInternal);
  const includedSources = activeSession?.sources.filter((s) => !s.excluded) ?? [];
  const latestRun = activeSession?.runs[0] ?? null;

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTitle.trim() || `Research Session ${sessions.length + 1}`;
    await onCreateSession(cleaned);
    setNewTitle('');
  };

  const toggleTabCheck = (tabId: string) => {
    setSelectedImportTabIds((prev) =>
      prev.includes(tabId) ? prev.filter((id) => id !== tabId) : [...prev, tabId]
    );
  };

  const handleImportTabs = async () => {
    if (!activeSession || selectedImportTabIds.length === 0) return;
    await onAddTabs(activeSession.id, selectedImportTabIds);
    setSelectedImportTabIds([]);
  };

  const runAction = async (action: ResearchAction, promptText: string) => {
    if (!activeSession) return;
    await onAnalyze({
      sessionId: activeSession.id,
      action,
      prompt: promptText,
      providerPreference: 'auto',
      cloudAuthorized: settings.aiMode === 'cloud' ? cloudAuthorized : false
    });
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-octa-bg text-octa-text">
      {/* Left Rail: Research Sessions */}
      <aside className="flex w-72 shrink-0 flex-col border-r border-octa-border bg-octa-surface p-4">
        <div className="mb-3 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-octa-accent" />
          <h1 className="text-sm font-semibold text-octa-text">Research Sessions</h1>
        </div>

        <form onSubmit={(e) => void handleCreateSession(e)} className="mb-4 flex gap-1.5">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New session title..."
            aria-label="New research session title"
            className="min-w-0 flex-1 rounded-lg border border-octa-border bg-octa-bg px-2.5 py-1.5 text-xs text-octa-text placeholder:text-octa-muted focus:border-octa-accent focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Create research session"
            className="inline-flex items-center justify-center rounded-lg bg-octa-accent px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>

        <div className="flex flex-1 flex-col gap-2 overflow-y-auto">
          {sessions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-octa-border p-4 text-center text-xs text-octa-muted">
              No research sessions yet. Create one above to begin isolated multi-source analysis.
            </div>
          ) : (
            sessions.map((session) => {
              const isSelected = activeSession?.id === session.id;
              return (
                <div
                  key={session.id}
                  onClick={() => onSelectSession(session.id)}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                    isSelected
                      ? 'border-octa-accent bg-octa-accentSoft/40 text-octa-text'
                      : 'border-octa-border bg-octa-bg text-octa-muted hover:text-octa-text'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-octa-text">{session.title}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-octa-muted">
                      {session.sources.length} source(s) · {session.runs.length} run(s)
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${session.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteSession(session.id);
                    }}
                    className="rounded p-1 text-octa-muted hover:bg-octa-elevated hover:text-octa-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
        {!activeSession ? (
          <div className="mx-auto flex max-w-xl flex-col items-center justify-center rounded-xl border border-octa-border bg-octa-surface p-10 text-center">
            <FolderPlus className="h-10 w-10 text-octa-accent" />
            <h2 className="mt-3 text-lg font-semibold text-octa-text">
              Private Research Workspace
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-octa-muted">
              Create a session on the left to import explicitly selected browser tabs, exclude any
              sensitive pages, compare multiple sources with verified citations, and export your
              notes locally.
            </p>
          </div>
        ) : (
          <div className="mx-auto flex max-w-5xl flex-col gap-6">
            {/* Session Header + Export */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-octa-border pb-4">
              <div>
                <h2 className="text-xl font-semibold text-octa-text">{activeSession.title}</h2>
                <p className="mt-0.5 text-xs text-octa-muted">
                  Active AI Mode: <strong className="font-mono">{settings.aiMode}</strong> ·{' '}
                  {includedSources.length} of {activeSession.sources.length} source(s) included
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onExportPreview(activeSession.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-surface px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-accent"
                >
                  <FileText className="h-3.5 w-3.5 text-octa-accent" />
                  <span>Preview Export</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onSaveExportFile(activeSession.id, 'markdown')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-surface px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-teal"
                >
                  <Download className="h-3.5 w-3.5 text-octa-teal" />
                  <span>Save .md</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onSaveExportFile(activeSession.id, 'json')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-surface px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-accent"
                >
                  <Download className="h-3.5 w-3.5 text-octa-accent" />
                  <span>Save .json</span>
                </button>
              </div>
            </div>

            {settings.aiMode === 'cloud' && (
              <div className="rounded-xl border border-octa-warning/40 bg-octa-warning/10 p-3 text-xs text-octa-warning">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cloudAuthorized}
                    onChange={(e) => setCloudAuthorized(e.target.checked)}
                    className="h-3.5 w-3.5 accent-octa-warning"
                  />
                  <span>
                    Authorize sending included (non-excluded) session sources to{' '}
                    <strong className="font-mono">{settings.cloudEndpoint}</strong>.
                  </span>
                </label>
              </div>
            )}

            {/* Import Selected Open Tabs + Manage Excluded Pages */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <section className="rounded-xl border border-octa-border bg-octa-surface p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                    Select Open Tabs to Import
                  </h3>
                  <ShieldCheck className="h-4 w-4 text-octa-teal" />
                </div>
                {webTabs.length === 0 ? (
                  <p className="text-xs text-octa-muted">
                    No remote website tabs open. Open webpages in browser tabs first.
                  </p>
                ) : (
                  <>
                    <div className="flex max-h-40 flex-col gap-1.5 overflow-y-auto">
                      {webTabs.map((tab) => (
                        <label
                          key={tab.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-octa-border bg-octa-bg px-2.5 py-1.5 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={selectedImportTabIds.includes(tab.id)}
                            onChange={() => toggleTabCheck(tab.id)}
                            className="h-3.5 w-3.5 accent-octa-accent"
                          />
                          <span className="truncate font-medium text-octa-text">{tab.title}</span>
                        </label>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={selectedImportTabIds.length === 0}
                      onClick={() => void handleImportTabs()}
                      className="mt-3 w-full rounded-lg bg-octa-accent px-3 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-45"
                    >
                      Import Selected Tabs ({selectedImportTabIds.length})
                    </button>
                  </>
                )}
              </section>

              <section className="rounded-xl border border-octa-border bg-octa-surface p-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-octa-muted">
                  Session Sources ({activeSession.sources.length})
                </h3>
                {activeSession.sources.length === 0 ? (
                  <p className="text-xs text-octa-muted">
                    No sources imported yet. Select tabs on the left and click Import.
                  </p>
                ) : (
                  <div className="flex max-h-48 flex-col gap-2 overflow-y-auto">
                    {activeSession.sources.map((src) => (
                      <div
                        key={src.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                          src.excluded
                            ? 'border-octa-warning/40 bg-octa-bg/50 opacity-70'
                            : 'border-octa-border bg-octa-bg'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium text-octa-text">{src.title}</span>
                            {src.excluded && (
                              <span className="rounded bg-octa-warning/20 px-1.5 py-0.5 font-mono text-[10px] text-octa-warning">
                                EXCLUDED FROM AI
                              </span>
                            )}
                          </div>
                          <div className="truncate font-mono text-[10px] text-octa-muted">
                            {src.url}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void onToggleExcluded(activeSession.id, src.id)}
                            title={src.excluded ? 'Include in AI' : 'Exclude sensitive page'}
                            aria-label={
                              src.excluded ? `Include ${src.title}` : `Exclude ${src.title}`
                            }
                            className="rounded border border-octa-border px-2 py-1 text-[11px] text-octa-muted hover:text-octa-text"
                          >
                            {src.excluded ? (
                              <Eye className="h-3.5 w-3.5 text-octa-teal" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5 text-octa-warning" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${src.title}`}
                            onClick={() => void onRemoveSource(activeSession.id, src.id)}
                            className="rounded border border-octa-border px-2 py-1 text-[11px] text-octa-muted hover:text-octa-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Action Bar + Contextual Q&A */}
            <section className="rounded-xl border border-octa-border bg-octa-surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loading || includedSources.length === 0}
                  onClick={() =>
                    void runAction('summarize', 'Summarize the active research sources.')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-accent disabled:opacity-45"
                >
                  <FileText className="h-3.5 w-3.5 text-octa-accent" />
                  <span>Summarize Sources</span>
                </button>
                <button
                  type="button"
                  disabled={loading || includedSources.length < 2}
                  onClick={() =>
                    void runAction(
                      'compare',
                      'Compare agreements and differences across the active sources.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-teal disabled:opacity-45"
                >
                  <GitCompare className="h-3.5 w-3.5 text-octa-teal" />
                  <span>Compare Sources</span>
                </button>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!question.trim()) return;
                    void runAction('qa', question.trim());
                  }}
                  className="flex min-w-[240px] flex-1 items-center gap-2"
                >
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask a question across included sources..."
                    aria-label="Research session question"
                    className="min-w-0 flex-1 rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs text-octa-text placeholder:text-octa-muted focus:border-octa-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loading || includedSources.length === 0 || !question.trim()}
                    aria-label="Ask across research sources"
                    className="inline-flex items-center gap-1 rounded-lg bg-octa-accent px-3 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-45"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>Ask</span>
                  </button>
                </form>
              </div>
            </section>

            {/* Latest Run Results, Comparison Matrix & Organized Citations */}
            {latestRun && (
              <section className="flex flex-col gap-4 rounded-xl border border-octa-border bg-octa-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-octa-border pb-2">
                  <span className="font-mono text-xs font-semibold text-octa-accent">
                    {latestRun.action.toUpperCase()} · {latestRun.providerUsed}
                  </span>
                  <span className="font-mono text-[11px] text-octa-muted">
                    Sources processed ({latestRun.sourcesProcessed.length}):{' '}
                    {latestRun.sourcesProcessed.join(', ') || 'None'}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-octa-text">{latestRun.answer}</p>

                {latestRun.comparisonMatrix.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-octa-border bg-octa-bg">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="border-b border-octa-border bg-octa-surface text-[11px] text-octa-muted">
                        <tr>
                          <th className="px-3 py-2">Dimension / Source</th>
                          <th className="px-3 py-2">Key Focus / Agreement</th>
                          <th className="px-3 py-2">Distinct Differences</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-octa-border text-xs">
                        {latestRun.comparisonMatrix.map((row, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-medium text-octa-text">{row.topic}</td>
                            <td className="px-3 py-2 text-octa-muted">{row.agreement}</td>
                            <td className="px-3 py-2 text-octa-muted">{row.differences}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {latestRun.claims.length > 0 && (
                  <div className="flex flex-col gap-2">
                    {latestRun.claims.map((claim, idx) => (
                      <div
                        key={idx}
                        className="flex items-start justify-between gap-3 rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="mr-2 font-mono text-[10px] uppercase text-octa-teal">
                            [{claim.claimType}]
                          </span>
                          <span className="text-octa-text">{claim.text}</span>
                        </div>
                        {claim.verified && (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-octa-teal" />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {latestRun.citations.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-octa-muted">
                      Organized Citations ({latestRun.citations.length})
                    </h4>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {latestRun.citations.map((cit) => (
                        <button
                          key={cit.index}
                          type="button"
                          onClick={() => onOpenNewTab(cit.url)}
                          className="flex items-start justify-between gap-2 rounded-lg border border-octa-border bg-octa-bg p-3 text-left text-xs hover:border-octa-accent"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-octa-text">
                              [{cit.index}] {cit.title}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[10px] text-octa-muted">
                              {cit.url}
                            </div>
                            <div className="mt-1 font-mono text-[10px] text-octa-teal">
                              {cit.supportingClaimsCount} verified claim(s)
                            </div>
                          </div>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-octa-muted" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Export Preview */}
            {exportPreview && (
              <section className="rounded-xl border border-octa-border bg-octa-surface p-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-octa-muted">
                  Export Preview ({exportPreview.suggestedFilename}.md)
                </h3>
                <pre className="max-h-60 overflow-auto rounded-lg border border-octa-border bg-octa-bg p-3 font-mono text-[11px] text-octa-text">
                  {exportPreview.markdown}
                </pre>
              </section>
            )}

            {/* Optional Local Scheduled Research Tasks */}
            <section className="rounded-xl border border-octa-border bg-octa-surface p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                  Scheduled Local Research Tasks ({scheduledTasks.length})
                </h3>
                <span className="font-mono text-[10px] text-octa-teal">
                  Local-Only · User Controlled
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleanedTarget = scheduleTarget.trim();
                  if (!cleanedTarget) return;
                  void onCreateScheduledTask({
                    title: scheduleTitle.trim() || `Topic Watch: ${cleanedTarget}`,
                    taskType: 'topic_search',
                    target: cleanedTarget,
                    intervalMinutes: scheduleInterval
                  });
                  setScheduleTitle('');
                  setScheduleTarget('');
                }}
                className="mb-3 flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  value={scheduleTitle}
                  onChange={(e) => setScheduleTitle(e.target.value)}
                  placeholder="Schedule title..."
                  aria-label="Scheduled task title"
                  className="min-w-[140px] flex-1 rounded-lg border border-octa-border bg-octa-bg px-2.5 py-1.5 text-xs text-octa-text"
                />
                <input
                  type="text"
                  value={scheduleTarget}
                  onChange={(e) => setScheduleTarget(e.target.value)}
                  placeholder="Research topic query..."
                  aria-label="Scheduled task topic query"
                  className="min-w-[180px] flex-1 rounded-lg border border-octa-border bg-octa-bg px-2.5 py-1.5 text-xs text-octa-text"
                />
                <select
                  aria-label="Schedule interval"
                  value={scheduleInterval}
                  onChange={(e) => setScheduleInterval(Number(e.target.value))}
                  className="rounded-lg border border-octa-border bg-octa-bg px-2 py-1.5 text-xs text-octa-text"
                >
                  <option value={15}>Every 15m</option>
                  <option value={60}>Every 60m</option>
                  <option value={360}>Every 6h</option>
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-octa-accent px-3 py-1.5 text-xs font-semibold text-slate-950 hover:opacity-90"
                >
                  Schedule Task
                </button>
              </form>

              {scheduledTasks.length === 0 ? (
                <p className="text-xs text-octa-muted">
                  No local scheduled tasks configured. Add one above to run periodic topic refreshes.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {scheduledTasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex flex-col gap-1.5 rounded-lg border border-octa-border bg-octa-bg p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-octa-text">{task.title}</span>{' '}
                          <span className="font-mono text-[10px] text-octa-muted">
                            ({task.target} · every {task.intervalMinutes}m · {task.lastStatus})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void onToggleScheduledTask(task.id, !task.enabled)}
                            className="rounded border border-octa-border bg-octa-surface px-2 py-1 text-[11px] text-octa-text"
                          >
                            {task.enabled ? 'Pause' : 'Resume'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void onRunScheduledTaskNow(task.id)}
                            className="rounded border border-octa-teal/50 bg-octa-teal/15 px-2 py-1 text-[11px] font-medium text-octa-teal"
                          >
                            Run Now
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete schedule ${task.title}`}
                            onClick={() => void onDeleteScheduledTask(task.id)}
                            className="rounded border border-octa-border bg-octa-surface p-1 text-octa-muted hover:text-octa-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      {task.lastSummary && (
                        <div className="rounded border border-octa-border bg-octa-surface px-2.5 py-1.5 text-[11px] text-octa-muted">
                          {task.lastSummary}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
