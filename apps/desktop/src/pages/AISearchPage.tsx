import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Globe,
  HelpCircle,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles
} from 'lucide-react';
import type { AISearchRequestInput, AISearchResponse, AppSettings } from '@octa/shared-types';
import { INTERNAL_URLS, SEARCH_PROVIDERS } from '@octa/shared-config';

interface AISearchPageProps {
  initialQuery: string;
  settings: AppSettings;
  result: AISearchResponse | null;
  loading: boolean;
  onRunSearch: (input: AISearchRequestInput) => Promise<void>;
  onNavigateUrl: (url: string) => void;
  onOpenNewTab: (url: string) => void;
}

export const AISearchPage: React.FC<AISearchPageProps> = ({
  initialQuery,
  settings,
  result,
  loading,
  onRunSearch,
  onNavigateUrl,
  onOpenNewTab
}) => {
  const [draftQuery, setDraftQuery] = useState(initialQuery);
  const [highlightedSource, setHighlightedSource] = useState<number | null>(null);

  useEffect(() => {
    setDraftQuery(initialQuery);
    if (initialQuery.trim() && (!result || result.query !== initialQuery.trim())) {
      void onRunSearch({ query: initialQuery.trim() });
    }
  }, [initialQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftQuery.trim();
    if (!cleaned) return;
    onNavigateUrl(`${INTERNAL_URLS.SEARCH}?q=${encodeURIComponent(cleaned)}`);
  };

  const handleCitationClick = (index: number) => {
    setHighlightedSource(index);
    const target = result?.results.find((r) => r.index === index);
    if (target && !target.isDemo) {
      onOpenNewTab(target.url);
    }
  };

  const providerName = SEARCH_PROVIDERS[settings.searchProvider]?.name ?? settings.searchProvider;

  return (
    <div className="h-full w-full overflow-y-auto bg-octa-bg px-6 py-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        {/* Top Search Bar */}
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-[280px] flex-1 items-center gap-3 rounded-xl border border-octa-border bg-octa-surface px-4 py-2.5 focus-within:border-octa-accent">
            <Sparkles className="h-4 w-4 shrink-0 text-octa-accent" />
            <input
              type="text"
              value={draftQuery}
              onChange={(e) => setDraftQuery(e.target.value)}
              placeholder={`Ask a research question (Search: ${providerName} · AI: ${settings.aiMode})`}
              aria-label="AI Search query"
              className="min-w-0 flex-1 bg-transparent text-sm text-octa-text placeholder:text-octa-muted focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-octa-accent px-4 py-2.5 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            <span>{loading ? 'Researching...' : 'AI Search'}</span>
          </button>
        </form>

        {/* Disclosure Strip */}
        {result && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-octa-border bg-octa-surface px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-octa-muted">
                <Cpu className="h-3.5 w-3.5 text-octa-accent" />
                <span>AI:</span>
                <strong className="font-mono text-octa-text">{result.disclosure.aiProviderUsed}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-octa-muted">
                <Globe className="h-3.5 w-3.5 text-octa-teal" />
                <span>Search:</span>
                <strong className="font-mono text-octa-text">
                  {result.disclosure.searchProviderUsed}
                </strong>
              </span>
              <span className="font-mono text-[11px] text-octa-muted">
                External Web: {result.disclosure.searchContactedExternal ? 'Yes' : 'No'} ·{' '}
                {result.latencyMs} ms
              </span>
            </div>

            {result.disclosure.demoMode && (
              <span className="rounded-md border border-octa-warning/50 bg-octa-warning/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-octa-warning">
                DEMO ADAPTER (OFFLINE FALLBACK)
              </span>
            )}
          </div>
        )}

        {/* Warnings */}
        {result && result.disclosure.warnings.length > 0 && (
          <div className="flex flex-col gap-1.5 rounded-xl border border-octa-warning/40 bg-octa-warning/10 px-4 py-3 text-xs text-octa-warning">
            {result.disclosure.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="flex items-center gap-3 rounded-xl border border-octa-border bg-octa-surface p-6 text-sm text-octa-muted">
            <Loader2 className="h-5 w-5 animate-spin text-octa-accent" />
            <span>
              Retrieving sources via {providerName}, extracting readable text, and validating
              citations...
            </span>
          </div>
        )}

        {/* Empty Initial State */}
        {!loading && !result && (
          <div className="rounded-xl border border-octa-border bg-octa-surface p-8 text-center">
            <Sparkles className="mx-auto h-8 w-8 text-octa-accent" />
            <h2 className="mt-3 text-lg font-semibold text-octa-text">
              OCTA Evidence-Grounded AI Search
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-octa-muted">
              Enter a research query above. OCTA retrieves sources via your configured search
              provider, extracts readable passages, validates every citation against source text,
              and separates retrieved facts from AI interpretation.
            </p>
          </div>
        )}

        {/* Results Grid */}
        {!loading && result && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Evidence-Grounded AI Answer */}
            <section className="flex flex-col gap-4 lg:col-span-7">
              <div className="rounded-xl border border-octa-border bg-octa-surface p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-octa-text">
                    Evidence-Grounded Synthesis
                  </h2>
                  <span className="rounded bg-octa-bg px-2 py-0.5 font-mono text-[10px] uppercase text-octa-muted">
                    Intent: {result.intent}
                  </span>
                </div>

                <div className="flex flex-col gap-3">
                  {result.claims.map((claim, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-octa-border bg-octa-bg p-3.5"
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            claim.claimType === 'source-grounded'
                              ? 'bg-octa-teal/15 text-octa-teal'
                              : claim.claimType === 'synthesis'
                                ? 'bg-octa-accentSoft text-octa-accent'
                                : 'bg-octa-warning/15 text-octa-warning'
                          }`}
                        >
                          {claim.claimType === 'source-grounded' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : claim.claimType === 'synthesis' ? (
                            <Sparkles className="h-3 w-3" />
                          ) : (
                            <HelpCircle className="h-3 w-3" />
                          )}
                          <span>
                            {claim.claimType === 'source-grounded'
                              ? 'Source-Grounded'
                              : claim.claimType === 'synthesis'
                                ? 'AI Interpretation'
                                : 'Uncertainty'}
                          </span>
                        </span>

                        {claim.citationIndices.length > 0 && (
                          <div className="flex items-center gap-1">
                            {claim.citationIndices.map((citIdx) => (
                              <button
                                key={citIdx}
                                type="button"
                                onClick={() => handleCitationClick(citIdx)}
                                title={`Open source [${citIdx}]`}
                                className="rounded border border-octa-accent/40 bg-octa-accentSoft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-octa-accent hover:bg-octa-accent hover:text-slate-950"
                              >
                                [{citIdx}]
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <p className="text-xs leading-relaxed text-octa-text">{claim.text}</p>

                      {claim.supportingQuote && (
                        <blockquote className="mt-2 border-l-2 border-octa-teal/60 pl-2.5 text-[11px] italic text-octa-muted">
                          &ldquo;{claim.supportingQuote}&rdquo;
                        </blockquote>
                      )}
                    </div>
                  ))}
                </div>

                {result.uncertaintyNote && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-octa-border bg-octa-bg px-3 py-2.5 text-xs text-octa-muted">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-octa-warning" />
                    <span>{result.uncertaintyNote}</span>
                  </div>
                )}
              </div>
            </section>

            {/* Right: Traditional Search Results & Extracted Sources */}
            <section className="flex flex-col gap-3 lg:col-span-5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-octa-muted">
                Retrieved Sources ({result.results.length})
              </h2>

              {result.results.length === 0 ? (
                <div className="rounded-xl border border-octa-border bg-octa-surface p-5 text-xs text-octa-muted">
                  No web sources were retrieved for this query.
                </div>
              ) : (
                result.results.map((item) => {
                  const extracted = result.extractedSources.find((s) => s.index === item.index);
                  const isHighlighted = highlightedSource === item.index;
                  return (
                    <div
                      key={item.index}
                      className={`rounded-xl border bg-octa-surface p-4 transition-colors ${
                        isHighlighted ? 'border-octa-accent' : 'border-octa-border'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            item.isDemo ? setHighlightedSource(item.index) : onOpenNewTab(item.url)
                          }
                          className="flex min-w-0 flex-1 items-start gap-2 text-left hover:text-octa-accent"
                        >
                          <span className="mt-0.5 rounded bg-octa-accentSoft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-octa-accent">
                            [{item.index}]
                          </span>
                          <span className="text-xs font-semibold text-octa-text hover:text-octa-accent">
                            {item.title}
                          </span>
                        </button>
                        {!item.isDemo && (
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-octa-muted" />
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-octa-muted">
                        <span className="truncate">{item.domain}</span>
                        {extracted && (
                          <span className="rounded bg-octa-bg px-1.5 py-0.5 uppercase text-octa-teal">
                            {extracted.fetchStatus}
                          </span>
                        )}
                      </div>

                      <p className="mt-2 text-xs leading-relaxed text-octa-muted">
                        {item.snippet || extracted?.excerpt}
                      </p>
                    </div>
                  );
                })
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
