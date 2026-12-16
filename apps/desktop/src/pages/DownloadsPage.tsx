import React, { useEffect } from 'react';
import { CheckCircle2, Download, Trash2, XCircle } from 'lucide-react';
import type { DownloadEntry } from '@octa/shared-types';

interface DownloadsPageProps {
  downloads: DownloadEntry[];
  onRefresh: () => Promise<void>;
  onClear: () => Promise<void>;
  onDeleteFile: (downloadId: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DownloadsPage: React.FC<DownloadsPageProps> = ({
  downloads,
  onRefresh,
  onClear,
  onDeleteFile
}) => {
  useEffect(() => {
    void onRefresh();
  }, [onRefresh]);

  return (
    <div className="h-full w-full overflow-y-auto bg-octa-bg px-6 py-8">
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-octa-text">Downloads</h1>
            <p className="mt-1 text-sm text-octa-muted">
              Files downloaded through the isolated Chromium session. History is stored locally in
              SQLite.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onClear()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-surface px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-danger hover:text-octa-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Download List</span>
          </button>
        </div>

        <section className="rounded-xl border border-octa-border bg-octa-surface p-5">
          {downloads.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-octa-muted">
              <Download className="mb-2 h-7 w-7 text-octa-muted" />
              <p>No downloads recorded yet.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {downloads.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-octa-border bg-octa-bg px-4 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {item.state === 'completed' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-octa-teal" />
                      ) : item.state === 'cancelled' || item.state === 'interrupted' ? (
                        <XCircle className="h-4 w-4 shrink-0 text-octa-danger" />
                      ) : (
                        <Download className="h-4 w-4 shrink-0 animate-pulse text-octa-accent" />
                      )}
                      <span className="truncate font-semibold text-octa-text">
                        {item.filename}
                      </span>
                      {item.riskLevel && item.riskLevel !== 'safe' && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            item.riskLevel === 'high-risk'
                              ? 'bg-octa-danger/20 text-octa-danger'
                              : 'bg-octa-warning/20 text-octa-warning'
                          }`}
                        >
                          {item.riskLevel}
                        </span>
                      )}
                    </div>
                    {item.riskReason && (
                      <div className="mt-1 text-[11px] text-octa-warning">{item.riskReason}</div>
                    )}
                    <div className="mt-1 truncate font-mono text-[10px] text-octa-muted">
                      {item.savePath}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10px] text-octa-muted">
                      Source: {item.url}
                    </div>
                    {item.sha256 && (
                      <div className="mt-0.5 truncate font-mono text-[10px] text-octa-teal">
                        SHA-256: {item.sha256}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-3 text-right font-mono text-[11px]">
                    <div>
                      <div
                        className={`uppercase ${
                          item.state === 'completed'
                            ? 'text-octa-teal'
                            : item.state === 'progressing'
                              ? 'text-octa-accent'
                              : 'text-octa-danger'
                        }`}
                      >
                        {item.state}
                      </div>
                      <div className="mt-0.5 text-octa-muted">
                        {formatBytes(item.receivedBytes)}
                        {item.totalBytes > 0 ? ` / ${formatBytes(item.totalBytes)}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteFile(item.id)}
                      className="rounded border border-octa-border bg-octa-surface px-2 py-1 text-[10px] text-octa-muted hover:border-octa-danger hover:text-octa-danger"
                      title="Delete file from disk and remove record"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
