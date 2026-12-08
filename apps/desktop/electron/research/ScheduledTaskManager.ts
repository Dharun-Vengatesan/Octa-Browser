import { BrowserWindow } from 'electron';
import type { ScheduledResearchTask, ScheduledTaskType } from '@octa/shared-types';
import type { AICoreManager } from '../ai/AICoreManager';
import { IPC_CHANNELS } from '../ipc/channels';
import type { LocalDatabase } from '../storage/LocalDatabase';

export class ScheduledTaskManager {
  private readonly mainWindow: BrowserWindow;
  private readonly db: LocalDatabase;
  private readonly aiCore: AICoreManager;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(deps: { mainWindow: BrowserWindow; db: LocalDatabase; aiCore: AICoreManager }) {
    this.mainWindow = deps.mainWindow;
    this.db = deps.db;
    this.aiCore = deps.aiCore;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tickDueTasks();
    }, 30_000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  listTasks(): ScheduledResearchTask[] {
    return this.db.listScheduledTasks();
  }

  createTask(input: {
    title: string;
    taskType: ScheduledTaskType;
    target: string;
    intervalMinutes: number;
  }): ScheduledResearchTask[] {
    this.db.createScheduledTask(input);
    const list = this.db.listScheduledTasks();
    this.emit(list);
    return list;
  }

  toggleTask(taskId: string, enabled: boolean): ScheduledResearchTask[] {
    const list = this.db.toggleScheduledTask(taskId, enabled);
    this.emit(list);
    return list;
  }

  deleteTask(taskId: string): ScheduledResearchTask[] {
    const list = this.db.deleteScheduledTask(taskId);
    this.emit(list);
    return list;
  }

  async runTaskNow(taskId: string): Promise<ScheduledResearchTask[]> {
    const task = this.db.listScheduledTasks().find((t) => t.id === taskId);
    if (!task) {
      return this.db.listScheduledTasks();
    }

    await this.executeTask(task);
    const updated = this.db.listScheduledTasks();
    this.emit(updated);
    return updated;
  }

  private async tickDueTasks(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const now = Date.now();
      const tasks = this.db.listScheduledTasks();
      for (const task of tasks) {
        if (!task.enabled) continue;
        const nextMs = Date.parse(task.nextRunAt);
        if (Number.isFinite(nextMs) && nextMs <= now) {
          await this.executeTask(task);
        }
      }
      this.emit(this.db.listScheduledTasks());
    } finally {
      this.running = false;
    }
  }

  private async executeTask(task: ScheduledResearchTask): Promise<void> {
    const settings = this.db.getSettings();
    try {
      if (task.taskType === 'session_refresh') {
        const session = this.db.getResearchSession(task.target);
        if (!session) {
          this.db.recordScheduledTaskRun({
            taskId: task.id,
            status: 'failed',
            summary: 'Target research session no longer exists.',
            intervalMinutes: task.intervalMinutes
          });
          return;
        }
        const run = await this.aiCore.runResearchAnalysis({
          sessionTitle: session.title,
          action: 'summarize',
          prompt: `Scheduled refresh summary for ${session.title}`,
          providerPreference: 'local',
          sources: session.sources,
          cloudAuthorized: false,
          cloudApiKey: null,
          settings
        });
        this.db.recordResearchRun(session.id, run);
        this.db.recordScheduledTaskRun({
          taskId: task.id,
          status: 'succeeded',
          summary: `${run.providerUsed}: ${run.answer}`,
          intervalMinutes: task.intervalMinutes
        });
        return;
      }

      // Default: 'topic_search' runs local/offline grounded search (never silent cloud).
      const safeSettings =
        settings.aiMode === 'cloud' ? { ...settings, aiMode: 'local' as const } : settings;
      const res = await this.aiCore.runAISearch(
        {
          query: task.target,
          maxSources: 3,
          cloudAuthorized: false,
          useDemoFallback: true
        },
        safeSettings
      );
      this.db.recordScheduledTaskRun({
        taskId: task.id,
        status: 'succeeded',
        summary: `${res.disclosure.aiProviderUsed}: ${res.summaryMarkdown}`,
        intervalMinutes: task.intervalMinutes
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scheduled execution failed.';
      this.db.recordScheduledTaskRun({
        taskId: task.id,
        status: 'failed',
        summary: msg,
        intervalMinutes: task.intervalMinutes
      });
    }
  }

  private emit(tasks: ScheduledResearchTask[]): void {
    if (this.mainWindow.isDestroyed() || this.mainWindow.webContents.isDestroyed()) {
      return;
    }
    this.mainWindow.webContents.send(IPC_CHANNELS.SCHEDULER_UPDATED, tasks);
  }
}
