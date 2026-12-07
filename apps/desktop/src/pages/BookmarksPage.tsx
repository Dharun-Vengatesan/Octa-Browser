import React, { useEffect } from 'react';
import { Bookmark, Clock, ExternalLink, Trash2 } from 'lucide-react';
import type { BookmarkItem, HistoryEntry } from '@octa/shared-types';

interface BookmarksPageProps {
  bookmarks: BookmarkItem[];
  history: HistoryEntry[];
  onRefreshHistory: () => Promise<void>;
  onNavigate: (url: string) => void;
  onToggleBookmark: (url: string, title: string) => Promise<void>;
  onClearData: () => Promise<void>;
}

export const BookmarksPage: React.FC<BookmarksPageProps> = ({
  bookmarks,
  history,
  onRefreshHistory,
  onNavigate,
  onToggleBookmark,
  onClearData
}) => {
  useEffect(() => {
    void onRefreshHistory();
  }, [onRefreshHistory]);

  return (
    <div className="h-full w-full overflow-y-auto bg-octa-bg px-6 py-8">
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-octa-text">Bookmarks & Local History</h1>
            <p className="mt-1 text-sm text-octa-muted">
              Stored strictly in your local SQLite database. Never uploaded or synced externally.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onClearData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-surface px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-danger hover:text-octa-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear History & Session Data</span>
          </button>
        </div>

        <section className="rounded-xl border border-octa-border bg-octa-surface p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-octa-muted">
            <Bookmark className="h-3.5 w-3.5 text-octa-accent" />
            <span>Bookmarks ({bookmarks.length})</span>
          </div>
          {bookmarks.length === 0 ? (
            <p className="text-xs text-octa-muted">No bookmarks saved yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-octa-border bg-octa-bg px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate(bm.url)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-octa-accent"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-octa-muted" />
                    <span className="truncate text-xs font-medium text-octa-text">{bm.title}</span>
                    <span className="truncate font-mono text-[11px] text-octa-muted">{bm.url}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onToggleBookmark(bm.url, bm.title)}
                    className="text-xs text-octa-muted hover:text-octa-danger"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-octa-border bg-octa-surface p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-octa-muted">
            <Clock className="h-3.5 w-3.5 text-octa-teal" />
            <span>Recent Local History ({history.length})</span>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-octa-muted">No local history entries recorded.</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {history.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onNavigate(entry.url)}
                  className="flex items-center justify-between gap-3 rounded-lg border border-octa-border bg-octa-bg px-3 py-2 text-left text-xs hover:border-octa-accent/60"
                >
                  <span className="truncate font-medium text-octa-text">{entry.title}</span>
                  <span className="shrink-0 font-mono text-[10px] text-octa-muted">
                    {new Date(entry.visitedAt).toLocaleString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
