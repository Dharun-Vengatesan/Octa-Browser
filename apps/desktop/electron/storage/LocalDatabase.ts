import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AIMode,
  AppSettings,
  BookmarkItem,
  HistoryEntry,
  PermissionKey,
  ResearchExportPayload,
  ResearchRunRecord,
  ResearchSession,
  ResearchSourceRecord,
  SearchHistoryEntry,
  SearchProviderId,
  SitePermissionOverride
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
    `);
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
    stmt.run('app_settings', JSON.stringify(merged), new Date().toISOString());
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

  close(): void {
    this.db.close();
  }
}
