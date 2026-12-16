import { describe, expect, it } from 'vitest';
import {
  assessDownloadRisk,
  auditSecurityHeaders,
  classifyTrackerHost,
  getSiteKey,
  isPunycodeHost,
  isThirdPartyRequest,
  mapElectronPermission,
  shouldStripCookies,
  stripHeaderCaseInsensitive,
  stripTrackingUrlParams,
  upgradeHttpToHttps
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

  it('classifies cryptominers and strips tracking query parameters cleanly', () => {
    expect(classifyTrackerHost('coinhive.com')).toEqual({
      matched: true,
      category: 'cryptominer',
      rule: 'coinhive.com'
    });
    expect(classifyTrackerHost('cdn.fpjs.io')).toEqual({
      matched: true,
      category: 'fingerprinter',
      rule: 'fpjs.io'
    });

    const res = stripTrackingUrlParams(
      'https://example.org/post?id=99&utm_source=x&fbclid=123&gclid=456'
    );
    expect(res.strippedCount).toBe(3);
    expect(res.url).toBe('https://example.org/post?id=99');
  });

  it('flags HTML smuggling / dangerous download extensions and audits security headers', () => {
    const smuggledBat = assessDownloadRisk('stage2.bat', 'data:text/plain,whoami');
    expect(smuggledBat.riskLevel).toBe('high-risk');
    expect(smuggledBat.smuggled).toBe(true);

    const smuggledExe = assessDownloadRisk('invoice.exe', 'blob:https://evil.test/123');
    expect(smuggledExe.riskLevel).toBe('high-risk');
    expect(smuggledExe.smuggled).toBe(true);

    const safePdf = assessDownloadRisk('report.pdf', 'https://example.org/report.pdf');
    expect(safePdf.riskLevel).toBe('safe');

    const audit = auditSecurityHeaders('https://hardened.example/', {
      'Content-Security-Policy': ["default-src 'self'"],
      'Strict-Transport-Security': ['max-age=31536000'],
      'X-Content-Type-Options': ['nosniff']
    });
    expect(audit.isHttps).toBe(true);
    expect(audit.csp).toBe(true);
    expect(audit.hsts).toBe(true);
    expect(audit.xContentTypeOptions).toBe(true);
    expect(audit.xFrameOptions).toBe(false);

    expect(isPunycodeHost('https://xn--pple-43d.com/login')).toBe(true);
    expect(isPunycodeHost('https://apple.com/')).toBe(false);

    expect(upgradeHttpToHttps('http://example.com:80/docs?a=1')).toEqual({
      url: 'https://example.com/docs?a=1',
      upgraded: true
    });
    expect(upgradeHttpToHttps('http://127.0.0.1:5173/health')).toEqual({
      url: 'http://127.0.0.1:5173/health',
      upgraded: false
    });
    expect(upgradeHttpToHttps('http://localhost:8080/')).toEqual({
      url: 'http://localhost:8080/',
      upgraded: false
    });
  });
});
