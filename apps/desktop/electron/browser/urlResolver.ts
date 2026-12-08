import type { SearchProviderId } from '@octa/shared-types';
import { INTERNAL_URLS, SEARCH_PROVIDERS } from '@octa/shared-config';

const ALLOWED_INTERNAL_BASES = new Set<string>(Object.values(INTERNAL_URLS));

export interface ResolvedNavigation {
  url: string;
  isInternal: boolean;
}

export function getInternalBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  const qIndex = trimmed.indexOf('?');
  const base = qIndex === -1 ? trimmed : trimmed.slice(0, qIndex);
  return base.toLowerCase();
}

export function isAllowedInternalUrl(raw: string): boolean {
  return ALLOWED_INTERNAL_BASES.has(getInternalBaseUrl(raw));
}

export function buildInternalSearchUrl(query: string): string {
  const cleaned = query.trim();
  if (!cleaned) return INTERNAL_URLS.SEARCH;
  return `${INTERNAL_URLS.SEARCH}?q=${encodeURIComponent(cleaned)}`;
}

export function parseInternalSearchQuery(rawUrl: string): string {
  const qIndex = rawUrl.indexOf('?');
  if (qIndex === -1) return '';
  const params = new URLSearchParams(rawUrl.slice(qIndex + 1));
  return params.get('q') ?? '';
}

export function isAllowedRemoteWebUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveAddressInput(input: string, searchProvider: SearchProviderId): ResolvedNavigation {
  const trimmed = input.trim();
  if (!trimmed) {
    return { url: INTERNAL_URLS.HOME, isInternal: true };
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('octa://')) {
    if (!isAllowedInternalUrl(trimmed)) {
      return { url: INTERNAL_URLS.HOME, isInternal: true };
    }
    const base = getInternalBaseUrl(trimmed);
    if (base === INTERNAL_URLS.SEARCH) {
      const q = parseInternalSearchQuery(trimmed);
      return { url: buildInternalSearchUrl(q), isInternal: true };
    }
    return { url: base, isInternal: true };
  }

  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return { url: trimmed, isInternal: false };
  }

  const looksLikeLocalhost = /^localhost(:\d+)?(\/.*)?$/i.test(trimmed);
  const looksLikeIp = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(trimmed);
  const looksLikeDomain = !/\s/.test(trimmed) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(trimmed);

  if (looksLikeLocalhost || looksLikeIp) {
    return { url: `http://${trimmed}`, isInternal: false };
  }

  if (looksLikeDomain) {
    return { url: `https://${trimmed}`, isInternal: false };
  }

  const provider = SEARCH_PROVIDERS[searchProvider] ?? SEARCH_PROVIDERS.duckduckgo;
  const searchUrl = provider.searchUrlTemplate.replace('{query}', encodeURIComponent(trimmed));
  return { url: searchUrl, isInternal: false };
}

export function getInternalPageTitle(url: string): string {
  const base = getInternalBaseUrl(url);
  switch (base) {
    case INTERNAL_URLS.SEARCH: {
      const q = parseInternalSearchQuery(url);
      return q ? `AI Search: ${q}` : 'OCTA AI Search';
    }
    case INTERNAL_URLS.RESEARCH:
      return 'Private Research Workspace';
    case INTERNAL_URLS.SETTINGS:
      return 'OCTA Settings';
    case INTERNAL_URLS.ABOUT:
      return 'About OCTA';
    case INTERNAL_URLS.PRIVACY:
      return 'Privacy Inspector';
    case INTERNAL_URLS.BOOKMARKS:
      return 'Bookmarks';
    case INTERNAL_URLS.DOWNLOADS:
      return 'Downloads';
    case INTERNAL_URLS.HOME:
    default:
      return 'OCTA Home';
  }
}
