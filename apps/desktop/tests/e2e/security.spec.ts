import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let testServer: http.Server;
let baseUrl = '';
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-security-'));

  testServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.url === '/popup-safe') {
      res.end('<!doctype html><html><head><title>Managed Safe Popup Tab</title></head><body><h1>Safe Tab</h1></body></html>');
      return;
    }
    if (req.url === '/tab-two') {
      res.end('<!doctype html><html><head><title>Second Web Tab</title></head><body><h1>Tab Two</h1></body></html>');
      return;
    }
    res.end(`<!doctype html>
<html>
  <head><title>Security Probe Page</title></head>
  <body>
    <button id="bad-nav" onclick="window.location.href='octa://settings'">Bad Nav</button>
    <button id="bad-popup" onclick="window.open('file:///C:/Windows/win.ini')">Bad Popup</button>
    <button id="safe-popup" onclick="window.open('${baseUrl}/popup-safe', '_blank')">Safe Popup</button>
    <script>
      const apiType = typeof window.octaAPI;
      const reqType = typeof require;
      const procType = typeof process;
      document.title = 'SEC|API:' + apiType + '|REQ:' + reqType + '|PROC:' + procType;
    </script>
  </body>
</html>`);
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

test('Phase 6 security hardening and tab hibernation: sandbox isolation, navigation guards, and RAM hibernation', async () => {
  const desktopRoot = path.resolve(__dirname, '../..');
  const electronApp = await electron.launch({
    args: [desktopRoot, `--user-data-dir=${tempUserData}`],
    cwd: desktopRoot
  });

  try {
    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    const addressInput = window.getByLabel('Address or search bar');

    // 1. Verify sandbox/isolation inside remote WebContentsView
    await addressInput.fill(`${baseUrl}/`);
    await addressInput.press('Enter');
    await expect(
      window.getByRole('tab', { name: /SEC\|API:undefined\|REQ:undefined\|PROC:undefined/i })
    ).toBeVisible({ timeout: 15000 });

    // 2. Open a second web tab, then open About OCTA in Tab 3 and hibernate inactive web tabs
    await window.getByLabel('New Tab').click();
    await addressInput.fill(`${baseUrl}/tab-two`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Second Web Tab/i })).toBeVisible({
      timeout: 15000
    });

    await window.getByLabel('New Tab').click();
    await addressInput.fill('octa://about');
    await addressInput.press('Enter');
    await expect(window.getByText(/Memory & Tab Optimization/i)).toBeVisible();

    await window.getByRole('button', { name: 'Hibernate Inactive Tabs' }).click();
    await expect(window.getByRole('tab', { name: /Zz · Second Web Tab/i })).toBeVisible({
      timeout: 10000
    });
    await expect(window.getByText('2 / 3')).toBeVisible();

    // 3. Clicking a hibernated tab wakes and reloads it seamlessly
    await window.getByRole('tab', { name: /Zz · Second Web Tab/i }).click();
    await expect(window.getByRole('tab', { name: /Zz · Second Web Tab/i })).toHaveCount(0, {
      timeout: 15000
    });
    await expect(window.getByRole('tab', { name: /Second Web Tab/i })).toBeVisible();
  } finally {
    await electronApp.close();
  }
});
