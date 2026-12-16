import type { CookiePolicy, PermissionKey, SecurityHeaderAudit } from '@octa/shared-types';

interface TrackerRuleGroup {
  category:
    | 'advertising'
    | 'analytics'
    | 'social-tracker'
    | 'session-replay'
    | 'cryptominer'
    | 'fingerprinter';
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
  },
  {
    category: 'cryptominer',
    suffixes: [
      'coinhive.com',
      'coin-hive.com',
      'cryptoloot.pro',
      'webminepool.com',
      'minero.cc',
      'moneroocean.stream',
      'jsecoin.com'
    ]
  },
  {
    category: 'fingerprinter',
    suffixes: ['fpjs.io', 'fingerprintjs.com', 'iovation.com', 'threatmetrix.com']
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

const EXACT_TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'yclid',
  'twclid',
  '_hsenc',
  '_hsmi',
  'vero_id'
]);

const TRACKING_PARAM_PREFIXES = ['utm_', 'oly_', 'hsa_'];

export function stripTrackingUrlParams(rawUrl: string): { url: string; strippedCount: number } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { url: rawUrl, strippedCount: 0 };
    }
    let strippedCount = 0;
    const keysToDelete: string[] = [];
    for (const [key] of parsed.searchParams.entries()) {
      const lower = key.toLowerCase();
      if (
        EXACT_TRACKING_PARAMS.has(lower) ||
        TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix))
      ) {
        keysToDelete.push(key);
      }
    }
    for (const key of keysToDelete) {
      strippedCount += 1;
      parsed.searchParams.delete(key);
    }
    if (strippedCount === 0) {
      return { url: rawUrl, strippedCount: 0 };
    }
    return { url: parsed.toString(), strippedCount };
  } catch {
    return { url: rawUrl, strippedCount: 0 };
  }
}

const HIGH_RISK_SCRIPT_EXTS = new Set([
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.vbe',
  '.hta',
  '.scr',
  '.pif',
  '.lnk',
  '.jse'
]);

const EXECUTABLE_OR_ARCHIVE_EXTS = new Set([
  '.exe',
  '.msi',
  '.dll',
  '.jar',
  '.iso',
  '.img',
  '.apk',
  '.zip'
]);

export function assessDownloadRisk(
  filename: string,
  sourceUrl: string
): { riskLevel: 'safe' | 'caution' | 'high-risk'; reason: string | null; smuggled: boolean } {
  const lowerName = filename.trim().toLowerCase();
  const dotIdx = lowerName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';
  const lowerUrl = sourceUrl.trim().toLowerCase();
  const isScriptBlobOrData = lowerUrl.startsWith('blob:') || lowerUrl.startsWith('data:');

  if (HIGH_RISK_SCRIPT_EXTS.has(ext) || (isScriptBlobOrData && EXECUTABLE_OR_ARCHIVE_EXTS.has(ext))) {
    return {
      riskLevel: 'high-risk',
      reason: isScriptBlobOrData
        ? `Blocked script-triggered HTML smuggling download (${ext || 'binary'}).`
        : `High-risk Windows script extension (${ext}).`,
      smuggled: isScriptBlobOrData
    };
  }

  if (isScriptBlobOrData || EXECUTABLE_OR_ARCHIVE_EXTS.has(ext)) {
    return {
      riskLevel: 'caution',
      reason: isScriptBlobOrData
        ? 'Client-generated blob:/data: download (verify origin before opening).'
        : `Executable or archive file (${ext}); verify publisher before running.`,
      smuggled: isScriptBlobOrData
    };
  }

  return { riskLevel: 'safe', reason: null, smuggled: false };
}

export function auditSecurityHeaders(
  url: string,
  responseHeaders: Record<string, string[] | string | undefined>
): SecurityHeaderAudit {
  const lowerKeys = new Set(Object.keys(responseHeaders).map((k) => k.toLowerCase()));
  let isHttps = false;
  try {
    isHttps = new URL(url).protocol === 'https:';
  } catch {
    isHttps = false;
  }

  return {
    url,
    isHttps,
    csp: lowerKeys.has('content-security-policy'),
    hsts: lowerKeys.has('strict-transport-security'),
    xFrameOptions: lowerKeys.has('x-frame-options'),
    xContentTypeOptions: lowerKeys.has('x-content-type-options'),
    referrerPolicy: lowerKeys.has('referrer-policy'),
    permissionsPolicy: lowerKeys.has('permissions-policy'),
    auditedAt: new Date().toISOString()
  };
}

export function isPunycodeHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host.split('.').some((label) => label.startsWith('xn--'));
  } catch {
    return false;
  }
}

export function upgradeHttpToHttps(rawUrl: string): { url: string; upgraded: boolean } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:') {
      return { url: rawUrl, upgraded: false };
    }
    const lowerHost = parsed.hostname.toLowerCase();
    if (
      lowerHost === '127.0.0.1' ||
      lowerHost === 'localhost' ||
      lowerHost === '::1' ||
      lowerHost === '[::1]' ||
      lowerHost.endsWith('.local')
    ) {
      return { url: rawUrl, upgraded: false };
    }
    parsed.protocol = 'https:';
    if (parsed.port === '80') {
      parsed.port = '';
    }
    return { url: parsed.toString(), upgraded: true };
  } catch {
    return { url: rawUrl, upgraded: false };
  }
}
