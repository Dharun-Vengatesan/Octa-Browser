import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Bot,
  Cpu,
  Download,
  Home,
  Lock,
  RotateCw,
  Settings,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  Star,
  X
} from 'lucide-react';
import type { AICoreHealth, PrivacyRuntimeSnapshot, TabInfo } from '@octa/shared-types';
import { INTERNAL_URLS, SEARCH_PROVIDERS } from '@octa/shared-config';

interface AddressBarProps {
  activeTab: TabInfo;
  isBookmarked: boolean;
  sidebarOpen: boolean;
  privacy: PrivacyRuntimeSnapshot;
  aiCore: AICoreHealth;
  onNavigate: (input: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReloadOrStop: () => void;
  onToggleBookmark: () => void;
  onToggleSidebar: () => void;
}

export const AddressBar: React.FC<AddressBarProps> = ({
  activeTab,
  isBookmarked,
  sidebarOpen,
  privacy,
  aiCore,
  onNavigate,
  onBack,
  onForward,
  onReloadOrStop,
  onToggleBookmark,
  onToggleSidebar
}) => {
  const [draft, setDraft] = useState(activeTab.url);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(activeTab.url);
  }, [activeTab.id, activeTab.url]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate(draft);
    inputRef.current?.blur();
  };

  const searchName = SEARCH_PROVIDERS[privacy.searchProvider]?.name ?? 'Search';

  return (
    <div className="flex h-11 w-full items-center gap-2 border-b border-octa-border bg-octa-surface px-3">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          aria-label="Back"
          disabled={!activeTab.canGoBack}
          onClick={onBack}
          className="flex h-8 w-8 items-center justify-center rounded-md text-octa-muted transition-colors hover:bg-octa-elevated hover:text-octa-text disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Forward"
          disabled={!activeTab.canGoForward}
          onClick={onForward}
          className="flex h-8 w-8 items-center justify-center rounded-md text-octa-muted transition-colors hover:bg-octa-elevated hover:text-octa-text disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <ArrowRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={activeTab.isLoading ? 'Stop loading' : 'Reload'}
          onClick={onReloadOrStop}
          className="flex h-8 w-8 items-center justify-center rounded-md text-octa-muted transition-colors hover:bg-octa-elevated hover:text-octa-text"
        >
          {activeTab.isLoading ? <X className="h-4 w-4" /> : <RotateCw className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          aria-label="Home"
          title="OCTA Home"
          onClick={() => onNavigate(INTERNAL_URLS.HOME)}
          className="flex h-8 w-8 items-center justify-center rounded-md text-octa-muted transition-colors hover:bg-octa-elevated hover:text-octa-text"
        >
          <Home className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex min-w-0 flex-1 items-center">
        <div className="flex h-8 w-full items-center gap-2 rounded-lg border border-octa-border bg-octa-bg px-3 focus-within:border-octa-accent">
          {activeTab.isInternal ? (
            <span className="rounded bg-octa-accentSoft px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-octa-accent">
              OCTA
            </span>
          ) : activeTab.isSecure ? (
            <Lock className="h-3.5 w-3.5 shrink-0 text-octa-teal" aria-label="HTTPS Secure" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-octa-warning" aria-label="Unencrypted HTTP" />
          )}

          <input
            ref={inputRef}
            type="text"
            aria-label="Address or search bar"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            placeholder={`Enter URL or search with ${searchName} (Ctrl+L)`}
            className="min-w-0 flex-1 bg-transparent font-mono text-xs text-octa-text placeholder:font-sans placeholder:text-octa-muted focus:outline-none"
          />

          {!activeTab.isInternal &&
            (() => {
              try {
                const host = new URL(activeTab.url).hostname.toLowerCase();
                return host.split('.').some((label) => label.startsWith('xn--'));
              } catch {
                return false;
              }
            })() && (
              <span
                title="Internationalized Domain Name (Punycode) detected — verify domain spelling carefully"
                className="rounded bg-octa-warning/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-octa-warning"
              >
                IDN/Punycode
              </span>
            )}

          {!activeTab.isInternal && (
            <button
              type="button"
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
              title={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
              onClick={onToggleBookmark}
              className="text-octa-muted transition-colors hover:text-octa-accent"
            >
              <Star
                className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-octa-accent text-octa-accent' : ''}`}
              />
            </button>
          )}
        </div>
      </form>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleSidebar}
          title="Toggle AI Assistant Sidebar"
          aria-label="Toggle AI Assistant"
          aria-pressed={sidebarOpen}
          className={`flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs transition-colors ${
            sidebarOpen
              ? 'border-octa-accent bg-octa-accentSoft text-octa-accent'
              : 'border-octa-border bg-octa-bg text-octa-muted hover:border-octa-accent/60 hover:text-octa-text'
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
          <span className="hidden font-mono text-[11px] lg:inline">Assistant</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(INTERNAL_URLS.SEARCH)}
          title="Open OCTA AI Search"
          aria-label="AI Search"
          className="flex h-7 items-center gap-1.5 rounded-md border border-octa-border bg-octa-bg px-2 text-xs text-octa-muted transition-colors hover:border-octa-accent/60 hover:text-octa-text"
        >
          <Sparkles className="h-3.5 w-3.5 text-octa-accent" />
          <span className="hidden font-mono text-[11px] lg:inline">AI Search</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(INTERNAL_URLS.RESEARCH)}
          title="Open Private Research Workspace"
          aria-label="Research Workspace"
          className="flex h-7 items-center gap-1.5 rounded-md border border-octa-border bg-octa-bg px-2 text-xs text-octa-muted transition-colors hover:border-octa-teal/60 hover:text-octa-text"
        >
          <BookOpen className="h-3.5 w-3.5 text-octa-teal" />
          <span className="hidden font-mono text-[11px] xl:inline">Research</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(INTERNAL_URLS.PRIVACY)}
          title="Open Privacy Inspector"
          className="flex h-7 items-center gap-1.5 rounded-md border border-octa-border bg-octa-bg px-2 text-xs text-octa-muted transition-colors hover:border-octa-teal/60 hover:text-octa-text"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-octa-teal" />
          <span className="hidden font-mono text-[11px] sm:inline">
            {privacy.trackerGuardEnabled ? `${privacy.blockedRequestsCount} blocked` : 'Guard Off'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(INTERNAL_URLS.SETTINGS)}
          title={
            aiCore.reachable
              ? `AI Core online on 127.0.0.1:${aiCore.port} (${privacy.aiMode} mode)`
              : 'AI Core offline — browser remains fully operational'
          }
          className="flex h-7 items-center gap-1.5 rounded-md border border-octa-border bg-octa-bg px-2 text-xs text-octa-muted transition-colors hover:border-octa-accent/60 hover:text-octa-text"
        >
          <Cpu
            className={`h-3.5 w-3.5 ${aiCore.reachable ? 'text-octa-accent' : 'text-octa-warning'}`}
          />
          <span className="hidden font-mono text-[11px] md:inline">
            {aiCore.reachable ? 'Core Ready' : 'Core Offline'}
          </span>
        </button>

        <button
          type="button"
          aria-label="Downloads"
          title="Downloads"
          onClick={() => onNavigate(INTERNAL_URLS.DOWNLOADS)}
          className="flex h-8 w-8 items-center justify-center rounded-md text-octa-muted transition-colors hover:bg-octa-elevated hover:text-octa-text"
        >
          <Download className="h-4 w-4" />
        </button>

        <button
          type="button"
          aria-label="Bookmarks & History"
          title="Bookmarks & History"
          onClick={() => onNavigate(INTERNAL_URLS.BOOKMARKS)}
          className="flex h-8 w-8 items-center justify-center rounded-md text-octa-muted transition-colors hover:bg-octa-elevated hover:text-octa-text"
        >
          <Bookmark className="h-4 w-4" />
        </button>

        <button
          type="button"
          aria-label="Settings"
          title="OCTA Settings"
          onClick={() => onNavigate(INTERNAL_URLS.SETTINGS)}
          className="flex h-8 w-8 items-center justify-center rounded-md text-octa-muted transition-colors hover:bg-octa-elevated hover:text-octa-text"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
