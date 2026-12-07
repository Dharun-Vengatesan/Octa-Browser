import React, { useEffect } from 'react';
import { Cpu, Moon, RefreshCw } from 'lucide-react';
import type { RuntimeVersions, SystemMetrics } from '@octa/shared-types';
import { OCTA_TAGLINE, OCTA_VERSION } from '@octa/shared-config';
import { OctaLogo } from '../components/OctaLogo';

interface AboutPageProps {
  versions: RuntimeVersions | null;
  metrics: SystemMetrics | null;
  onRefreshMetrics: () => Promise<void>;
  onHibernateInactive: () => Promise<number>;
}

export const AboutPage: React.FC<AboutPageProps> = ({
  versions,
  metrics,
  onRefreshMetrics,
  onHibernateInactive
}) => {
  useEffect(() => {
    void onRefreshMetrics();
  }, [onRefreshMetrics]);

  return (
    <div className="h-full w-full overflow-y-auto bg-octa-bg px-6 py-8">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div className="flex items-center gap-4 rounded-xl border border-octa-border bg-octa-surface p-6">
          <OctaLogo size={42} />
          <div>
            <h1 className="text-2xl font-semibold text-octa-text">
              OCTA Browser{' '}
              <span className="font-mono text-base text-octa-accent">v{OCTA_VERSION}</span>
            </h1>
            <p className="text-sm text-octa-muted">
              Omni-Contextual Technology Assistant — {OCTA_TAGLINE}
            </p>
          </div>
        </div>

        {/* Live Resource & Memory Metrics */}
        <section className="rounded-xl border border-octa-border bg-octa-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-octa-teal" />
              <h2 className="text-sm font-semibold text-octa-text">
                Memory & Tab Optimization (8 GB RAM Profile)
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void onHibernateInactive()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-octa-border bg-octa-bg px-3 py-1.5 text-xs font-medium text-octa-text hover:border-octa-teal"
              >
                <Moon className="h-3.5 w-3.5 text-octa-teal" />
                <span>Hibernate Inactive Tabs</span>
              </button>
              <button
                type="button"
                onClick={() => void onRefreshMetrics()}
                className="inline-flex items-center gap-1 rounded-lg border border-octa-border bg-octa-bg px-2.5 py-1.5 text-xs text-octa-muted hover:text-octa-text"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 font-mono text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">Working Set</div>
              <div className="mt-1 text-octa-text">
                {metrics ? `${metrics.totalWorkingSetMb} MB` : 'N/A'}
              </div>
            </div>
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">Main Process RSS</div>
              <div className="mt-1 text-octa-text">
                {metrics ? `${metrics.mainRssMb} MB` : 'N/A'}
              </div>
            </div>
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">Chromium Processes</div>
              <div className="mt-1 text-octa-text">{metrics?.processCount ?? 'N/A'}</div>
            </div>
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">Hibernated Tabs</div>
              <div className="mt-1 text-octa-teal">
                {metrics
                  ? `${metrics.hibernatedTabsCount} / ${metrics.activeTabsCount}`
                  : '0 / 1'}
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-octa-border bg-octa-surface p-5">
          <h2 className="text-sm font-semibold text-octa-text">Runtime Environment</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 font-mono text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">Electron</div>
              <div className="mt-1 text-octa-text">{versions?.electron ?? 'Web Preview'}</div>
            </div>
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">Chromium</div>
              <div className="mt-1 text-octa-text">{versions?.chromium ?? 'N/A'}</div>
            </div>
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">Node.js</div>
              <div className="mt-1 text-octa-text">{versions?.node ?? 'N/A'}</div>
            </div>
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">V8 Engine</div>
              <div className="mt-1 text-octa-text">{versions?.v8 ?? 'N/A'}</div>
            </div>
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">Platform</div>
              <div className="mt-1 text-octa-text">
                {versions ? `${versions.platform} (${versions.arch})` : 'Browser'}
              </div>
            </div>
            <div className="rounded-lg border border-octa-border bg-octa-bg p-3">
              <div className="text-octa-muted">Engine View</div>
              <div className="mt-1 text-octa-teal">WebContentsView</div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-octa-border bg-octa-surface p-5 text-xs leading-relaxed text-octa-muted">
          <h2 className="text-sm font-semibold text-octa-text">Honest Privacy & Security Scope</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>
              OCTA isolates remote websites inside sandboxed Chromium{' '}
              <code className="text-octa-text">WebContentsView</code> instances on the dedicated{' '}
              <code className="text-octa-text">persist:octa-web</code> partition with{' '}
              <code className="text-octa-text">nodeIntegration: false</code> and{' '}
              <code className="text-octa-text">contextIsolation: true</code>.
            </li>
            <li>
              The local FastAPI <code className="text-octa-text">ai-core</code> service binds
              exclusively to <code className="text-octa-text">127.0.0.1</code> and requires a
              per-launch <code className="text-octa-text">X-OCTA-Token</code> secret.
            </li>
            <li>
              OCTA does not claim complete online anonymity or protection against advanced
              cross-site browser fingerprinting, IP-level tracking, or ISP visibility.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
};
