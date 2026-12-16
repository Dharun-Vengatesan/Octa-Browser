import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, safeStorage, type IpcMainInvokeEvent } from 'electron';
import type {
  AISearchRequestInput,
  AppSettings,
  AssistantAnalyzeInput,
  BrowserActionRequest,
  ClearDataOptions,
  IntelligenceCommandInput,
  LiveChatSendInput,
  PermissionKey,
  ProviderPreference,
  ResearchAction,
  ResearchSourceRecord,
  ScheduledTaskType,
  ViewportBounds,
  VoiceConfiguration
} from '@octa/shared-types';
import { OCTA_VERSION } from '@octa/shared-config';
import type { AICoreManager } from '../ai/AICoreManager';
import type { AutopilotRunner } from '../browser/AutopilotRunner';
import type { BrowserActionService } from '../browser/BrowserActionService';
import type { TabManager } from '../browser/TabManager';
import type { PrivacyGuard } from '../privacy/PrivacyGuard';
import type { ScheduledTaskManager } from '../research/ScheduledTaskManager';
import type { LocalDatabase } from '../storage/LocalDatabase';
import { IPC_CHANNELS } from './channels';

function isTrustedShellSender(event: IpcMainInvokeEvent, mainWindow: BrowserWindow): boolean {
  if (mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    return false;
  }
  const frameUrl = event.senderFrame?.url ?? '';
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    return frameUrl.startsWith(devUrl);
  }
  return frameUrl.startsWith('file://');
}

export function registerIpcHandlers(deps: {
  mainWindow: BrowserWindow;
  tabManager: TabManager;
  browserActions: BrowserActionService;
  autopilot: AutopilotRunner;
  scheduler: ScheduledTaskManager;
  db: LocalDatabase;
  privacyGuard: PrivacyGuard;
  aiCore: AICoreManager;
}): void {
  const { mainWindow, tabManager, browserActions, autopilot, scheduler, db, privacyGuard, aiCore } = deps;

  const handle = <TArgs extends unknown[], TResult>(
    channel: string,
    fn: (...args: TArgs) => TResult | Promise<TResult>
  ) => {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      if (!isTrustedShellSender(event, mainWindow)) {
        throw new Error(`Untrusted IPC sender rejected for channel ${channel}`);
      }
      return fn(...(args as TArgs));
    });
  };

  handle(IPC_CHANNELS.BROWSER_GET_STATE, () => tabManager.getState());
  handle(IPC_CHANNELS.BROWSER_NEW_TAB, (initialUrl?: string) =>
    tabManager.createTab(typeof initialUrl === 'string' ? initialUrl : undefined, true)
  );
  handle(IPC_CHANNELS.BROWSER_CLOSE_TAB, (tabId: string) => tabManager.closeTab(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_SWITCH_TAB, (tabId: string) => tabManager.switchTab(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_NAVIGATE, (tabId: string, input: string) =>
    tabManager.navigate(String(tabId), String(input ?? ''))
  );
  handle(IPC_CHANNELS.BROWSER_GO_BACK, (tabId: string) => tabManager.goBack(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_GO_FORWARD, (tabId: string) => tabManager.goForward(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_RELOAD, (tabId: string) => tabManager.reload(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_STOP, (tabId: string) => tabManager.stop(String(tabId)));
  handle(IPC_CHANNELS.BROWSER_SET_BOUNDS, (bounds: ViewportBounds) => {
    if (
      bounds &&
      typeof bounds.x === 'number' &&
      typeof bounds.y === 'number' &&
      typeof bounds.width === 'number' &&
      typeof bounds.height === 'number'
    ) {
      tabManager.setViewportBounds(bounds);
    }
  });
  handle(IPC_CHANNELS.BROWSER_SET_OVERLAY_OPEN, (open: boolean) => {
    tabManager.setOverlayOpen(Boolean(open));
  });
  handle(IPC_CHANNELS.BROWSER_HIBERNATE_INACTIVE, (force?: boolean) =>
    tabManager.hibernateInactiveTabs(Boolean(force))
  );

  handle(IPC_CHANNELS.WINDOW_MINIMIZE, () => {
    mainWindow.minimize();
  });
  handle(IPC_CHANNELS.WINDOW_MAXIMIZE_TOGGLE, () => {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    tabManager.emitState();
    return mainWindow.isMaximized();
  });
  handle(IPC_CHANNELS.WINDOW_CLOSE, () => {
    mainWindow.close();
  });

  handle(IPC_CHANNELS.SETTINGS_GET, () => db.getSettings());
  handle(IPC_CHANNELS.SETTINGS_UPDATE, (patch: Partial<AppSettings>) => {
    const updated = db.saveSettings(patch ?? {});
    privacyGuard.updateSettings(updated);
    return updated;
  });
  handle(IPC_CHANNELS.SETTINGS_SET_CLOUD_API_KEY, (rawKey: string | null) => {
    const encryptFn = safeStorage.isEncryptionAvailable()
      ? (s: string) => safeStorage.encryptString(s)
      : null;
    const updated = db.setCloudApiKey(rawKey, encryptFn);
    privacyGuard.updateSettings(updated);
    return updated;
  });

  handle(IPC_CHANNELS.BOOKMARKS_LIST, () => db.listBookmarks());
  handle(IPC_CHANNELS.BOOKMARKS_TOGGLE, (url: string, title: string) =>
    db.toggleBookmark(String(url), String(title))
  );
  handle(IPC_CHANNELS.HISTORY_LIST, (limit?: number) =>
    db.listHistory(typeof limit === 'number' ? limit : 100)
  );

  handle(IPC_CHANNELS.PRIVACY_GET_SNAPSHOT, () => privacyGuard.getRuntimeSnapshot());
  handle(IPC_CHANNELS.PRIVACY_CLEAR_DATA, async (options?: Partial<ClearDataOptions>) => {
    await privacyGuard.clearBrowsingData(options);
    return privacyGuard.getRuntimeSnapshot();
  });
  handle(
    IPC_CHANNELS.PRIVACY_SET_SITE_PERMISSION,
    (origin: string, permission: PermissionKey, decision: 'allow' | 'deny') => {
      db.setSitePermission(String(origin), permission, decision === 'allow' ? 'allow' : 'deny');
      return privacyGuard.getRuntimeSnapshot();
    }
  );
  handle(
    IPC_CHANNELS.PRIVACY_REMOVE_SITE_PERMISSION,
    (origin: string, permission: PermissionKey) => {
      db.removeSitePermission(String(origin), permission);
      return privacyGuard.getRuntimeSnapshot();
    }
  );
  handle(
    IPC_CHANNELS.PRIVACY_RESPOND_PERMISSION_PROMPT,
    (promptId: string, decision: 'allow' | 'deny', rememberForSite: boolean) => {
      privacyGuard.respondToPermissionPrompt(
        String(promptId),
        decision === 'allow' ? 'allow' : 'deny',
        Boolean(rememberForSite)
      );
      return privacyGuard.getRuntimeSnapshot();
    }
  );

  handle(IPC_CHANNELS.AI_CORE_HEALTH, (checkOllama?: boolean) => {
    const settings = db.getSettings();
    return aiCore.checkHealth(settings.aiMode, Boolean(checkOllama), settings.ollamaEndpoint);
  });

  handle(IPC_CHANNELS.AI_SEARCH_RUN, async (input: AISearchRequestInput) => {
    const settings = db.getSettings();
    const cleanedQuery = String(input?.query ?? '').trim();
    const result = await aiCore.runAISearch(
      {
        query: cleanedQuery,
        cloudAuthorized: Boolean(input?.cloudAuthorized),
        useDemoFallback: input?.useDemoFallback ?? true,
        maxSources: typeof input?.maxSources === 'number' ? input.maxSources : 5
      },
      settings
    );
    if (cleanedQuery && settings.aiMode !== 'offline') {
      db.recordSearchHistory(cleanedQuery, settings.searchProvider, settings.aiMode);
    }
    return result;
  });

  handle(IPC_CHANNELS.AI_ASSISTANT_ANALYZE, async (input: AssistantAnalyzeInput) => {
    const settings = db.getSettings();
    const uniqueTabIds = Array.from(
      new Set((input?.selectedTabIds ?? []).map((id) => String(id)))
    );

    const extracted = await Promise.all(
      uniqueTabIds.map((tabId) => tabManager.extractSelectedTabContent(tabId))
    );
    const selectedPages = extracted.filter((item): item is NonNullable<typeof item> => item !== null);

    const decryptFn = safeStorage.isEncryptionAvailable()
      ? (buf: Buffer) => safeStorage.decryptString(buf)
      : null;
    const cloudApiKey = input?.cloudAuthorized ? db.getCloudApiKey(decryptFn) : null;

    const response = await aiCore.runAssistant({
      prompt: String(input?.prompt ?? '').trim() || 'Summarize the selected page.',
      task: input?.task ?? 'qa',
      providerPreference: input?.providerPreference ?? 'auto',
      selectedPages,
      cloudAuthorized: Boolean(input?.cloudAuthorized),
      cloudApiKey,
      settings
    });

    if (response.pagesProcessed.length > 0 && response.inferenceLocation !== 'none') {
      privacyGuard.recordAISharedPages(response.pagesProcessed);
    }

    return response;
  });

  handle(IPC_CHANNELS.AI_OLLAMA_MODELS, () => {
    const settings = db.getSettings();
    return aiCore.listOllamaModels(settings.ollamaEndpoint);
  });

  handle(IPC_CHANNELS.LIVE_LIST_CONVERSATIONS, () => db.listConversations());
  handle(IPC_CHANNELS.LIVE_CREATE_CONVERSATION, (title?: string) =>
    db.createConversation(typeof title === 'string' ? title : 'New Conversation')
  );
  handle(IPC_CHANNELS.LIVE_SEND_MESSAGE, async (input: LiveChatSendInput) => {
    const settings = db.getSettings();
    let conversation = db.getConversation(String(input.conversationId));
    if (!conversation) {
      conversation = db.createConversation('New Conversation');
    }

    const userText = String(input.message ?? '').trim();
    if (!userText) {
      return {
        conversation,
        ollamaReachable: false,
        modelAvailable: false,
        fallbackUsed: false
      };
    }

    const priorHistory = conversation.messages;
    db.appendConversationMessage({
      conversationId: conversation.id,
      role: 'user',
      content: userText
    });

    const uniqueTabIds = Array.from(
      new Set((input.selectedTabIds ?? []).map((id) => String(id)))
    );
    const extracted = await Promise.all(
      uniqueTabIds.map((tabId) => tabManager.extractSelectedTabContent(tabId))
    );
    const selectedPages = extracted.filter((item): item is NonNullable<typeof item> => item !== null);

    const res = await aiCore.sendLiveChat({
      conversationId: conversation.id,
      message: userText,
      history: priorHistory,
      selectedPages,
      settings
    });

    if (res.pagesProcessed.length > 0 && res.inferenceLocation !== 'none') {
      privacyGuard.recordAISharedPages(res.pagesProcessed);
    }

    const updated =
      db.appendConversationMessage({
        conversationId: conversation.id,
        role: 'assistant',
        content: res.reply,
        modelUsed: res.modelUsed,
        inferenceLocation: res.inferenceLocation,
        pagesProcessed: res.pagesProcessed,
        errorStatus: res.fallbackReason ?? null
      }) ?? conversation;

    return {
      conversation: updated,
      ollamaReachable: res.ollamaReachable,
      modelAvailable: res.modelAvailable,
      fallbackUsed: res.fallbackUsed,
      fallbackReason: res.fallbackReason ?? null,
      aborted: res.aborted ?? false
    };
  });
  handle(IPC_CHANNELS.LIVE_STOP_RESPONSE, (conversationId: string) =>
    aiCore.stopLiveChat(String(conversationId))
  );
  handle(IPC_CHANNELS.LIVE_CLEAR_CONVERSATION, (conversationId: string) =>
    db.clearConversation(String(conversationId))
  );
  handle(IPC_CHANNELS.LIVE_DELETE_CONVERSATION, (conversationId: string) => {
    db.deleteConversation(String(conversationId));
    return db.listConversations();
  });
  handle(IPC_CHANNELS.LIVE_OLLAMA_STATUS, () => {
    const settings = db.getSettings();
    return aiCore.getOllamaStatus(settings.ollamaEndpoint, settings.preferredLocalModel);
  });
  handle(IPC_CHANNELS.LIVE_GET_VOICE_CONFIG, () => db.getVoiceConfiguration());
  handle(IPC_CHANNELS.LIVE_SAVE_VOICE_CONFIG, (patch: Partial<VoiceConfiguration>) =>
    db.saveVoiceConfiguration(patch ?? {})
  );

  handle(IPC_CHANNELS.ACTION_EXECUTE, (req: BrowserActionRequest) =>
    browserActions.execute(req)
  );
  handle(IPC_CHANNELS.ACTION_LIST_HISTORY, (limit?: number) =>
    db.listBrowserActions(typeof limit === 'number' ? limit : 60)
  );
  handle(IPC_CHANNELS.ACTION_CLEAR_HISTORY, () => {
    db.clearBrowserActions();
    return [];
  });
  handle(IPC_CHANNELS.DOWNLOADS_LIST, () => db.listDownloads());
  handle(IPC_CHANNELS.DOWNLOADS_CLEAR, () => {
    db.clearDownloads();
    return [];
  });
  handle(IPC_CHANNELS.DOWNLOADS_DELETE_FILE, (downloadId: string) => {
    const entry = db.getDownloadById(String(downloadId ?? ''));
    if (entry?.savePath) {
      const downloadsDir = path.resolve(app.getPath('downloads'));
      const resolvedTarget = path.resolve(entry.savePath);
      const rel = path.relative(downloadsDir, resolvedTarget);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
        try {
          if (fs.existsSync(resolvedTarget)) {
            fs.unlinkSync(resolvedTarget);
          }
        } catch {
          // Ignore file removal error if already removed externally.
        }
      }
    }
    if (entry) {
      db.deleteDownloadRecord(entry.id);
    }
    return db.listDownloads();
  });

  handle(IPC_CHANNELS.AUTOPILOT_GET_STATE, () => autopilot.getState());
  handle(IPC_CHANNELS.AUTOPILOT_SET_ENABLED, (enabled: boolean) =>
    autopilot.setEnabled(Boolean(enabled))
  );
  handle(IPC_CHANNELS.AUTOPILOT_START_TASK, (instruction: string) =>
    autopilot.startTask(String(instruction ?? ''))
  );
  handle(IPC_CHANNELS.AUTOPILOT_APPROVE_STEP, (approved: boolean) =>
    autopilot.approvePendingStep(Boolean(approved))
  );
  handle(IPC_CHANNELS.AUTOPILOT_STOP, () => autopilot.emergencyStop());
  handle(IPC_CHANNELS.AUTOPILOT_LIST_HISTORY, (limit?: number) =>
    db.listAutomationHistory(typeof limit === 'number' ? limit : 60)
  );
  handle(IPC_CHANNELS.AUTOPILOT_CLEAR_HISTORY, () => {
    db.clearAutomationRecords();
    return [];
  });

  handle(
    IPC_CHANNELS.INTELLIGENCE_RUN_COMMAND,
    async (input: IntelligenceCommandInput) => {
      const commandText = String(input?.command ?? '').trim();
      if (!commandText) {
        return null;
      }

      const settings = db.getSettings();
      const decryptFn = safeStorage.isEncryptionAvailable()
        ? (buf: Buffer) => safeStorage.decryptString(buf)
        : null;
      const cloudApiKey = input?.cloudAuthorized ? db.getCloudApiKey(decryptFn) : null;

      let conversation =
        (input.conversationId ? db.getConversation(String(input.conversationId)) : null) ??
        db.listConversations()[0] ??
        db.createConversation('OCTA Intelligence');

      conversation =
        db.appendConversationMessage({
          conversationId: conversation.id,
          role: 'user',
          content: commandText
        }) ?? conversation;

      const uniqueTabIds = Array.from(
        new Set((input.selectedTabIds ?? []).map((id) => String(id)))
      );
      const extracted = await Promise.all(
        uniqueTabIds.map((tabId) => tabManager.extractSelectedTabContent(tabId))
      );
      let selectedSources: ResearchSourceRecord[] = extracted
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .map((item) => ({
          id: item.tabId,
          tabId: item.tabId,
          title: item.title,
          url: item.url,
          excerpt: item.text.slice(0, 260),
          text: item.text,
          excluded: false,
          addedAt: new Date().toISOString()
        }));

      const activeSession = input.activeSessionId
        ? db.getResearchSession(String(input.activeSessionId))
        : null;
      if (selectedSources.length === 0 && activeSession) {
        selectedSources = activeSession.sources;
      }

      const intelResult = await aiCore.runIntelligenceCommand({
        command: commandText,
        selectedSources,
        providerPreference: input.providerPreference ?? 'auto',
        cloudAuthorized: Boolean(input.cloudAuthorized),
        cloudApiKey,
        settings
      });

      if (intelResult.sourcesProcessed.length > 0 && intelResult.inferenceLocation !== 'none') {
        privacyGuard.recordAISharedPages(intelResult.sourcesProcessed);
      }

      if (intelResult.intent === 'research_topic' && intelResult.citations.length > 0) {
        const created = db.createResearchSession(commandText.slice(0, 80));
        for (const cite of intelResult.citations) {
          db.addResearchSource(created.id, {
            tabId: null,
            title: cite.title,
            url: cite.url,
            text: cite.excerpt
          });
        }
        intelResult.createdSessionId = created.id;
      }

      if (intelResult.intent === 'save_research' && !intelResult.requiresTabSelection) {
        let sessionToSave = activeSession;
        if (!sessionToSave) {
          sessionToSave = db.createResearchSession(`Saved Research (${new Date().toLocaleTimeString()})`);
          for (const src of selectedSources.filter((s) => !s.excluded)) {
            db.addResearchSource(sessionToSave.id, {
              tabId: src.tabId,
              title: src.title,
              url: src.url,
              text: src.text
            });
          }
        }
        db.recordResearchRun(sessionToSave.id, {
          action: 'summarize',
          prompt: commandText,
          answer: intelResult.answer,
          claims: intelResult.claims,
          comparisonMatrix: intelResult.comparisonMatrix,
          citations: intelResult.citations,
          providerUsed: intelResult.providerUsed,
          inferenceLocation: intelResult.inferenceLocation,
          sourcesProcessed: intelResult.sourcesProcessed,
          fallbackUsed: intelResult.inferenceLocation === 'extractive-local',
          requiresUserDecision: intelResult.requiresTabSelection,
          warnings: intelResult.warnings,
          latencyMs: intelResult.latencyMs
        });
        const exported = db.exportResearchSession(sessionToSave.id);
        if (exported) {
          const exportDir = path.join(app.getPath('userData'), 'research-exports');
          fs.mkdirSync(exportDir, { recursive: true });
          const filePath = path.join(exportDir, `${exported.suggestedFilename}-${Date.now()}.md`);
          fs.writeFileSync(filePath, exported.markdown, 'utf8');
          intelResult.savedFilePath = filePath;
          intelResult.createdSessionId = sessionToSave.id;
        }
      }

      const replyParts = [intelResult.answer];
      if (intelResult.comparisonMatrix.length > 0) {
        const rowsText = intelResult.comparisonMatrix
          .map((row) => `- **${row.topic}**: ${row.agreement} | _Diff:_ ${row.differences}`)
          .join('\n');
        replyParts.push(`**Comparison Matrix:**\n${rowsText}`);
      }
      if (intelResult.citations.length > 0) {
        const citesText = intelResult.citations
          .map((c) => `- [${c.index}] ${c.title} (${c.url})`)
          .join('\n');
        replyParts.push(`**Sources (${intelResult.citations.length}):**\n${citesText}`);
      }
      if (intelResult.savedFilePath) {
        replyParts.push(`**Saved Markdown Export:** \`${intelResult.savedFilePath}\``);
      }
      if (intelResult.warnings.length > 0) {
        replyParts.push(`_${intelResult.warnings[0]}_`);
      }

      const chatInferenceLocation: 'local' | 'extractive-local' | 'none' =
        intelResult.inferenceLocation === 'local'
          ? 'local'
          : intelResult.inferenceLocation === 'extractive-local'
            ? 'extractive-local'
            : 'none';

      const updatedConv =
        db.appendConversationMessage({
          conversationId: conversation.id,
          role: 'assistant',
          content: replyParts.join('\n\n'),
          modelUsed: intelResult.providerUsed,
          inferenceLocation: chatInferenceLocation,
          pagesProcessed: intelResult.sourcesProcessed,
          errorStatus: intelResult.requiresTabSelection ? 'tab-selection-required' : null
        }) ?? conversation;

      intelResult.conversation = updatedConv;
      return intelResult;
    }
  );

  handle(IPC_CHANNELS.SCHEDULER_LIST, () => scheduler.listTasks());
  handle(
    IPC_CHANNELS.SCHEDULER_CREATE,
    (input: {
      title: string;
      taskType: ScheduledTaskType;
      target: string;
      intervalMinutes: number;
    }) =>
      scheduler.createTask({
        title: String(input?.title ?? 'Scheduled Research'),
        taskType: input?.taskType === 'session_refresh' ? 'session_refresh' : 'topic_search',
        target: String(input?.target ?? ''),
        intervalMinutes: Number(input?.intervalMinutes ?? 60)
      })
  );
  handle(IPC_CHANNELS.SCHEDULER_TOGGLE, (taskId: string, enabled: boolean) =>
    scheduler.toggleTask(String(taskId), Boolean(enabled))
  );
  handle(IPC_CHANNELS.SCHEDULER_RUN_NOW, (taskId: string) => scheduler.runTaskNow(String(taskId)));
  handle(IPC_CHANNELS.SCHEDULER_DELETE, (taskId: string) => scheduler.deleteTask(String(taskId)));

  handle(IPC_CHANNELS.VOICE_GET_STATUS, () => {
    const cfg = db.getVoiceConfiguration();
    return aiCore.getVoicePipelineStatus(cfg.ttsVoice);
  });
  handle(IPC_CHANNELS.VOICE_TRANSCRIBE, (audioBase64: string) => {
    const cfg = db.getVoiceConfiguration();
    return aiCore.transcribeVoiceAudio(String(audioBase64 ?? ''), cfg.silenceMs);
  });
  handle(IPC_CHANNELS.VOICE_SYNTHESIZE, (text: string) => {
    const cfg = db.getVoiceConfiguration();
    return aiCore.synthesizeVoiceSpeech(String(text ?? ''), cfg.ttsVoice);
  });

  handle(IPC_CHANNELS.RESEARCH_LIST_SESSIONS, () => db.listResearchSessions());
  handle(IPC_CHANNELS.RESEARCH_CREATE_SESSION, (title: string) =>
    db.createResearchSession(String(title ?? 'Untitled Research Session'))
  );
  handle(IPC_CHANNELS.RESEARCH_DELETE_SESSION, (sessionId: string) => {
    db.deleteResearchSession(String(sessionId));
    return db.listResearchSessions();
  });
  handle(IPC_CHANNELS.RESEARCH_ADD_TABS, async (sessionId: string, tabIds: string[]) => {
    const uniqueTabIds = Array.from(new Set((tabIds ?? []).map((id) => String(id))));
    for (const tabId of uniqueTabIds) {
      const extracted = await tabManager.extractSelectedTabContent(tabId);
      if (extracted) {
        db.addResearchSource(String(sessionId), {
          tabId: extracted.tabId,
          title: extracted.title,
          url: extracted.url,
          text: extracted.text
        });
      }
    }
    return db.getResearchSession(String(sessionId));
  });
  handle(IPC_CHANNELS.RESEARCH_TOGGLE_EXCLUDED, (sessionId: string, sourceId: string) =>
    db.toggleResearchSourceExcluded(String(sessionId), String(sourceId))
  );
  handle(IPC_CHANNELS.RESEARCH_REMOVE_SOURCE, (sessionId: string, sourceId: string) =>
    db.removeResearchSource(String(sessionId), String(sourceId))
  );
  handle(
    IPC_CHANNELS.RESEARCH_ANALYZE,
    async (input: {
      sessionId: string;
      action: ResearchAction;
      prompt: string;
      providerPreference?: ProviderPreference;
      cloudAuthorized?: boolean;
    }) => {
      const session = db.getResearchSession(String(input.sessionId));
      if (!session) return null;

      const settings = db.getSettings();
      const decryptFn = safeStorage.isEncryptionAvailable()
        ? (buf: Buffer) => safeStorage.decryptString(buf)
        : null;
      const cloudApiKey = input?.cloudAuthorized ? db.getCloudApiKey(decryptFn) : null;

      const run = await aiCore.runResearchAnalysis({
        sessionTitle: session.title,
        action: input.action ?? 'summarize',
        prompt: String(input.prompt ?? '').trim() || 'Summarize the active research sources.',
        providerPreference: input.providerPreference ?? 'auto',
        sources: session.sources,
        cloudAuthorized: Boolean(input.cloudAuthorized),
        cloudApiKey,
        settings
      });

      if (run.sourcesProcessed.length > 0 && run.inferenceLocation !== 'none') {
        privacyGuard.recordAISharedPages(run.sourcesProcessed);
      }

      return db.recordResearchRun(session.id, run);
    }
  );
  handle(IPC_CHANNELS.RESEARCH_EXPORT, (sessionId: string) =>
    db.exportResearchSession(String(sessionId))
  );
  handle(
    IPC_CHANNELS.RESEARCH_SAVE_EXPORT_FILE,
    async (sessionId: string, format: 'markdown' | 'json') => {
      const exported = db.exportResearchSession(String(sessionId));
      if (!exported) return { saved: false, filePath: null };

      const ext = format === 'json' ? 'json' : 'md';
      const content = format === 'json' ? exported.json : exported.markdown;
      const result = await dialog.showSaveDialog(mainWindow, {
        title: `Export Research Session (${ext.toUpperCase()})`,
        defaultPath: `${exported.suggestedFilename}.${ext}`,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
      });

      if (result.canceled || !result.filePath) {
        return { saved: false, filePath: null };
      }

      fs.writeFileSync(result.filePath, content, 'utf8');
      return { saved: true, filePath: result.filePath };
    }
  );

  handle(IPC_CHANNELS.SEARCH_HISTORY_LIST, (limit?: number) =>
    db.listSearchHistory(typeof limit === 'number' ? limit : 30)
  );
  handle(IPC_CHANNELS.SEARCH_HISTORY_CLEAR, () => {
    db.clearSearchHistory();
    return [];
  });

  handle(IPC_CHANNELS.SYSTEM_VERSIONS, () => ({
    octa: OCTA_VERSION,
    electron: process.versions.electron ?? 'unknown',
    chromium: process.versions.chrome ?? 'unknown',
    node: process.versions.node ?? 'unknown',
    v8: process.versions.v8 ?? 'unknown',
    platform: process.platform,
    arch: process.arch
  }));

  handle(IPC_CHANNELS.SYSTEM_METRICS, () => {
    const metrics = app.getAppMetrics();
    const totalWorkingSetKb = metrics.reduce(
      (sum, item) => sum + (item.memory?.workingSetSize ?? 0),
      0
    );
    const mainRssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
    const counts = tabManager.getTabCounts();
    return {
      processCount: metrics.length,
      totalWorkingSetMb: Math.round(totalWorkingSetKb / 1024),
      mainRssMb,
      activeTabsCount: counts.activeTabsCount,
      hibernatedTabsCount: counts.hibernatedTabsCount
    };
  });
}
