import React, { useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Cpu,
  Globe,
  History,
  Info,
  Lock,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react';
import type {
  AICoreHealth,
  AppSettings,
  BookmarkItem,
  PrivacyRuntimeSnapshot,
  SearchHistoryEntry
} from '@octa/shared-types';
import {
  INTERNAL_URLS,
  OCTA_TAGLINE,
  OCTA_VERSION,
  QUICK_LINKS,
  SEARCH_PROVIDERS
} from '@octa/shared-config';
import { OctaLogo } from '../components/OctaLogo';

interface HomePageProps {
  settings: AppSettings;
  bookmarks: BookmarkItem[];
  searchHistory: SearchHistoryEntry[];
  privacy: PrivacyRuntimeSnapshot;
  aiCore: AICoreHealth;
  onNavigate: (input: string) => void;
  onNewTab: (url: string) => void;
  onClearSearchHistory: () => Promise<void>;
}

export const HomePage: React.FC<HomePageProps> = ({
  settings,
  bookmarks,
  searchHistory,
  privacy,
  aiCore,
  onNavigate,
  onNewTab,
  onClearSearchHistory
}) => {
  const [query, setQuery] = useState('');
  const [useAISearch, setUseAISearch] = useState(settings.preferAISearchFromHome);
  const provider = SEARCH_PROVIDERS[settings.searchProvider] ?? SEARCH_PROVIDERS.duckduckgo;

  const looksLikeUrl = (raw: string): boolean => {
    const t = raw.trim();
    return (
      t.startsWith('http://') ||
      t.startsWith('https://') ||
      t.startsWith('octa://') ||
      (!/\s/.test(t) && /\.[a-z]{2,}/i.test(t))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (useAISearch && !looksLikeUrl(trimmed)) {
      onNavigate(`${INTERNAL_URLS.SEARCH}?q=${encodeURIComponent(trimmed)}`);
      return;
    }
    onNavigate(trimmed);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-octa-bg px-6 py-8">
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-7">
        {/* Hero Header */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-octa-border bg-octa-surface shadow-sm">
            <OctaLogo size={34} />
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-octa-border bg-octa-surface px-3 py-1 text-[11px] font-medium text-octa-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-octa-teal" />
            <span>OCTA Browser · v{OCTA_VERSION} · AI Search & Privacy Foundation</span>
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-octa-text sm:text-4xl">
            Omni-Contextual Technology Assistant
          </h1>
          <p className="mt-2 text-sm text-octa-muted">{OCTA_TAGLINE}</p>
        </div>

        {/* Search / URL Command Input */}
        <form onSubmit={handleSubmit} className="mx-auto w-full max-w-2xl">
          <div className="mb-2 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setUseAISearch(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                useAISearch
                  ? 'bg-octa-accentSoft text-octa-accent border border-octa-accent/40'
                  : 'border border-octa-border bg-octa-surface text-octa-muted hover:text-octa-text'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Research Search</span>
            </button>
            <button
              type="button"
              onClick={() => setUseAISearch(false)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                !useAISearch
                  ? 'bg-octa-accentSoft text-octa-accent border border-octa-accent/40'
                  : 'border border-octa-border bg-octa-surface text-octa-muted hover:text-octa-text'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Direct Web Search</span>
            </button>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-octa-border bg-octa-surface px-4 py-3 shadow-sm transition-colors focus-within:border-octa-accent">
            {useAISearch ? (
              <Sparkles className="h-4 w-4 shrink-0 text-octa-accent" />
            ) : (
              <Search className="h-4 w-4 shrink-0 text-octa-accent" />
            )}
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                useAISearch
                  ? `Ask a research question (${provider.name} + citation validation) or enter URL...`
                  : `Search via ${provider.name} or enter a website URL...`
              }
              aria-label="Home search or URL"
              className="min-w-0 flex-1 bg-transparent text-sm text-octa-text placeholder:text-octa-muted focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-octa-accent px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90"
            >
              <span>{useAISearch ? 'Research' : 'Go'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-octa-muted">
            <span>
              {settings.aiMode === 'offline' ? (
                'Offline Mode: external search disabled.'
              ) : (
                <>
                  Search queries go to <strong className="text-octa-text">{provider.name}</strong>{' '}
                  only when submitted.
                </>
              )}
            </span>
            <span className="font-mono">
              AI Mode: {settings.aiMode.toUpperCase()} · Page Content Shared: No
            </span>
          </div>
        </form>

        {/* Recent Local Search History Chips */}
        {settings.saveSearchHistory && searchHistory.length > 0 && (
          <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] text-octa-muted">
              <History className="h-3 w-3" />
              <span>Recent searches:</span>
            </span>
            {searchHistory.slice(0, 4).map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() =>
                  onNavigate(`${INTERNAL_URLS.SEARCH}?q=${encodeURIComponent(entry.query)}`)
                }
                className="rounded-full border border-octa-border bg-octa-surface px-2.5 py-0.5 text-[11px] text-octa-text hover:border-octa-accent"
              >
                {entry.query}
              </button>
            ))}
            <button
              type="button"
              aria-label="Clear search history"
              onClick={() => void onClearSearchHistory()}
              className="inline-flex items-center gap-1 text-[11px] text-octa-muted hover:text-octa-danger"
            >
              <X className="h-3 w-3" />
              <span>Clear</span>
            </button>
          </div>
        )}

        {/* Live Runtime Posture Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate(INTERNAL_URLS.PRIVACY)}
            className="flex flex-col items-start rounded-xl border border-octa-border bg-octa-surface p-4 text-left transition-colors hover:border-octa-teal/60"
          >
            <div className="flex w-full items-center justify-between">
              <span className="text-xs font-medium text-octa-muted">Privacy Guard</span>
              <ShieldCheck className="h-4 w-4 text-octa-teal" />
            </div>
            <div className="mt-2 text-base font-semibold text-octa-text">
              {privacy.trackerGuardEnabled ? 'Active' : 'Disabled'}
            </div>
            <p className="mt-1 text-xs text-octa-muted">
              {privacy.blockedRequestsCount} blocked · {privacy.cookiesStrippedCount} cookies stripped
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate(INTERNAL_URLS.SEARCH)}
            className="flex flex-col items-start rounded-xl border border-octa-border bg-octa-surface p-4 text-left transition-colors hover:border-octa-accent/60"
          >
            <div className="flex w-full items-center justify-between">
              <span className="text-xs font-medium text-octa-muted">AI Search Core</span>
              <Cpu
                className={`h-4 w-4 ${aiCore.reachable ? 'text-octa-accent' : 'text-octa-warning'}`}
              />
            </div>
            <div className="mt-2 text-base font-semibold text-octa-text">
              {aiCore.reachable ? 'Connected (127.0.0.1)' : 'Standby / Offline'}
            </div>
            <p className="mt-1 text-xs text-octa-muted">
              {aiCore.reachable
                ? `Evidence-grounded search ready on port ${aiCore.port}.`
                : 'Browser remains fully usable without local AI running.'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate(INTERNAL_URLS.ABOUT)}
            className="flex flex-col items-start rounded-xl border border-octa-border bg-octa-surface p-4 text-left transition-colors hover:border-octa-accent/60"
          >
            <div className="flex w-full items-center justify-between">
              <span className="text-xs font-medium text-octa-muted">Web Session Isolation</span>
              <Lock className="h-4 w-4 text-octa-accent" />
            </div>
            <div className="mt-2 font-mono text-sm font-semibold text-octa-text">
              {privacy.sessionPartition}
            </div>
            <p className="mt-1 text-xs text-octa-muted">
              Sandboxed Chromium WebContentsView isolated from app shell.
            </p>
          </button>
        </div>

        {/* Quick Links & Bookmarks */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                Quick Launch
              </h2>
              <Globe className="h-3.5 w-3.5 text-octa-muted" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {QUICK_LINKS.map((link) => (
                <button
                  key={link.url}
                  type="button"
                  onClick={() => onNavigate(link.url)}
                  className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-left text-xs transition-colors hover:border-octa-accent/60 hover:text-octa-accent"
                >
                  <span className="truncate font-medium text-octa-text">{link.title}</span>
                  <span className="ml-2 shrink-0 text-[10px] text-octa-muted">{link.category}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-octa-border bg-octa-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                Saved Bookmarks
              </h2>
              <button
                type="button"
                onClick={() => onNavigate(INTERNAL_URLS.BOOKMARKS)}
                className="inline-flex items-center gap-1 text-[11px] text-octa-accent hover:underline"
              >
                <Bookmark className="h-3 w-3" />
                <span>Manage</span>
              </button>
            </div>

            {bookmarks.length === 0 ? (
              <div className="flex h-28 flex-col items-center justify-center rounded-lg border border-dashed border-octa-border text-center text-xs text-octa-muted">
                <p>No saved bookmarks yet.</p>
                <p className="mt-1 text-[11px]">Click the star icon in the address bar on any page.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {bookmarks.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNewTab(item.url)}
                    className="flex items-center justify-between rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-left text-xs hover:border-octa-accent/60"
                  >
                    <span className="truncate font-medium text-octa-text">{item.title}</span>
                    <span className="ml-3 max-w-[140px] truncate font-mono text-[10px] text-octa-muted">
                      {item.url}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer links */}
        <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-octa-muted">
          <button
            type="button"
            onClick={() => onNavigate(INTERNAL_URLS.SEARCH)}
            className="inline-flex items-center gap-1.5 hover:text-octa-text"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Search</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(INTERNAL_URLS.SETTINGS)}
            className="inline-flex items-center gap-1.5 hover:text-octa-text"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(INTERNAL_URLS.PRIVACY)}
            className="inline-flex items-center gap-1.5 hover:text-octa-text"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Privacy Inspector</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(INTERNAL_URLS.ABOUT)}
            className="inline-flex items-center gap-1.5 hover:text-octa-text"
          >
            <Info className="h-3.5 w-3.5" />
            <span>About OCTA</span>
          </button>
        </div>
      </div>
    </div>
  );
};
