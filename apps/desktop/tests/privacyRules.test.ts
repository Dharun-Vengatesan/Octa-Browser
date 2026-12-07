import { describe, expect, it } from 'vitest';
import {
  classifyTrackerHost,
  getSiteKey,
  isThirdPartyRequest,
  mapElectronPermission,
  shouldStripCookies,
  stripHeaderCaseInsensitive
} from '../electron/privacy/privacyRules';

describe('privacyRules', () => {
  it('classifies known tracker subdomains by category', () => {
    expect(classifyTrackerHost('www.google-analytics.com')).toEqual({
      matched: true,
      category: 'analytics',
      rule: 'google-analytics.com'
    });
    expect(classifyTrackerHost('ad.doubleclick.net')).toEqual({
      matched: true,
      category: 'advertising',
      rule: 'doubleclick.net'
    });
    expect(classifyTrackerHost('developer.mozilla.org')).toEqual({ matched: false });
  });

  it('determines first-party vs third-party requests accurately', () => {
    expect(getSiteKey('sub.example.com')).toBe('example.com');
    expect(getSiteKey('news.bbc.co.uk')).toBe('bbc.co.uk');
    expect(isThirdPartyRequest('https://cdn.example.com/a.js', 'https://app.example.com/')).toBe(
      false
    );
    expect(
      isThirdPartyRequest('https://tracker.other.net/p.js', 'https://app.example.com/')
    ).toBe(true);
    expect(isThirdPartyRequest('http://localhost:4001/x', 'http://127.0.0.1:4000/')).toBe(true);
  });

  it('enforces cookie policies accurately', () => {
    expect(shouldStripCookies('allow_all', true)).toBe(false);
    expect(shouldStripCookies('block_third_party', false)).toBe(false);
    expect(shouldStripCookies('block_third_party', true)).toBe(true);
    expect(shouldStripCookies('block_all', false)).toBe(true);
    expect(shouldStripCookies('block_all', true)).toBe(true);
  });

  it('strips Cookie and Set-Cookie headers case-insensitively', () => {
    const req = stripHeaderCaseInsensitive(
      { Accept: '*/*', cookie: 'sid=abc', Host: 'example.com' },
      'Cookie'
    );
    expect(req.stripped).toBe(true);
    expect(req.headers).toEqual({ Accept: '*/*', Host: 'example.com' });

    const res = stripHeaderCaseInsensitive(
      { 'Content-Type': 'text/html', 'Set-Cookie': ['a=1'] },
      'Set-Cookie'
    );
    expect(res.stripped).toBe(true);
    expect(res.headers).toEqual({ 'Content-Type': 'text/html' });
  });

  it('maps Electron permissions to OCTA permission keys', () => {
    expect(mapElectronPermission('geolocation')).toBe('geolocation');
    expect(mapElectronPermission('notifications')).toBe('notifications');
    expect(mapElectronPermission('media')).toBe('media');
    expect(mapElectronPermission('clipboard-read')).toBe('clipboardRead');
    expect(mapElectronPermission('unknown-perm')).toBeNull();
  });
});
