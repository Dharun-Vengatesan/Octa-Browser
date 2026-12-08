import crypto from 'node:crypto';
import { BrowserWindow } from 'electron';
import type {
  AutopilotStepState,
  AutopilotTaskState
} from '@octa/shared-types';
import type { AICoreManager } from '../ai/AICoreManager';
import { IPC_CHANNELS } from '../ipc/channels';
import type { LocalDatabase } from '../storage/LocalDatabase';
import type { BrowserActionService } from './BrowserActionService';
import type { TabManager } from './TabManager';
import { isAllowedRemoteWebUrl } from './urlResolver';

export class AutopilotRunner {
  private readonly mainWindow: BrowserWindow;
  private readonly tabManager: TabManager;
  private readonly browserActions: BrowserActionService;
  private readonly aiCore: AICoreManager;
  private readonly db: LocalDatabase;

  private aborted = false;
  private approvalResolver: ((approved: boolean) => void) | null = null;

  private state: AutopilotTaskState = {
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
  };

  constructor(deps: {
    mainWindow: BrowserWindow;
    tabManager: TabManager;
    browserActions: BrowserActionService;
    aiCore: AICoreManager;
    db: LocalDatabase;
  }) {
    this.mainWindow = deps.mainWindow;
    this.tabManager = deps.tabManager;
    this.browserActions = deps.browserActions;
    this.aiCore = deps.aiCore;
    this.db = deps.db;
  }

  getState(): AutopilotTaskState {
    return structuredClone(this.state);
  }

  setEnabled(enabled: boolean): AutopilotTaskState {
    this.state.enabled = Boolean(enabled);
    if (!this.state.enabled) {
      this.emergencyStop();
    } else {
      this.emit();
    }
    return this.getState();
  }

  emergencyStop(): AutopilotTaskState {
    this.aborted = true;
    if (this.approvalResolver) {
      const resolve = this.approvalResolver;
      this.approvalResolver = null;
      resolve(false);
    }

    if (
      this.state.status === 'planning' ||
      this.state.status === 'running' ||
      this.state.status === 'awaiting_approval'
    ) {
      this.state.status = 'stopped';
      this.state.error = 'Emergency stop triggered by user.';
      for (const step of this.state.steps) {
        if (
          step.status === 'pending' ||
          step.status === 'running' ||
          step.status === 'awaiting_approval'
        ) {
          step.status = 'stopped';
        }
      }
      if (this.state.taskId) {
        this.db.updateAutomationTaskStatus(this.state.taskId, 'stopped', this.state.error);
        this.db.recordAutomationHistory({
          taskId: this.state.taskId,
          stepIndex: Math.max(0, this.state.currentStepIndex),
          tool: 'emergency_stop',
          detail: 'Autopilot stopped by user.',
          status: 'stopped'
        });
      }
    }

    this.emit();
    return this.getState();
  }

  approvePendingStep(approved: boolean): AutopilotTaskState {
    const pendingStep = this.state.steps.find((s) => s.status === 'awaiting_approval');
    if (pendingStep) {
      pendingStep.status = approved ? 'running' : 'stopped';
      if (!approved) {
        pendingStep.resultMessage = 'Denied by user.';
      }
    }
    if (!approved && this.state.status === 'awaiting_approval') {
      this.state.status = 'stopped';
      this.state.error = 'Execution stopped after user denied sensitive step.';
    } else if (approved && this.state.status === 'awaiting_approval') {
      this.state.status = 'running';
    }
    if (this.approvalResolver) {
      const resolve = this.approvalResolver;
      this.approvalResolver = null;
      resolve(Boolean(approved));
    }
    return this.getState();
  }

  async startTask(instruction: string): Promise<AutopilotTaskState> {
    const cleaned = instruction.trim();
    if (!this.state.enabled) {
      this.state = {
        ...this.state,
        status: 'failed',
        error: 'Enable Autopilot before running automation tasks.'
      };
      this.emit();
      return this.getState();
    }

    if (!cleaned) {
      this.state = {
        ...this.state,
        status: 'failed',
        error: 'Instruction cannot be empty.'
      };
      this.emit();
      return this.getState();
    }

    this.aborted = false;
    const taskId = crypto.randomUUID();
    const browserState = this.tabManager.getState();
    const activeTab = browserState.tabs.find((t) => t.id === browserState.activeTabId);

    this.state = {
      enabled: this.state.enabled,
      taskId,
      instruction: cleaned,
      plannerUsed: 'Planning...',
      status: 'planning',
      currentStepIndex: -1,
      steps: [],
      rejectedSteps: [],
      warnings: [],
      error: null
    };
    this.emit();

    const plan = await this.aiCore.planAutopilot({
      instruction: cleaned,
      activeTabId: activeTab?.id ?? '',
      activeTabUrl: activeTab?.url ?? '',
      activeTabTitle: activeTab?.title ?? '',
      openTabs: browserState.tabs.map((t) => ({ id: t.id, title: t.title, url: t.url })),
      settings: this.db.getSettings()
    });

    if (this.aborted) {
      return this.getState();
    }

    this.db.createAutomationTask({
      id: taskId,
      instruction: cleaned,
      status: plan.steps.length > 0 ? 'running' : 'failed',
      plannerUsed: plan.plannerUsed,
      planJson: JSON.stringify(plan.steps)
    });

    this.state.plannerUsed = plan.plannerUsed;
    this.state.steps = plan.steps;
    this.state.rejectedSteps = plan.rejectedSteps;
    this.state.warnings = plan.warnings;

    if (plan.steps.length === 0) {
      this.state.status = 'failed';
      this.state.error =
        plan.rejectedSteps[0] ?? plan.warnings[0] ?? 'No valid browser steps were planned.';
      this.db.updateAutomationTaskStatus(taskId, 'failed', this.state.error);
      this.emit();
      return this.getState();
    }

    this.state.status = 'running';
    this.emit();

    void this.executePlanSequentially(taskId);
    return this.getState();
  }

  private async executePlanSequentially(taskId: string): Promise<void> {
    for (let idx = 0; idx < this.state.steps.length; idx += 1) {
      if (this.aborted) return;

      const step = this.state.steps[idx];
      this.state.currentStepIndex = idx;
      step.status = 'running';
      this.emit();

      let approvedForSensitive = false;
      if (step.requiresConfirmation) {
        const approved = await this.waitForApproval(step);
        if (this.aborted || !approved) {
          step.status = 'stopped';
          step.resultMessage = 'Denied by user.';
          this.state.status = 'stopped';
          this.state.error = 'Execution stopped after user denied sensitive step.';
          this.db.updateAutomationTaskStatus(taskId, 'stopped', this.state.error);
          this.db.recordAutomationHistory({
            taskId,
            stepIndex: idx,
            tool: step.tool,
            detail: step.resultMessage,
            status: 'stopped'
          });
          this.emit();
          return;
        }
        approvedForSensitive = true;
      }

      const outcome = await this.executeSingleStep(step, approvedForSensitive);

      // If BrowserActionService detected a sensitive DOM submit/target at runtime, prompt now.
      if (outcome.requiresConfirmation && !approvedForSensitive) {
        step.confirmationReason = outcome.confirmationReason ?? outcome.message;
        const approved = await this.waitForApproval(step);
        if (this.aborted || !approved) {
          step.status = 'stopped';
          step.resultMessage = 'Denied by user.';
          this.state.status = 'stopped';
          this.state.error = 'Execution stopped after user denied sensitive step.';
          this.db.updateAutomationTaskStatus(taskId, 'stopped', this.state.error);
          this.db.recordAutomationHistory({
            taskId,
            stepIndex: idx,
            tool: step.tool,
            detail: step.resultMessage,
            status: 'stopped'
          });
          this.emit();
          return;
        }
        const retryOutcome = await this.executeSingleStep(step, true);
        this.applyStepOutcome(taskId, idx, step, retryOutcome);
        if (!retryOutcome.success) {
          return;
        }
        continue;
      }

      this.applyStepOutcome(taskId, idx, step, outcome);
      if (!outcome.success) {
        return;
      }
    }

    if (!this.aborted) {
      this.state.status = 'completed';
      this.db.updateAutomationTaskStatus(taskId, 'completed');
      this.emit();
    }
  }

  private applyStepOutcome(
    taskId: string,
    idx: number,
    step: AutopilotStepState,
    outcome: { success: boolean; message: string; blocked?: boolean }
  ): void {
    step.resultMessage = outcome.message;
    step.status = outcome.success ? 'completed' : outcome.blocked ? 'blocked' : 'failed';

    this.db.recordAutomationHistory({
      taskId,
      stepIndex: idx,
      tool: step.tool,
      detail: outcome.message,
      status: step.status
    });

    if (!outcome.success) {
      this.state.status = 'failed';
      this.state.error = outcome.message;
      this.db.updateAutomationTaskStatus(taskId, 'failed', outcome.message);
    }
    this.emit();
  }

  private waitForApproval(step: AutopilotStepState): Promise<boolean> {
    step.status = 'awaiting_approval';
    this.state.status = 'awaiting_approval';
    this.emit();

    return new Promise<boolean>((resolve) => {
      this.approvalResolver = resolve;
    });
  }

  private async executeSingleStep(
    step: AutopilotStepState,
    confirmed: boolean
  ): Promise<{
    success: boolean;
    message: string;
    requiresConfirmation?: boolean;
    confirmationReason?: string;
    blocked?: boolean;
  }> {
    const activeTabId = this.tabManager.getActiveTabId();

    switch (step.tool) {
      case 'open_tab': {
        const url = step.url ?? '';
        if (!isAllowedRemoteWebUrl(url)) {
          return { success: false, message: `Blocked unsafe URL: ${url}`, blocked: true };
        }
        const tab = this.tabManager.createTab(url, true);
        await this.waitForTabSettle(tab.id);
        return { success: true, message: `Opened new tab: ${url}` };
      }
      case 'switch_tab': {
        if (!step.tabId) return { success: false, message: 'No target tabId provided.' };
        this.tabManager.switchTab(step.tabId);
        return { success: true, message: `Switched to tab ${step.tabId}` };
      }
      case 'close_tab': {
        const targetId = step.tabId || activeTabId;
        this.tabManager.closeTab(targetId);
        return { success: true, message: `Closed tab ${targetId}` };
      }
      case 'navigate': {
        const res = await this.browserActions.execute({
          tabId: activeTabId,
          action: 'navigate',
          url: step.url ?? ''
        });
        if (res.success) {
          await this.waitForTabSettle(activeTabId);
        }
        return { success: res.success, message: res.message, blocked: !res.success };
      }
      case 'back':
      case 'forward':
      case 'reload':
      case 'screenshot':
      case 'extract_context': {
        const res = await this.browserActions.execute({
          tabId: activeTabId,
          action: step.tool
        });
        return { success: res.success, message: res.message };
      }
      case 'scroll': {
        const res = await this.browserActions.execute({
          tabId: activeTabId,
          action: 'scroll',
          direction: step.direction ?? 'down',
          amountPx: step.amountPx ?? 500
        });
        return { success: res.success, message: res.message };
      }
      case 'click': {
        const res = await this.browserActions.execute({
          tabId: activeTabId,
          action: 'click',
          target: step.target ?? '',
          confirmed
        });
        return {
          success: res.success,
          message: res.message,
          requiresConfirmation: res.requiresConfirmation,
          confirmationReason: res.confirmationReason
        };
      }
      case 'fill': {
        const res = await this.browserActions.execute({
          tabId: activeTabId,
          action: 'fill',
          target: step.target ?? '',
          value: step.value ?? '',
          confirmed
        });
        return {
          success: res.success,
          message: res.message,
          blocked: res.message.toLowerCase().includes('refused')
        };
      }
      case 'find_in_page': {
        const res = await this.browserActions.execute({
          tabId: activeTabId,
          action: 'find_in_page',
          value: step.value ?? ''
        });
        return { success: res.success, message: res.message };
      }
      default:
        return { success: false, message: `Unknown tool: ${step.tool}` };
    }
  }

  private waitForTabSettle(tabId: string, timeoutMs = 4000): Promise<void> {
    const wc = this.tabManager.getWebContentsForTab(tabId);
    if (!wc || !wc.isLoading()) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        wc.removeListener('did-stop-loading', done);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      wc.once('did-stop-loading', done);
    });
  }

  private emit(): void {
    if (this.mainWindow.isDestroyed() || this.mainWindow.webContents.isDestroyed()) {
      return;
    }
    this.mainWindow.webContents.send(IPC_CHANNELS.AUTOPILOT_STATE_CHANGED, this.getState());
  }
}
