import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let testServer: http.Server;
let baseUrl = '';
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-browser-'));
  testServer = http.createServer((req, res) => {
    if (req.url === '/page-two') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>OCTA Test Page Two</title></head><body><h1>Page Two</h1></body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><head><title>OCTA Test Page One</title></head><body><h1>Page One</h1><a href="/page-two">Next</a></body></html>'
    );
  });

  await new Promise<void>((resolve) => {
    testServer.listen(0, '127.0.0.1', () => {
      const addr = testServer.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => testServer.close(() => resolve()));
  if (tempUserData) {
    fs.rmSync(tempUserData, { recursive: true, force: true });
  }
});

test('OCTA launches, navigates WebContentsView, manages tabs, and connects to ai-core', async () => {
  const desktopRoot = path.resolve(__dirname, '../..');
  const electronApp = await electron.launch({
    args: [desktopRoot, `--user-data-dir=${tempUserData}`],
    cwd: desktopRoot
  });

  try {
    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    // Verify OCTA Home renders
    await expect(window.getByText('Omni-Contextual Technology Assistant')).toBeVisible();

    // Wait briefly for ai-core FastAPI subprocess to become reachable
    await expect(window.getByText('Core Ready')).toBeVisible({ timeout: 15000 });

    // Navigate to local HTTP test page one inside WebContentsView
    const addressInput = window.getByLabel('Address or search bar');
    await addressInput.fill(`${baseUrl}/`);
    await addressInput.press('Enter');

    await expect(window.getByRole('tab', { name: /OCTA Test Page One/i })).toBeVisible({
      timeout: 15000
    });

    // Navigate to page two in the same tab, then test Back & Forward
    await addressInput.fill(`${baseUrl}/page-two`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /OCTA Test Page Two/i })).toBeVisible({
      timeout: 15000
    });

    await window.getByLabel('Back').click();
    await expect(window.getByRole('tab', { name: /OCTA Test Page One/i })).toBeVisible({
      timeout: 10000
    });

    await window.getByLabel('Forward').click();
    await expect(window.getByRole('tab', { name: /OCTA Test Page Two/i })).toBeVisible({
      timeout: 10000
    });

    // Reload current webpage and toggle bookmark
    await window.getByLabel('Reload').click();
    await window.getByLabel('Bookmark page').click();
    await expect(window.getByLabel('Remove bookmark')).toBeVisible();

    // Open a second tab (OCTA Home) and switch back and forth
    await window.getByLabel('New Tab').click();
    await expect(window.getByText('Omni-Contextual Technology Assistant')).toBeVisible();
    await expect(window.getByRole('tab')).toHaveCount(2);

    // Open Privacy Inspector in tab 2
    await window.getByText('Privacy Guard').click();
    await expect(window.getByRole('heading', { name: 'Privacy Inspector' })).toBeVisible();
    await expect(window.getByText('NONE SHARED')).toBeVisible();

    // Open Settings and check AI Core status
    await window.getByLabel('Settings').click();
    await expect(window.getByRole('heading', { name: 'OCTA Settings' })).toBeVisible();
    await expect(window.getByText(/X-OCTA-Token OK/i)).toBeVisible();

    // Close second tab and confirm tab 1 remains active
    await window.getByLabel('Close OCTA Settings').click();
    await expect(window.getByRole('tab')).toHaveCount(1);
  } finally {
    await electronApp.close();
  }
});
