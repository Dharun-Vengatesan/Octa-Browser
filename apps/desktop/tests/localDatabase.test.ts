import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalDatabase } from '../electron/storage/LocalDatabase';

const tempDirs: string[] = [];

function createTempDb(): LocalDatabase {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-db-test-'));
  tempDirs.push(dir);
  return new LocalDatabase(dir);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('LocalDatabase', () => {
  it('persists and merges settings updates', () => {
    const db = createTempDb();
    const initial = db.getSettings();
    expect(initial.searchProvider).toBe('duckduckgo');
    expect(initial.saveBrowsingHistory).toBe(true);

    const updated = db.saveSettings({ searchProvider: 'brave', theme: 'daylight' });
    expect(updated.searchProvider).toBe('brave');
    expect(updated.theme).toBe('daylight');
    expect(db.getSettings().searchProvider).toBe('brave');
    db.close();
  });

  it('prevents new history entries when saveBrowsingHistory is disabled', () => {
    const db = createTempDb();
    db.recordHistory('https://example.com', 'Example');
    expect(db.listHistory()).toHaveLength(1);

    db.saveSettings({ saveBrowsingHistory: false });
    db.recordHistory('https://example.org', 'Example Org');
    expect(db.listHistory()).toHaveLength(1);

    db.clearHistory();
    expect(db.listHistory()).toHaveLength(0);
    db.close();
  });

  it('toggles bookmarks cleanly', () => {
    const db = createTempDb();
    const added = db.toggleBookmark('https://developer.mozilla.org', 'MDN');
    expect(added.bookmarked).toBe(true);
    expect(added.bookmarks).toHaveLength(1);

    const removed = db.toggleBookmark('https://developer.mozilla.org', 'MDN');
    expect(removed.bookmarked).toBe(false);
    expect(removed.bookmarks).toHaveLength(0);
    db.close();
  });

  it('stores, overrides, removes, and clears per-site permissions', () => {
    const db = createTempDb();
    expect(db.getSitePermission('https://example.com', 'notifications')).toBeNull();

    db.setSitePermission('https://example.com', 'notifications', 'allow');
    expect(db.getSitePermission('https://example.com', 'notifications')).toBe('allow');
    expect(db.listSitePermissions()).toHaveLength(1);

    db.setSitePermission('https://example.com', 'notifications', 'deny');
    expect(db.getSitePermission('https://example.com', 'notifications')).toBe('deny');

    db.removeSitePermission('https://example.com', 'notifications');
    expect(db.getSitePermission('https://example.com', 'notifications')).toBeNull();

    db.setSitePermission('https://a.example', 'geolocation', 'allow');
    db.clearSitePermissions();
    expect(db.listSitePermissions()).toHaveLength(0);
    db.close();
  });

  it('records and clears search history while respecting saveSearchHistory opt-out', () => {
    const db = createTempDb();
    db.recordSearchHistory('electron security', 'duckduckgo', 'local');
    expect(db.listSearchHistory()).toHaveLength(1);

    db.saveSettings({ saveSearchHistory: false });
    db.recordSearchHistory('secret query', 'duckduckgo', 'local');
    expect(db.listSearchHistory()).toHaveLength(1);

    db.clearSearchHistory();
    expect(db.listSearchHistory()).toHaveLength(0);
    db.close();
  });

  it('stores optional cloud API key separately from getSettings()', () => {
    const db = createTempDb();
    const updated = db.setCloudApiKey('sk-secret-value', (s) => Buffer.from(`enc:${s}`));
    expect(updated.hasCloudApiKey).toBe(true);
    expect(JSON.stringify(db.getSettings())).not.toContain('sk-secret-value');
    expect(
      db.getCloudApiKey((buf) => buf.toString('utf8').replace(/^enc:/, ''))
    ).toBe('sk-secret-value');

    const cleared = db.setCloudApiKey(null);
    expect(cleared.hasCloudApiKey).toBe(false);
    expect(db.getCloudApiKey()).toBeNull();
    db.close();
  });

  it('creates, updates, exports, and cascade-deletes research sessions', () => {
    const db = createTempDb();
    const created = db.createResearchSession('Browser Isolation');
    expect(db.listResearchSessions()).toHaveLength(1);

    db.addResearchSource(created.id, {
      tabId: 't1',
      title: 'WebContentsView Guide',
      url: 'https://example.org/wcv',
      text: 'WebContentsView isolates remote origins.'
    });
    const withSource = db.addResearchSource(created.id, {
      tabId: 't2',
      title: 'Sensitive Notes',
      url: 'https://example.org/secret',
      text: 'Private notes.'
    });
    expect(withSource?.sources).toHaveLength(2);

    const secretSourceId = withSource!.sources[1].id;
    const toggled = db.toggleResearchSourceExcluded(created.id, secretSourceId);
    expect(toggled?.sources[1].excluded).toBe(true);

    const exported = db.exportResearchSession(created.id);
    expect(exported?.markdown).toContain('# Browser Isolation');
    expect(exported?.markdown).toContain('*(Excluded from AI)*');
    expect(JSON.parse(exported!.json).id).toBe(created.id);

    db.deleteResearchSession(created.id);
    expect(db.listResearchSessions()).toHaveLength(0);
    db.close();
  });
});
