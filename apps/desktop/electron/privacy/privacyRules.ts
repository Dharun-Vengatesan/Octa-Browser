import type { CookiePolicy, PermissionKey } from '@octa/shared-types';

interface TrackerRuleGroup {
  category: 'advertising' | 'analytics' | 'social-tracker' | 'session-replay';
  suffixes: string[];
}

const TRACKER_RULE_GROUPS: TrackerRuleGroup[] = [
  {
    category: 'advertising',
    suffixes: [
      'doubleclick.net',
      'googlesyndication.com',
      'googleadservices.com',
      'adnxs.com',
      'criteo.com',
      'taboola.com',
      'outbrain.com',
      'pubmatic.com',
      'rubiconproject.com',
      'openx.net',
      'casalemedia.com',
      'adsrvr.org'
    ]
  },
  {
    category: 'analytics',
    suffixes: [
      'google-analytics.com',
      'googletagmanager.com',
      'scorecardresearch.com',
      'quantserve.com',
      'mixpanel.com',
      'segment.io',
      'amplitude.com',
      'omtrdc.net',
      'chartbeat.com'
    ]
  },
  {
    category: 'social-tracker',
    suffixes: ['connect.facebook.net', 'pixel.facebook.com', 'ads-twitter.com', 'snap.licdn.com']
  },
  {
    category: 'session-replay',
    suffixes: ['hotjar.com', 'fullstory.com', 'logrocket.com', 'mouseflow.com', 'clarity.ms']
  }
];

const MULTI_PART_PUBLIC_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'com.au',
  'net.au',
  'org.au',
  'co.jp',
  'co.in',
  'com.br'
]);

export interface TrackerMatch {
  matched: boolean;
  category?: TrackerRuleGroup['category'];
  rule?: string;
}

export function classifyTrackerHost(hostname: string): TrackerMatch {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  for (const group of TRACKER_RULE_GROUPS) {
    for (const suffix of group.suffixes) {
      if (lower === suffix || lower.endsWith(`.${suffix}`)) {
        return { matched: true, category: group.category, rule: suffix };
      }
    }
  }
  return { matched: false };
}

export function getSiteKey(hostname: string): string {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (!lower) return '';
  if (lower === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(lower) || lower.includes(':')) {
    return lower;
  }

  const parts = lower.split('.').filter(Boolean);
  if (parts.length <= 2) {
    return lower;
  }
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

export function isThirdPartyRequest(requestUrl: string, firstPartyUrl?: string | null): boolean {
  if (!firstPartyUrl) return false;
  try {
    const reqParsed = new URL(requestUrl);
    const firstParsed = new URL(firstPartyUrl);
    if (
      (reqParsed.protocol !== 'http:' && reqParsed.protocol !== 'https:') ||
      (firstParsed.protocol !== 'http:' && firstParsed.protocol !== 'https:')
    ) {
      return false;
    }
    return getSiteKey(reqParsed.hostname) !== getSiteKey(firstParsed.hostname);
  } catch {
    return false;
  }
}

export function shouldStripCookies(cookiePolicy: CookiePolicy, isThirdParty: boolean): boolean {
  if (cookiePolicy === 'block_all') return true;
  if (cookiePolicy === 'block_third_party') return isThirdParty;
  return false;
}

export function stripHeaderCaseInsensitive<T extends Record<string, unknown>>(
  headers: T,
  targetName: string
): { headers: T; stripped: boolean } {
  const lowerTarget = targetName.toLowerCase();
  let stripped = false;
  const next: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerTarget) {
      stripped = true;
      continue;
    }
    next[key] = value;
  }

  return { headers: next as T, stripped };
}

export function mapElectronPermission(permission: string): PermissionKey | null {
  switch (permission) {
    case 'geolocation':
      return 'geolocation';
    case 'notifications':
      return 'notifications';
    case 'media':
    case 'mediaKeySystem':
      return 'media';
    case 'midi':
    case 'midiSysex':
      return 'midi';
    case 'clipboard-read':
    case 'clipboard-sanitized-write':
      return 'clipboardRead';
    default:
      return null;
  }
}
