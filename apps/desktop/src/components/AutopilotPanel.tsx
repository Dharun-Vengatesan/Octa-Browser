import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  OctagonAlert,
  Play,
  ShieldAlert,
  Trash2,
  XCircle
} from 'lucide-react';
import type { AutomationHistoryEntry, AutopilotTaskState } from '@octa/shared-types';

interface AutopilotPanelProps {
  state: AutopilotTaskState;
  history: AutomationHistoryEntry[];
  onSetEnabled: (enabled: boolean) => Promise<void>;
  onStartTask: (instruction: string) => Promise<void>;
  onApproveStep: (approved: boolean) => Promise<void>;
  onEmergencyStop: () => Promise<void>;
  onRefreshHistory: () => Promise<void>;
  onClearHistory: () => Promise<void>;
}

export const AutopilotPanel: React.FC<AutopilotPanelProps> = ({
  state,
  history,
  onSetEnabled,
  onStartTask,
  onApproveStep,
  onEmergencyStop,
  onRefreshHistory,
  onClearHistory
}) => {
  const [instruction, setInstruction] = useState('');

  useEffect(() => {
    void onRefreshHistory();
  }, [onRefreshHistory]);

  const isRunning =
    state.status === 'planning' ||
    state.status === 'running' ||
    state.status === 'awaiting_approval';

  const pendingStep = state.steps.find((s) => s.status === 'awaiting_approval') ?? null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = instruction.trim();
    if (!cleaned) return;
    await onStartTask(cleaned);
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      {/* Enable / Disable & Emergency Stop */}
      <div className="rounded-xl border border-octa-border bg-octa-bg p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 font-medium text-octa-text">
            <input
              type="checkbox"
              aria-label="Enable OCTA Autopilot"
              checked={state.enabled}
              onChange={(e) => void onSetEnabled(e.target.checked)}
              className="h-3.5 w-3.5 accent-octa-accent"
            />
            <span>Enable Autopilot</span>
          </label>

          <button
            type="button"
            onClick={() => void onEmergencyStop()}
            aria-label="Emergency Stop Autopilot"
            className="inline-flex items-center gap-1 rounded-md border border-octa-danger/60 bg-octa-danger/20 px-2.5 py-1 text-[11px] font-semibold text-octa-danger hover:bg-octa-danger/30"
          >
            <OctagonAlert className="h-3.5 w-3.5" />
            <span>STOP</span>
          </button>
        </div>

        <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-octa-muted">
          <span>Status: {state.status.toUpperCase()}</span>
          {state.plannerUsed && <span className="truncate">{state.plannerUsed}</span>}
        </div>
      </div>

      {/* Task Input */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col gap-2 rounded-xl border border-octa-border bg-octa-bg p-3 text-xs"
      >
        <textarea
          rows={2}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder='e.g. "Go to https://example.com, fill search with solar, and scroll down"'
          aria-label="Autopilot task instruction"
          className="w-full resize-none rounded-lg border border-octa-border bg-octa-surface px-2.5 py-2 text-xs text-octa-text placeholder:text-octa-muted focus:border-octa-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={!state.enabled || isRunning || !instruction.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-octa-accent px-3 py-1.5 text-xs font-semibold text-slate-950 hover:opacity-90 disabled:opacity-45"
        >
          {isRunning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          <span>{isRunning ? 'Running Task...' : 'Run Autopilot Task'}</span>
        </button>
      </form>

      {/* Approval Request Banner */}
      {state.status === 'awaiting_approval' && pendingStep && (
        <div
          role="alert"
          className="rounded-xl border border-octa-warning/60 bg-octa-warning/15 p-3 text-xs text-octa-warning"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-semibold">Approval Required: {pendingStep.description}</div>
              <div className="mt-1 text-[11px]">
                {pendingStep.confirmationReason ??
                  'This step interacts with a sensitive or form-submitting element.'}
              </div>
            </div>
          </div>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={() => void onApproveStep(true)}
              className="flex-1 rounded-md bg-octa-teal px-2.5 py-1 font-semibold text-slate-950"
            >
              Approve Step
            </button>
            <button
              type="button"
              onClick={() => void onApproveStep(false)}
              className="flex-1 rounded-md border border-octa-danger/60 bg-octa-danger/20 px-2.5 py-1 font-semibold text-octa-danger"
            >
              Deny & Stop
            </button>
          </div>
        </div>
      )}

      {/* Warnings / Errors */}
      {state.error && (
        <div className="flex items-start gap-2 rounded-lg border border-octa-danger/40 bg-octa-danger/10 px-3 py-2 text-[11px] text-octa-danger">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{state.error}</span>
        </div>
      )}

      {/* Current Plan & Step Progress */}
      {state.steps.length > 0 && (
        <div className="rounded-xl border border-octa-border bg-octa-bg p-3 text-xs">
          <div className="mb-2 font-semibold text-octa-text">
            Execution Progress ({state.steps.filter((s) => s.status === 'completed').length}/
            {state.steps.length})
          </div>
          <div className="flex max-h-40 flex-col gap-1.5 overflow-y-auto">
            {state.steps.map((step) => (
              <div
                key={step.stepIndex}
                className="flex items-start justify-between gap-2 rounded-lg border border-octa-border bg-octa-surface px-2.5 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-octa-text">
                    {step.stepIndex + 1}. {step.description}
                  </div>
                  {step.resultMessage && (
                    <div className="mt-0.5 truncate font-mono text-[10px] text-octa-muted">
                      {step.resultMessage}
                    </div>
                  )}
                </div>
                <span className="mt-0.5 shrink-0 font-mono text-[10px] uppercase">
                  {step.status === 'completed' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-octa-teal" />
                  ) : step.status === 'running' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-octa-accent" />
                  ) : step.status === 'failed' || step.status === 'blocked' ? (
                    <XCircle className="h-3.5 w-3.5 text-octa-danger" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 text-octa-muted" />
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Visible Action History */}
      <div className="rounded-xl border border-octa-border bg-octa-bg p-3 text-xs">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold text-octa-text">
            Action History ({history.length})
          </span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearHistory()}
              aria-label="Clear automation history"
              className="inline-flex items-center gap-1 text-[11px] text-octa-muted hover:text-octa-danger"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <p className="text-[11px] text-octa-muted">No automation actions recorded yet.</p>
        ) : (
          <div className="flex max-h-36 flex-col gap-1 overflow-y-auto font-mono text-[10px]">
            {history.slice(0, 15).map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-2 rounded border border-octa-border bg-octa-surface px-2 py-1"
              >
                <span className="truncate text-octa-text">
                  [{entry.tool}] {entry.detail}
                </span>
                <span
                  className={`shrink-0 uppercase ${
                    entry.status === 'completed'
                      ? 'text-octa-teal'
                      : entry.status === 'stopped'
                        ? 'text-octa-warning'
                        : 'text-octa-danger'
                  }`}
                >
                  {entry.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
