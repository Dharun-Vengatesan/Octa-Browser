import React from 'react';
import { ShieldAlert } from 'lucide-react';
import type { PendingPermissionPrompt, PermissionKey } from '@octa/shared-types';

interface PermissionPromptBarProps {
  prompt: PendingPermissionPrompt;
  onRespond: (promptId: string, decision: 'allow' | 'deny', rememberForSite: boolean) => void;
}

const PERMISSION_LABELS: Record<PermissionKey, string> = {
  geolocation: 'Location (Geolocation)',
  notifications: 'Notifications',
  media: 'Camera / Microphone',
  midi: 'MIDI Devices',
  clipboardRead: 'Clipboard Read Access'
};

export const PermissionPromptBar: React.FC<PermissionPromptBarProps> = ({ prompt, onRespond }) => {
  const label = PERMISSION_LABELS[prompt.permission] ?? prompt.rawPermission;

  return (
    <div
      role="alert"
      className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-octa-warning/40 bg-octa-elevated px-4 py-2 text-xs"
    >
      <div className="flex items-center gap-2.5 text-octa-text">
        <ShieldAlert className="h-4 w-4 shrink-0 text-octa-warning" />
        <span>
          <strong className="font-mono text-octa-accent">{prompt.origin}</strong> requests{' '}
          <strong>{label}</strong>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onRespond(prompt.id, 'allow', true)}
          className="rounded-md bg-octa-teal px-2.5 py-1 font-semibold text-slate-950 hover:opacity-90"
        >
          Allow for site
        </button>
        <button
          type="button"
          onClick={() => onRespond(prompt.id, 'allow', false)}
          className="rounded-md border border-octa-border bg-octa-surface px-2.5 py-1 text-octa-text hover:border-octa-accent"
        >
          Allow once
        </button>
        <button
          type="button"
          onClick={() => onRespond(prompt.id, 'deny', false)}
          className="rounded-md border border-octa-border bg-octa-surface px-2.5 py-1 text-octa-text hover:border-octa-danger"
        >
          Deny once
        </button>
        <button
          type="button"
          onClick={() => onRespond(prompt.id, 'deny', true)}
          className="rounded-md border border-octa-danger/50 bg-octa-danger/15 px-2.5 py-1 font-medium text-octa-danger hover:bg-octa-danger/25"
        >
          Deny for site
        </button>
      </div>
    </div>
  );
};
