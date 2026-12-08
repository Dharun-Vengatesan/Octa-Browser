import type {
  BrowserActionRequest,
  BrowserActionResult,
  PageContextSnapshot
} from '@octa/shared-types';
import type { LocalDatabase } from '../storage/LocalDatabase';
import {
  clampScrollAmount,
  isSensitiveActionTarget,
  isSensitiveFieldDescriptor
} from './actionValidation';
import type { TabManager } from './TabManager';
import { isAllowedRemoteWebUrl } from './urlResolver';

export class BrowserActionService {
  private readonly tabManager: TabManager;
  private readonly db: LocalDatabase;

  constructor(tabManager: TabManager, db: LocalDatabase) {
    this.tabManager = tabManager;
    this.db = db;
  }

  async execute(req: BrowserActionRequest): Promise<BrowserActionResult> {
    const tabId = req.tabId || this.tabManager.getActiveTabId();

    const log = (
      status: 'succeeded' | 'blocked' | 'confirmation_required' | 'failed',
      target: string,
      detail: string
    ) => {
      this.db.recordBrowserAction({
        tabId,
        actionType: req.action,
        target,
        status,
        detail
      });
    };

    switch (req.action) {
      case 'navigate': {
        const url = (req.url ?? '').trim();
        if (!isAllowedRemoteWebUrl(url)) {
          const msg = `Blocked navigation to non-HTTP(S) URL: ${url || '(empty)'}`;
          log('blocked', url, msg);
          return { success: false, action: 'navigate', message: msg };
        }
        this.tabManager.navigate(tabId, url);
        log('succeeded', url, `Navigated to ${url}`);
        return { success: true, action: 'navigate', message: `Navigated to ${url}` };
      }

      case 'back': {
        this.tabManager.goBack(tabId);
        log('succeeded', tabId, 'Navigated back');
        return { success: true, action: 'back', message: 'Navigated back' };
      }

      case 'forward': {
        this.tabManager.goForward(tabId);
        log('succeeded', tabId, 'Navigated forward');
        return { success: true, action: 'forward', message: 'Navigated forward' };
      }

      case 'reload': {
        this.tabManager.reload(tabId);
        log('succeeded', tabId, 'Reloaded tab');
        return { success: true, action: 'reload', message: 'Reloaded tab' };
      }

      case 'scroll': {
        const wc = this.tabManager.getWebContentsForTab(tabId);
        if (!wc) {
          log('failed', tabId, 'No active remote webpage in tab');
          return { success: false, action: 'scroll', message: 'Tab is internal or not loaded.' };
        }
        const direction = req.direction ?? 'down';
        const px = clampScrollAmount(req.amountPx);
        await wc.executeJavaScript(
          `(() => {
            const dir = ${JSON.stringify(direction)};
            const px = ${px};
            if (dir === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
            else if (dir === 'bottom') window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
            else if (dir === 'up') window.scrollBy({ top: -px, behavior: 'smooth' });
            else window.scrollBy({ top: px, behavior: 'smooth' });
          })()`,
          true
        );
        log('succeeded', direction, `Scrolled ${direction} (${px}px)`);
        return { success: true, action: 'scroll', message: `Scrolled ${direction} (${px}px)` };
      }

      case 'find_in_page': {
        const wc = this.tabManager.getWebContentsForTab(tabId);
        const query = (req.value ?? req.target ?? '').trim();
        if (!wc) {
          return { success: false, action: 'find_in_page', message: 'Tab is internal or not loaded.' };
        }
        if (!query) {
          wc.stopFindInPage('clearSelection');
          return { success: true, action: 'find_in_page', message: 'Cleared find-in-page highlight.' };
        }
        const matches = await new Promise<number>((resolve) => {
          const onFound = (_event: Electron.Event, result: Electron.Result) => {
            if (result.finalUpdate) {
              wc.removeListener('found-in-page', onFound);
              resolve(result.matches);
            }
          };
          wc.on('found-in-page', onFound);
          wc.findInPage(query);
          setTimeout(() => {
            wc.removeListener('found-in-page', onFound);
            resolve(0);
          }, 1500);
        });
        log('succeeded', query, `Found ${matches} match(es)`);
        return {
          success: true,
          action: 'find_in_page',
          message: `Found ${matches} match(es) for "${query}"`,
          matchesFound: matches
        };
      }

      case 'screenshot': {
        const wc = this.tabManager.getWebContentsForTab(tabId);
        if (!wc) {
          return { success: false, action: 'screenshot', message: 'Tab is internal or not loaded.' };
        }
        const image = await wc.capturePage();
        const dataUrl = image.toDataURL();
        log('succeeded', tabId, 'Captured webpage screenshot');
        return {
          success: true,
          action: 'screenshot',
          message: 'Captured viewport screenshot',
          screenshotDataUrl: dataUrl
        };
      }

      case 'extract_context': {
        const ctx = await this.extractPageContext(tabId);
        if (!ctx) {
          log('failed', tabId, 'No extractable remote webpage');
          return {
            success: false,
            action: 'extract_context',
            message: 'Tab is internal or not loaded.'
          };
        }
        log('succeeded', ctx.url, `Extracted ${ctx.headings.length} headings, ${ctx.links.length} links`);
        return {
          success: true,
          action: 'extract_context',
          message: `Extracted structured context from ${ctx.title}`,
          pageContext: ctx
        };
      }

      case 'click': {
        const wc = this.tabManager.getWebContentsForTab(tabId);
        const target = (req.target ?? '').trim().slice(0, 160);
        if (!wc || !target) {
          return { success: false, action: 'click', message: 'Valid tab and click target required.' };
        }

        const preCheck = isSensitiveActionTarget(target);
        if (preCheck.sensitive && !req.confirmed) {
          log('confirmation_required', target, preCheck.reason ?? 'Confirmation required');
          return {
            success: false,
            action: 'click',
            message: preCheck.reason ?? 'Confirmation required',
            requiresConfirmation: true,
            confirmationReason: preCheck.reason
          };
        }

        const clicked = (await wc.executeJavaScript(
          `(() => {
            const q = ${JSON.stringify(target)};
            let el = null;
            try { el = document.querySelector(q); } catch {}
            if (!el) {
              const lower = q.toLowerCase();
              const candidates = Array.from(document.querySelectorAll('a, button, [role="button"], input[type="submit"], input[type="button"]'));
              el = candidates.find((c) => ((c.innerText || c.value || c.getAttribute('aria-label') || '').toLowerCase().includes(lower)));
            }
            if (!el) return { found: false };
            const label = (el.innerText || el.value || el.getAttribute('aria-label') || el.tagName).trim();
            const isSubmit = el.tagName === 'INPUT' && (el.type || '').toLowerCase() === 'submit' || (el.tagName === 'BUTTON' && (el.type || 'submit').toLowerCase() === 'submit' && !!el.closest('form'));
            return { found: true, label, tagName: el.tagName, isSubmit };
          })()`,
          true
        )) as { found: boolean; label?: string; tagName?: string; isSubmit?: boolean };

        if (!clicked.found) {
          const msg = `Could not locate clickable element matching "${target}".`;
          log('failed', target, msg);
          return { success: false, action: 'click', message: msg };
        }

        const labelCheck = isSensitiveActionTarget(clicked.label ?? '');
        if ((labelCheck.sensitive || clicked.isSubmit) && !req.confirmed) {
          const reason =
            labelCheck.reason ??
            `Clicking "${clicked.label}" submits a form and requires user confirmation.`;
          log('confirmation_required', target, reason);
          return {
            success: false,
            action: 'click',
            message: reason,
            requiresConfirmation: true,
            confirmationReason: reason
          };
        }

        await wc.executeJavaScript(
          `(() => {
            const q = ${JSON.stringify(target)};
            let el = null;
            try { el = document.querySelector(q); } catch {}
            if (!el) {
              const lower = q.toLowerCase();
              const candidates = Array.from(document.querySelectorAll('a, button, [role="button"], input[type="submit"], input[type="button"]'));
              el = candidates.find((c) => ((c.innerText || c.value || c.getAttribute('aria-label') || '').toLowerCase().includes(lower)));
            }
            if (el) {
              el.scrollIntoView({ block: 'center' });
              el.click();
            }
          })()`,
          true
        );

        const msg = `Clicked ${clicked.tagName}: "${clicked.label}"`;
        log('succeeded', target, msg);
        return { success: true, action: 'click', message: msg };
      }

      case 'fill': {
        const wc = this.tabManager.getWebContentsForTab(tabId);
        const target = (req.target ?? '').trim().slice(0, 160);
        const value = (req.value ?? '').slice(0, 2000);
        if (!wc || !target) {
          return { success: false, action: 'fill', message: 'Valid tab and field target required.' };
        }

        const fieldMeta = (await wc.executeJavaScript(
          `(() => {
            const q = ${JSON.stringify(target)};
            let el = null;
            try { el = document.querySelector(q); } catch {}
            if (!el) {
              const lower = q.toLowerCase();
              const inputs = Array.from(document.querySelectorAll('input, textarea'));
              el = inputs.find((inp) => {
                const hay = [inp.name, inp.id, inp.placeholder, inp.getAttribute('aria-label')].filter(Boolean).join(' ').toLowerCase();
                return hay.includes(lower);
              });
            }
            if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return { found: false };
            return {
              found: true,
              type: el.type || 'text',
              name: el.name || '',
              id: el.id || '',
              autocomplete: el.autocomplete || '',
              ariaLabel: el.getAttribute('aria-label') || ''
            };
          })()`,
          true
        )) as {
          found: boolean;
          type?: string;
          name?: string;
          id?: string;
          autocomplete?: string;
          ariaLabel?: string;
        };

        if (!fieldMeta.found) {
          const msg = `No editable text input matched "${target}".`;
          log('failed', target, msg);
          return { success: false, action: 'fill', message: msg };
        }

        const sensitiveCheck = isSensitiveFieldDescriptor(fieldMeta);
        if (sensitiveCheck.sensitive) {
          log('blocked', target, sensitiveCheck.reason ?? 'Sensitive field blocked');
          return {
            success: false,
            action: 'fill',
            message: sensitiveCheck.reason ?? 'Blocked filling sensitive input.'
          };
        }

        await wc.executeJavaScript(
          `(() => {
            const q = ${JSON.stringify(target)};
            const val = ${JSON.stringify(value)};
            let el = null;
            try { el = document.querySelector(q); } catch {}
            if (!el) {
              const lower = q.toLowerCase();
              const inputs = Array.from(document.querySelectorAll('input, textarea'));
              el = inputs.find((inp) => {
                const hay = [inp.name, inp.id, inp.placeholder, inp.getAttribute('aria-label')].filter(Boolean).join(' ').toLowerCase();
                return hay.includes(lower);
              });
            }
            if (el) {
              el.focus();
              el.value = val;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }
          })()`,
          true
        );

        const msg = `Filled field "${target}"`;
        log('succeeded', target, msg);
        return { success: true, action: 'fill', message: msg };
      }

      default:
        return { success: false, action: req.action, message: 'Unsupported browser action.' };
    }
  }

  async extractPageContext(tabId: string): Promise<PageContextSnapshot | null> {
    const wc = this.tabManager.getWebContentsForTab(tabId);
    if (!wc) return null;

    try {
      const raw = (await wc.executeJavaScript(
        `(() => {
          const root = document.querySelector('main, article') || document.body;
          const text = (root ? (root.innerText || root.textContent || '') : '')
            .replace(/\\s+/g, ' ')
            .trim()
            .slice(0, 12000);
          const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
            .slice(0, 30)
            .map((h) => ({
              level: Number(h.tagName.slice(1)) || 1,
              text: (h.innerText || h.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 180)
            }))
            .filter((h) => h.text.length > 0);
          const links = Array.from(document.querySelectorAll('a[href]'))
            .map((a) => ({
              text: (a.innerText || a.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 140),
              href: a.href || ''
            }))
            .filter((l) => l.href.startsWith('http://') || l.href.startsWith('https://'))
            .slice(0, 40);
          return {
            title: document.title || '',
            url: window.location.href || '',
            text,
            headings,
            links
          };
        })()`,
        true
      )) as Omit<PageContextSnapshot, 'tabId'>;

      return {
        tabId,
        title: raw.title || raw.url,
        url: raw.url,
        text: raw.text,
        headings: raw.headings ?? [],
        links: raw.links ?? []
      };
    } catch {
      return null;
    }
  }
}
