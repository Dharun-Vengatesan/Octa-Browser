import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AIMode,
  AppSettings,
  AutomationHistoryEntry,
  BookmarkItem,
  BrowserActionRecord,
  BrowserActionType,
  DownloadEntry,
  HistoryEntry,
  LiveConversation,
  LiveMessage,
  PermissionKey,
  ResearchExportPayload,
  ResearchRunRecord,
  ResearchSession,
  ResearchSourceRecord,
  ScheduledResearchTask,
  ScheduledTaskType,
  SearchHistoryEntry,
  SearchProviderId,
  SitePermissionOverride,
  VoiceConfiguration
} from '@octa/shared-types';
import { DEFAULT_SETTINGS } from '@octa/shared-config';

export class LocalDatabase {
  private readonly db: DatabaseSync;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    const dbPath = path.join(userDataDir, 'octa.sqlite');
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bookmarks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        url TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS history (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        visited_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS site_permissions (
        origin TEXT NOT NULL,
        permission TEXT NOT NULL,
        decision TEXT NOT NULL CHECK(decision IN ('allow', 'deny')),
        updated_at TEXT NOT NULL,
        PRIMARY KEY (origin, permission)
      );

      CREATE TABLE IF NOT EXISTS search_history (
        id TEXT PRIMARY KEY,
        query TEXT NOT NULL,
        search_provider TEXT NOT NULL,
        ai_mode TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS secrets (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        encrypted INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS research_sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS research_sources (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        tab_id TEXT,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        excerpt TEXT NOT NULL,
        text TEXT NOT NULL,
        excluded INTEGER NOT NULL DEFAULT 0,
        added_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES research_sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS research_runs (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        action TEXT NOT NULL,
        prompt TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES research_sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
        content TEXT NOT NULL,
        model_used TEXT,
        inference_location TEXT,
        pages_processed_json TEXT NOT NULL DEFAULT '[]',
        error_status TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS model_configuration (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        model_name TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        max_context_chars INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS voice_configuration (
        id TEXT PRIMARY KEY,
        mic_enabled INTEGER NOT NULL DEFAULT 0,
        tts_enabled INTEGER NOT NULL DEFAULT 0,
        tts_voice TEXT NOT NULL,
        silence_ms INTEGER NOT NULL DEFAULT 1200,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS browser_actions (
        id TEXT PRIMARY KEY,
        tab_id TEXT NOT NULL,
        action_type TEXT NOT NULL,
        target TEXT NOT NULL,
        status TEXT NOT NULL,
        detail TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS downloads (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        url TEXT NOT NULL,
        save_path TEXT NOT NULL,
        total_bytes INTEGER NOT NULL DEFAULT 0,
        received_bytes INTEGER NOT NULL DEFAULT 0,
        state TEXT NOT NULL,
        started_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS automation_tasks (
        id TEXT PRIMARY KEY,
        instruction TEXT NOT NULL,
        status TEXT NOT NULL,
        planner_used TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        error_status TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS automation_history (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        step_index INTEGER NOT NULL,
        tool TEXT NOT NULL,
        detail TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES automation_tasks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS scheduled_tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        task_type TEXT NOT NULL,
        target TEXT NOT NULL,
        interval_minutes INTEGER NOT NULL DEFAULT 60,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_run_at TEXT,
        next_run_at TEXT NOT NULL,
        last_status TEXT NOT NULL DEFAULT 'pending',
        last_summary TEXT,
        created_at TEXT NOT NULL
      );
    `);

    const downloadCols = this.db.prepare('PRAGMA table_info(downloads)').all() as Array<{
      name: string;
    }>;
    const colNames = new Set(downloadCols.map((c) => c.name));
    if (!colNames.has('risk_level')) {
      this.db.exec("ALTER TABLE downloads ADD COLUMN risk_level TEXT DEFAULT 'safe';");
    }
    if (!colNames.has('risk_reason')) {
      this.db.exec('ALTER TABLE downloads ADD COLUMN risk_reason TEXT;');
    }
    if (!colNames.has('sha256')) {
      this.db.exec('ALTER TABLE downloads ADD COLUMN sha256 TEXT;');
    }
  }

  getSettings(): AppSettings {
    const stmt = this.db.prepare('SELECT value FROM settings WHERE key = ?');
    const row = stmt.get('app_settings') as { value: string } | undefined;
    if (!row) {
      return structuredClone(DEFAULT_SETTINGS);
    }

    try {
      const parsed = JSON.parse(row.value) as Partial<AppSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        permissions: {
          ...DEFAULT_SETTINGS.permissions,
          ...(parsed.permissions ?? {})
        }
      };
    } catch {
      return structuredClone(DEFAULT_SETTINGS);
    }
  }

  saveSettings(patch: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const merged: AppSettings = {
      ...current,
      ...patch,
      permissions: {
        ...current.permissions,
        ...(patch.permissions ?? {})
      }
    };

    const stmt = this.db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `);
    const now = new Date().toISOString();
    stmt.run('app_settings', JSON.stringify(merged), now);

    this.db
      .prepare(
        `
        INSERT INTO model_configuration (id, provider, model_name, endpoint, max_context_chars, updated_at)
        VALUES ('default', ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          provider = excluded.provider,
          model_name = excluded.model_name,
          endpoint = excluded.endpoint,
          max_context_chars = excluded.max_context_chars,
          updated_at = excluded.updated_at
      `
      )
      .run(
        merged.aiMode,
        merged.preferredLocalModel,
        merged.ollamaEndpoint,
        merged.maxContextChars,
        now
      );

    return merged;
  }

  listSitePermissions(): SitePermissionOverride[] {
    const stmt = this.db.prepare(
      'SELECT origin, permission, decision, updated_at as updatedAt FROM site_permissions ORDER BY updated_at DESC'
    );
    return stmt.all() as unknown as SitePermissionOverride[];
  }

  getSitePermission(origin: string, permission: PermissionKey): 'allow' | 'deny' | null {
    const stmt = this.db.prepare(
      'SELECT decision FROM site_permissions WHERE origin = ? AND permission = ?'
    );
    const row = stmt.get(origin, permission) as { decision: 'allow' | 'deny' } | undefined;
    return row ? row.decision : null;
  }

  setSitePermission(
    origin: string,
    permission: PermissionKey,
    decision: 'allow' | 'deny'
  ): SitePermissionOverride[] {
    this.db
      .prepare(
        `
        INSERT INTO site_permissions (origin, permission, decision, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(origin, permission) DO UPDATE SET
          decision = excluded.decision,
          updated_at = excluded.updated_at
      `
      )
      .run(origin, permission, decision, new Date().toISOString());
    return this.listSitePermissions();
  }

  removeSitePermission(origin: string, permission: PermissionKey): SitePermissionOverride[] {
    this.db
      .prepare('DELETE FROM site_permissions WHERE origin = ? AND permission = ?')
      .run(origin, permission);
    return this.listSitePermissions();
  }

  clearSitePermissions(): void {
    this.db.exec('DELETE FROM site_permissions;');
  }

  listBookmarks(): BookmarkItem[] {
    const stmt = this.db.prepare(
      'SELECT id, title, url, created_at as createdAt FROM bookmarks ORDER BY created_at DESC'
    );
    return stmt.all() as unknown as BookmarkItem[];
  }

  toggleBookmark(url: string, title: string): { bookmarked: boolean; bookmarks: BookmarkItem[] } {
    const existing = this.db.prepare('SELECT id FROM bookmarks WHERE url = ?').get(url) as
      | { id: string }
      | undefined;

    if (existing) {
      this.db.prepare('DELETE FROM bookmarks WHERE id = ?').run(existing.id);
      return { bookmarked: false, bookmarks: this.listBookmarks() };
    }

    const id = crypto.randomUUID();
    this.db
      .prepare('INSERT INTO bookmarks (id, title, url, created_at) VALUES (?, ?, ?, ?)')
      .run(id, title || url, url, new Date().toISOString());
    return { bookmarked: true, bookmarks: this.listBookmarks() };
  }

  recordHistory(url: string, title: string): void {
    const settings = this.getSettings();
    if (!settings.saveBrowsingHistory) {
      return;
    }
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      return;
    }

    const id = crypto.randomUUID();
    this.db
      .prepare('INSERT INTO history (id, title, url, visited_at) VALUES (?, ?, ?, ?)')
      .run(id, title || url, url, new Date().toISOString());
  }

  listHistory(limit = 100): HistoryEntry[] {
    const safeLimit = Math.max(1, Math.min(limit, 500));
    const stmt = this.db.prepare(
      'SELECT id, title, url, visited_at as visitedAt FROM history ORDER BY visited_at DESC LIMIT ?'
    );
    return stmt.all(safeLimit) as unknown as HistoryEntry[];
  }

  clearHistory(): void {
    this.db.exec('DELETE FROM history;');
  }

  recordSearchHistory(query: string, searchProvider: SearchProviderId, aiMode: AIMode): void {
    const settings = this.getSettings();
    if (!settings.saveSearchHistory) {
      return;
    }
    const cleaned = query.trim();
    if (!cleaned) return;

    this.db
      .prepare(
        'INSERT INTO search_history (id, query, search_provider, ai_mode, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(crypto.randomUUID(), cleaned, searchProvider, aiMode, new Date().toISOString());
  }

  listSearchHistory(limit = 30): SearchHistoryEntry[] {
    const safeLimit = Math.max(1, Math.min(limit, 100));
    const stmt = this.db.prepare(
      'SELECT id, query, search_provider as searchProvider, ai_mode as aiMode, created_at as createdAt FROM search_history ORDER BY created_at DESC LIMIT ?'
    );
    return stmt.all(safeLimit) as unknown as SearchHistoryEntry[];
  }

  clearSearchHistory(): void {
    this.db.exec('DELETE FROM search_history;');
  }

  setCloudApiKey(
    rawKey: string | null,
    encryptString?: ((plain: string) => Buffer) | null
  ): AppSettings {
    const cleaned = (rawKey ?? '').trim();
    if (!cleaned) {
      this.db.prepare('DELETE FROM secrets WHERE key = ?').run('cloud_api_key');
      return this.saveSettings({ hasCloudApiKey: false });
    }

    let storedValue = cleaned;
    let encrypted = 0;
    if (encryptString) {
      try {
        storedValue = encryptString(cleaned).toString('base64');
        encrypted = 1;
      } catch {
        storedValue = cleaned;
        encrypted = 0;
      }
    }

    this.db
      .prepare(
        `
        INSERT INTO secrets (key, value, encrypted, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value = excluded.value,
          encrypted = excluded.encrypted,
          updated_at = excluded.updated_at
      `
      )
      .run('cloud_api_key', storedValue, encrypted, new Date().toISOString());

    return this.saveSettings({ hasCloudApiKey: true });
  }

  getCloudApiKey(decryptString?: ((buf: Buffer) => string) | null): string | null {
    const row = this.db
      .prepare('SELECT value, encrypted FROM secrets WHERE key = ?')
      .get('cloud_api_key') as { value: string; encrypted: number } | undefined;
    if (!row) return null;

    if (row.encrypted === 1) {
      if (!decryptString) return null;
      try {
        return decryptString(Buffer.from(row.value, 'base64'));
      } catch {
        return null;
      }
    }
    return row.value;
  }

  listResearchSessions(): ResearchSession[] {
    const sessions = this.db
      .prepare(
        'SELECT id, title, created_at as createdAt, updated_at as updatedAt FROM research_sessions ORDER BY updated_at DESC'
      )
      .all() as unknown as Array<{
      id: string;
      title: string;
      createdAt: string;
      updatedAt: string;
    }>;

    return sessions.map((s) => this.hydrateResearchSession(s));
  }

  getResearchSession(sessionId: string): ResearchSession | null {
    const row = this.db
      .prepare(
        'SELECT id, title, created_at as createdAt, updated_at as updatedAt FROM research_sessions WHERE id = ?'
      )
      .get(sessionId) as
      | { id: string; title: string; createdAt: string; updatedAt: string }
      | undefined;
    if (!row) return null;
    return this.hydrateResearchSession(row);
  }

  createResearchSession(title: string): ResearchSession {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const cleanedTitle = title.trim() || 'Untitled Research Session';
    this.db
      .prepare('INSERT INTO research_sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(id, cleanedTitle, now, now);
    return {
      id,
      title: cleanedTitle,
      createdAt: now,
      updatedAt: now,
      sources: [],
      runs: []
    };
  }

  deleteResearchSession(sessionId: string): void {
    this.db.prepare('DELETE FROM research_sessions WHERE id = ?').run(sessionId);
  }

  addResearchSource(
    sessionId: string,
    input: { tabId?: string | null; title: string; url: string; text: string }
  ): ResearchSession | null {
    const session = this.getResearchSession(sessionId);
    if (!session) return null;

    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT id FROM research_sources WHERE session_id = ? AND url = ?')
      .get(sessionId, input.url) as { id: string } | undefined;

    const excerpt = input.text.slice(0, 260);
    if (existing) {
      this.db
        .prepare(
          'UPDATE research_sources SET title = ?, excerpt = ?, text = ?, added_at = ? WHERE id = ?'
        )
        .run(input.title || input.url, excerpt, input.text, now, existing.id);
    } else {
      this.db
        .prepare(
          'INSERT INTO research_sources (id, session_id, tab_id, title, url, excerpt, text, excluded, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
        )
        .run(
          crypto.randomUUID(),
          sessionId,
          input.tabId ?? null,
          input.title || input.url,
          input.url,
          excerpt,
          input.text,
          now
        );
    }

    this.db.prepare('UPDATE research_sessions SET updated_at = ? WHERE id = ?').run(now, sessionId);
    return this.getResearchSession(sessionId);
  }

  toggleResearchSourceExcluded(sessionId: string, sourceId: string): ResearchSession | null {
    const row = this.db
      .prepare('SELECT excluded FROM research_sources WHERE id = ? AND session_id = ?')
      .get(sourceId, sessionId) as { excluded: number } | undefined;
    if (!row) return this.getResearchSession(sessionId);

    const nextExcluded = row.excluded === 1 ? 0 : 1;
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE research_sources SET excluded = ? WHERE id = ? AND session_id = ?')
      .run(nextExcluded, sourceId, sessionId);
    this.db.prepare('UPDATE research_sessions SET updated_at = ? WHERE id = ?').run(now, sessionId);
    return this.getResearchSession(sessionId);
  }

  removeResearchSource(sessionId: string, sourceId: string): ResearchSession | null {
    const now = new Date().toISOString();
    this.db
      .prepare('DELETE FROM research_sources WHERE id = ? AND session_id = ?')
      .run(sourceId, sessionId);
    this.db.prepare('UPDATE research_sessions SET updated_at = ? WHERE id = ?').run(now, sessionId);
    return this.getResearchSession(sessionId);
  }

  recordResearchRun(sessionId: string, run: Omit<ResearchRunRecord, 'id' | 'createdAt'>): ResearchSession | null {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const fullRun: ResearchRunRecord = {
      ...run,
      id,
      createdAt: now
    };
    this.db
      .prepare(
        'INSERT INTO research_runs (id, session_id, action, prompt, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, sessionId, run.action, run.prompt, JSON.stringify(fullRun), now);
    this.db.prepare('UPDATE research_sessions SET updated_at = ? WHERE id = ?').run(now, sessionId);
    return this.getResearchSession(sessionId);
  }

  exportResearchSession(sessionId: string): ResearchExportPayload | null {
    const session = this.getResearchSession(sessionId);
    if (!session) return null;

    const lines: string[] = [
      `# ${session.title}`,
      ``,
      `- **Session ID:** \`${session.id}\``,
      `- **Updated:** ${session.updatedAt}`,
      `- **Included Sources:** ${session.sources.filter((s) => !s.excluded).length} / ${session.sources.length}`,
      ``,
      `## Sources`
    ];

    for (const src of session.sources) {
      lines.push(
        `- [${src.title}](${src.url})${src.excluded ? ' *(Excluded from AI)*' : ''}`
      );
    }

    lines.push('', '## Research Runs');
    for (const run of session.runs) {
      lines.push(`### ${run.action.toUpperCase()}: ${run.prompt}`);
      lines.push(`*Provider:* ${run.providerUsed} (${run.inferenceLocation})`);
      lines.push('', run.answer, '');

      if (run.citations.length > 0) {
        lines.push('**Citations:**');
        for (const cit of run.citations) {
          lines.push(`- [${cit.index}] [${cit.title}](${cit.url}) (${cit.supportingClaimsCount} verified claim(s))`);
        }
        lines.push('');
      }
    }

    const safeSlug =
      session.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'octa-research';

    return {
      markdown: lines.join('\n'),
      json: JSON.stringify(session, null, 2),
      suggestedFilename: `${safeSlug}`
    };
  }

  private hydrateResearchSession(row: {
    id: string;
    title: string;
    createdAt: string;
    updatedAt: string;
  }): ResearchSession {
    const rawSources = this.db
      .prepare(
        'SELECT id, tab_id as tabId, title, url, excerpt, text, excluded, added_at as addedAt FROM research_sources WHERE session_id = ? ORDER BY added_at ASC'
      )
      .all(row.id) as unknown as Array<Omit<ResearchSourceRecord, 'excluded'> & { excluded: number }>;

    const sources: ResearchSourceRecord[] = rawSources.map((s) => ({
      ...s,
      excluded: s.excluded === 1
    }));

    const rawRuns = this.db
      .prepare(
        'SELECT payload_json as payloadJson FROM research_runs WHERE session_id = ? ORDER BY created_at DESC'
      )
      .all(row.id) as unknown as Array<{ payloadJson: string }>;

    const runs: ResearchRunRecord[] = [];
    for (const r of rawRuns) {
      try {
        runs.push(JSON.parse(r.payloadJson) as ResearchRunRecord);
      } catch {
        // Skip malformed historical run payload.
      }
    }

    return {
      ...row,
      sources,
      runs
    };
  }

  listConversations(): LiveConversation[] {
    const rows = this.db
      .prepare(
        'SELECT id, title, created_at as createdAt, updated_at as updatedAt FROM conversations ORDER BY updated_at DESC'
      )
      .all() as unknown as Array<{
      id: string;
      title: string;
      createdAt: string;
      updatedAt: string;
    }>;

    return rows.map((row) => this.hydrateConversation(row));
  }

  getConversation(conversationId: string): LiveConversation | null {
    const row = this.db
      .prepare(
        'SELECT id, title, created_at as createdAt, updated_at as updatedAt FROM conversations WHERE id = ?'
      )
      .get(conversationId) as
      | { id: string; title: string; createdAt: string; updatedAt: string }
      | undefined;
    if (!row) return null;
    return this.hydrateConversation(row);
  }

  createConversation(title = 'New Conversation'): LiveConversation {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const cleanedTitle = title.trim() || 'New Conversation';
    this.db
      .prepare('INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(id, cleanedTitle, now, now);
    return {
      id,
      title: cleanedTitle,
      createdAt: now,
      updatedAt: now,
      messages: []
    };
  }

  appendConversationMessage(input: {
    conversationId: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    modelUsed?: string | null;
    inferenceLocation?: 'local' | 'extractive-local' | 'none' | null;
    pagesProcessed?: string[];
    errorStatus?: string | null;
  }): LiveConversation | null {
    const conv = this.getConversation(input.conversationId);
    if (!conv) return null;

    const now = new Date().toISOString();
    this.db
      .prepare(
        `
        INSERT INTO messages (
          id, conversation_id, role, content, model_used, inference_location,
          pages_processed_json, error_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        crypto.randomUUID(),
        input.conversationId,
        input.role,
        input.content,
        input.modelUsed ?? null,
        input.inferenceLocation ?? null,
        JSON.stringify(input.pagesProcessed ?? []),
        input.errorStatus ?? null,
        now
      );

    // Auto-title conversation from the first user prompt if still generic.
    const nextTitle =
      conv.messages.length === 0 && input.role === 'user' && conv.title === 'New Conversation'
        ? input.content.trim().slice(0, 48)
        : conv.title;

    this.db
      .prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?')
      .run(nextTitle, now, input.conversationId);

    return this.getConversation(input.conversationId);
  }

  clearConversation(conversationId: string): LiveConversation | null {
    this.db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(conversationId);
    this.db
      .prepare('UPDATE conversations SET updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), conversationId);
    return this.getConversation(conversationId);
  }

  deleteConversation(conversationId: string): void {
    this.db.prepare('DELETE FROM conversations WHERE id = ?').run(conversationId);
  }

  getVoiceConfiguration(): VoiceConfiguration {
    const row = this.db
      .prepare(
        'SELECT mic_enabled as micEnabled, tts_enabled as ttsEnabled, tts_voice as ttsVoice, silence_ms as silenceMs, updated_at as updatedAt FROM voice_configuration WHERE id = ?'
      )
      .get('default') as
      | {
          micEnabled: number;
          ttsEnabled: number;
          ttsVoice: string;
          silenceMs: number;
          updatedAt: string;
        }
      | undefined;

    if (!row) {
      return {
        micEnabled: false,
        ttsEnabled: false,
        ttsVoice: 'en_US-lessac-medium',
        silenceMs: 1200,
        updatedAt: new Date().toISOString()
      };
    }

    return {
      micEnabled: row.micEnabled === 1,
      ttsEnabled: row.ttsEnabled === 1,
      ttsVoice: row.ttsVoice,
      silenceMs: row.silenceMs,
      updatedAt: row.updatedAt
    };
  }

  saveVoiceConfiguration(patch: Partial<VoiceConfiguration>): VoiceConfiguration {
    const current = this.getVoiceConfiguration();
    const merged: VoiceConfiguration = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString()
    };

    this.db
      .prepare(
        `
        INSERT INTO voice_configuration (id, mic_enabled, tts_enabled, tts_voice, silence_ms, updated_at)
        VALUES ('default', ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          mic_enabled = excluded.mic_enabled,
          tts_enabled = excluded.tts_enabled,
          tts_voice = excluded.tts_voice,
          silence_ms = excluded.silence_ms,
          updated_at = excluded.updated_at
      `
      )
      .run(
        merged.micEnabled ? 1 : 0,
        merged.ttsEnabled ? 1 : 0,
        merged.ttsVoice,
        merged.silenceMs,
        merged.updatedAt
      );

    return merged;
  }

  private hydrateConversation(row: {
    id: string;
    title: string;
    createdAt: string;
    updatedAt: string;
  }): LiveConversation {
    const rawMsgs = this.db
      .prepare(
        `SELECT id, conversation_id as conversationId, role, content,
                model_used as modelUsed, inference_location as inferenceLocation,
                pages_processed_json as pagesProcessedJson, error_status as errorStatus,
                created_at as createdAt
         FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC`
      )
      .all(row.id) as unknown as Array<
      Omit<LiveMessage, 'pagesProcessed'> & { pagesProcessedJson: string }
    >;

    const messages: LiveMessage[] = rawMsgs.map((m) => {
      let pagesProcessed: string[] = [];
      try {
        pagesProcessed = JSON.parse(m.pagesProcessedJson) as string[];
      } catch {
        pagesProcessed = [];
      }
      return {
        id: m.id,
        conversationId: m.conversationId,
        role: m.role,
        content: m.content,
        modelUsed: m.modelUsed,
        inferenceLocation: m.inferenceLocation,
        pagesProcessed,
        errorStatus: m.errorStatus,
        createdAt: m.createdAt
      };
    });

    return {
      ...row,
      messages
    };
  }

  recordBrowserAction(input: {
    tabId: string;
    actionType: BrowserActionType;
    target: string;
    status: BrowserActionRecord['status'];
    detail: string;
  }): BrowserActionRecord {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        'INSERT INTO browser_actions (id, tab_id, action_type, target, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, input.tabId, input.actionType, input.target, input.status, input.detail, createdAt);
    return {
      id,
      tabId: input.tabId,
      actionType: input.actionType,
      target: input.target,
      status: input.status,
      detail: input.detail,
      createdAt
    };
  }

  listBrowserActions(limit = 60): BrowserActionRecord[] {
    const safeLimit = Math.max(1, Math.min(limit, 200));
    const stmt = this.db.prepare(
      'SELECT id, tab_id as tabId, action_type as actionType, target, status, detail, created_at as createdAt FROM browser_actions ORDER BY created_at DESC LIMIT ?'
    );
    return stmt.all(safeLimit) as unknown as BrowserActionRecord[];
  }

  clearBrowserActions(): void {
    this.db.exec('DELETE FROM browser_actions;');
  }

  upsertDownload(entry: DownloadEntry): void {
    this.db
      .prepare(
        `
        INSERT INTO downloads (id, filename, url, save_path, total_bytes, received_bytes, state, risk_level, risk_reason, sha256, started_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          save_path = excluded.save_path,
          total_bytes = excluded.total_bytes,
          received_bytes = excluded.received_bytes,
          state = excluded.state,
          risk_level = excluded.risk_level,
          risk_reason = excluded.risk_reason,
          sha256 = COALESCE(excluded.sha256, downloads.sha256)
      `
      )
      .run(
        entry.id,
        entry.filename,
        entry.url,
        entry.savePath,
        entry.totalBytes,
        entry.receivedBytes,
        entry.state,
        entry.riskLevel ?? 'safe',
        entry.riskReason ?? null,
        entry.sha256 ?? null,
        entry.startedAt
      );
  }

  listDownloads(limit = 50): DownloadEntry[] {
    const safeLimit = Math.max(1, Math.min(limit, 200));
    const stmt = this.db.prepare(
      'SELECT id, filename, url, save_path as savePath, total_bytes as totalBytes, received_bytes as receivedBytes, state, risk_level as riskLevel, risk_reason as riskReason, sha256, started_at as startedAt FROM downloads ORDER BY started_at DESC LIMIT ?'
    );
    return stmt.all(safeLimit) as unknown as DownloadEntry[];
  }

  getDownloadById(id: string): DownloadEntry | null {
    const row = this.db
      .prepare(
        'SELECT id, filename, url, save_path as savePath, total_bytes as totalBytes, received_bytes as receivedBytes, state, risk_level as riskLevel, risk_reason as riskReason, sha256, started_at as startedAt FROM downloads WHERE id = ?'
      )
      .get(id);
    return (row as unknown as DownloadEntry | undefined) ?? null;
  }

  deleteDownloadRecord(id: string): void {
    this.db.prepare('DELETE FROM downloads WHERE id = ?').run(id);
  }

  clearDownloads(): void {
    this.db.exec('DELETE FROM downloads;');
  }

  createAutomationTask(input: {
    id: string;
    instruction: string;
    status: string;
    plannerUsed: string;
    planJson: string;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO automation_tasks (id, instruction, status, planner_used, plan_json, error_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
      )
      .run(input.id, input.instruction, input.status, input.plannerUsed, input.planJson, now, now);
  }

  updateAutomationTaskStatus(taskId: string, status: string, errorStatus?: string | null): void {
    this.db
      .prepare('UPDATE automation_tasks SET status = ?, error_status = ?, updated_at = ? WHERE id = ?')
      .run(status, errorStatus ?? null, new Date().toISOString(), taskId);
  }

  recordAutomationHistory(input: {
    taskId: string;
    stepIndex: number;
    tool: string;
    detail: string;
    status: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO automation_history (id, task_id, step_index, tool, detail, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        input.taskId,
        input.stepIndex,
        input.tool,
        input.detail,
        input.status,
        new Date().toISOString()
      );
  }

  listAutomationHistory(limit = 60): AutomationHistoryEntry[] {
    const safeLimit = Math.max(1, Math.min(limit, 200));
    const stmt = this.db.prepare(
      `SELECT id, task_id as taskId, step_index as stepIndex, tool, detail, status, created_at as createdAt
       FROM automation_history ORDER BY created_at DESC, rowid DESC LIMIT ?`
    );
    return stmt.all(safeLimit) as unknown as AutomationHistoryEntry[];
  }

  clearAutomationRecords(): void {
    this.db.exec('DELETE FROM automation_tasks;');
    this.db.exec('DELETE FROM browser_actions;');
  }

  createScheduledTask(input: {
    title: string;
    taskType: ScheduledTaskType;
    target: string;
    intervalMinutes: number;
  }): ScheduledResearchTask {
    const id = crypto.randomUUID();
    const nowMs = Date.now();
    const createdAt = new Date(nowMs).toISOString();
    const clampedInterval = Math.max(5, Math.min(1440, Math.round(input.intervalMinutes || 60)));
    const nextRunAt = new Date(nowMs + clampedInterval * 60_000).toISOString();
    const cleanedTitle = input.title.trim() || 'Scheduled Research Task';

    this.db
      .prepare(
        `INSERT INTO scheduled_tasks (
          id, title, task_type, target, interval_minutes, enabled, last_run_at, next_run_at, last_status, last_summary, created_at
        ) VALUES (?, ?, ?, ?, ?, 1, NULL, ?, 'pending', NULL, ?)`
      )
      .run(id, cleanedTitle, input.taskType, input.target.trim(), clampedInterval, nextRunAt, createdAt);

    return {
      id,
      title: cleanedTitle,
      taskType: input.taskType,
      target: input.target.trim(),
      intervalMinutes: clampedInterval,
      enabled: true,
      lastRunAt: null,
      nextRunAt,
      lastStatus: 'pending',
      lastSummary: null,
      createdAt
    };
  }

  listScheduledTasks(): ScheduledResearchTask[] {
    const rows = this.db
      .prepare(
        `SELECT id, title, task_type as taskType, target, interval_minutes as intervalMinutes,
                enabled, last_run_at as lastRunAt, next_run_at as nextRunAt,
                last_status as lastStatus, last_summary as lastSummary, created_at as createdAt
         FROM scheduled_tasks ORDER BY created_at DESC`
      )
      .all() as unknown as Array<Omit<ScheduledResearchTask, 'enabled'> & { enabled: number }>;

    return rows.map((row) => ({
      ...row,
      enabled: Boolean(row.enabled)
    }));
  }

  toggleScheduledTask(taskId: string, enabled: boolean): ScheduledResearchTask[] {
    this.db
      .prepare('UPDATE scheduled_tasks SET enabled = ? WHERE id = ?')
      .run(enabled ? 1 : 0, taskId);
    return this.listScheduledTasks();
  }

  recordScheduledTaskRun(input: {
    taskId: string;
    status: 'succeeded' | 'failed';
    summary: string;
    intervalMinutes: number;
  }): ScheduledResearchTask[] {
    const nowMs = Date.now();
    const lastRunAt = new Date(nowMs).toISOString();
    const clampedInterval = Math.max(5, Math.min(1440, Math.round(input.intervalMinutes || 60)));
    const nextRunAt = new Date(nowMs + clampedInterval * 60_000).toISOString();
    this.db
      .prepare(
        `UPDATE scheduled_tasks
         SET last_run_at = ?, next_run_at = ?, last_status = ?, last_summary = ?
         WHERE id = ?`
      )
      .run(lastRunAt, nextRunAt, input.status, input.summary.slice(0, 1200), input.taskId);
    return this.listScheduledTasks();
  }

  deleteScheduledTask(taskId: string): ScheduledResearchTask[] {
    this.db.prepare('DELETE FROM scheduled_tasks WHERE id = ?').run(taskId);
    return this.listScheduledTasks();
  }

  close(): void {
    this.db.close();
  }
}
