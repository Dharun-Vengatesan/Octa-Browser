import React from 'react';
import { Globe, Loader2, Minus, Plus, Square, Copy, X } from 'lucide-react';
import type { TabInfo } from '@octa/shared-types';
import { OctaLogo } from './OctaLogo';

interface TabBarProps {
  tabs: TabInfo[];
  activeTabId: string;
  isMaximized: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onCloseWindow: () => void;
}

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  activeTabId,
  isMaximized,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onMinimize,
  onToggleMaximize,
  onCloseWindow
}) => {
  return (
    <div className="app-drag flex h-10 w-full select-none items-center justify-between border-b border-octa-border bg-octa-bg px-2">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div className="flex items-center gap-2 px-2 pr-3">
          <OctaLogo size={18} />
          <span className="text-xs font-semibold tracking-[0.18em] text-octa-text">OCTA</span>
        </div>

        <div className="app-no-drag flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectTab(tab.id)}
                className={`group flex h-7 max-w-[210px] min-w-[115px] flex-1 cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 text-xs transition-colors ${
                  isActive
                    ? 'border-octa-border bg-octa-surface text-octa-text shadow-sm'
                    : 'border-transparent bg-transparent text-octa-muted hover:bg-octa-elevated/60 hover:text-octa-text'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  {tab.isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-octa-accent" />
                  ) : tab.isInternal ? (
                    <OctaLogo size={13} className="shrink-0" />
                  ) : tab.favicon ? (
                    <img src={tab.favicon} alt="" className="h-3.5 w-3.5 shrink-0 rounded-sm" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 shrink-0 text-octa-muted" />
                  )}
                  <span
                    className={`truncate font-medium ${tab.isHibernated ? 'opacity-60' : ''}`}
                    title={tab.isHibernated ? `${tab.title} (Hibernated to save RAM)` : tab.title}
                  >
                    {tab.isHibernated ? `Zz · ${tab.title || 'Tab'}` : tab.title || 'New Tab'}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label={`Close ${tab.title || 'tab'}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className="rounded p-0.5 text-octa-muted opacity-70 hover:bg-octa-elevated hover:text-octa-text group-hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            aria-label="New Tab"
            title="New Tab (Ctrl+T)"
            onClick={onNewTab}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-octa-muted transition-colors hover:bg-octa-elevated hover:text-octa-text"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="app-no-drag ml-2 flex items-center gap-0.5">
        <button
          type="button"
          aria-label="Minimize window"
          onClick={onMinimize}
          className="flex h-8 w-9 items-center justify-center rounded text-octa-muted hover:bg-octa-elevated hover:text-octa-text"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
          onClick={onToggleMaximize}
          className="flex h-8 w-9 items-center justify-center rounded text-octa-muted hover:bg-octa-elevated hover:text-octa-text"
        >
          {isMaximized ? <Copy className="h-3.5 w-3.5" /> : <Square className="h-3 w-3" />}
        </button>
        <button
          type="button"
          aria-label="Close window"
          onClick={onCloseWindow}
          className="flex h-8 w-9 items-center justify-center rounded text-octa-muted hover:bg-octa-danger/90 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
