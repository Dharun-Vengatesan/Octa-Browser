import { describe, expect, it } from 'vitest';
import { INTERNAL_URLS } from '@octa/shared-config';
import {
  buildInternalSearchUrl,
  getInternalPageTitle,
  isAllowedInternalUrl,
  isAllowedRemoteWebUrl,
  parseInternalSearchQuery,
  resolveAddressInput
} from '../electron/browser/urlResolver';

describe('urlResolver', () => {
  it('resolves empty input to OCTA Home', () => {
    expect(resolveAddressInput('   ', 'duckduckgo')).toEqual({
      url: INTERNAL_URLS.HOME,
      isInternal: true
    });
  });

  it('validates allowed internal octa:// URLs and rejects unknown internal routes', () => {
    expect(isAllowedInternalUrl('octa://settings')).toBe(true);
    expect(isAllowedInternalUrl('octa://unknown')).toBe(false);
    expect(resolveAddressInput('octa://unknown', 'duckduckgo')).toEqual({
      url: INTERNAL_URLS.HOME,
      isInternal: true
    });
  });

  it('normalizes domain names to https and localhost to http', () => {
    expect(resolveAddressInput('example.org/docs', 'duckduckgo')).toEqual({
      url: 'https://example.org/docs',
      isInternal: false
    });
    expect(resolveAddressInput('localhost:3000/test', 'duckduckgo')).toEqual({
      url: 'http://localhost:3000/test',
      isInternal: false
    });
    expect(resolveAddressInput('127.0.0.1:8080', 'duckduckgo')).toEqual({
      url: 'http://127.0.0.1:8080',
      isInternal: false
    });
  });

  it('routes plain text queries to the user-selected search provider', () => {
    expect(resolveAddressInput('privacy first browsers', 'duckduckgo')).toEqual({
      url: 'https://duckduckgo.com/?q=privacy%20first%20browsers',
      isInternal: false
    });
    expect(resolveAddressInput('privacy first browsers', 'brave')).toEqual({
      url: 'https://search.brave.com/search?q=privacy%20first%20browsers',
      isInternal: false
    });
  });

  it('allows only http and https for remote WebContentsView navigation', () => {
    expect(isAllowedRemoteWebUrl('https://example.com')).toBe(true);
    expect(isAllowedRemoteWebUrl('http://127.0.0.1:8080')).toBe(true);
    expect(isAllowedRemoteWebUrl('file:///C:/Windows/System32')).toBe(false);
    expect(isAllowedRemoteWebUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedRemoteWebUrl('octa://settings')).toBe(false);
  });

  it('returns descriptive titles for internal pages and preserves octa://search queries', () => {
    expect(getInternalPageTitle(INTERNAL_URLS.HOME)).toBe('OCTA Home');
    expect(getInternalPageTitle(INTERNAL_URLS.SETTINGS)).toBe('OCTA Settings');
    expect(getInternalPageTitle(INTERNAL_URLS.PRIVACY)).toBe('Privacy Inspector');
    const searchUrl = buildInternalSearchUrl('local inference');
    expect(searchUrl).toBe('octa://search?q=local%20inference');
    expect(parseInternalSearchQuery(searchUrl)).toBe('local inference');
    expect(resolveAddressInput(searchUrl, 'duckduckgo')).toEqual({
      url: 'octa://search?q=local%20inference',
      isInternal: true
    });
    expect(getInternalPageTitle(searchUrl)).toBe('AI Search: local inference');
  });
});
