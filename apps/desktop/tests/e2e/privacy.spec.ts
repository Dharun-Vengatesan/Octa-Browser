import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let firstPartyServer: http.Server;
let thirdPartyServer: http.Server;
let firstPartyPort = 0;
let thirdPartyPort = 0;
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-privacy-'));

  thirdPartyServer = http.createServer((req, res) => {
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Set-Cookie': 'third_party_track=xyz; Path=/'
    });
    res.end(JSON.stringify({ ok: true, path: req.url }));
  });

  await new Promise<void>((resolve) => {
    thirdPartyServer.listen(0, '127.0.0.1', () => {
      const addr = thirdPartyServer.address();
      if (addr && typeof addr === 'object') {
        thirdPartyPort = addr.port;
      }
      resolve();
    });
  });

  firstPartyServer = http.createServer((req, res) => {
    if (req.url === '/no-history-page') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Secret Unrecorded Page</title></head><body><h1>Private</h1></body></html>');
      return;
    }

    if (req.url === '/perm-test') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><title>Permission Check</title></head>
  <body>
    <script>
      window.addEventListener('DOMContentLoaded', async () => {
        const exposedApi = typeof window.octaAPI;
        const hasProcess = typeof process;
        const permResult = await Notification.requestPermission();
        document.title = 'PERM:' + permResult + '|API:' + exposedApi + '|PROC:' + hasProcess;
      });
    </script>
  </body>
</html>`);
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Set-Cookie': 'first_party_session=ok; Path=/'
    });
    res.end(`<!doctype html>
<html>
  <head><title>First Party Privacy Lab</title></head>
  <body>
    <h1>Privacy Lab</h1>
    <script>
      fetch('http://localhost:${thirdPartyPort}/pixel').then(() => {
        document.title = 'COOKIE:' + (document.cookie || 'none');
      });
    </script>
  </body>
</html>`);
  });

  await new Promise<void>((resolve) => {
    firstPartyServer.listen(0, '127.0.0.1', () => {
      const addr = firstPartyServer.address();
      if (addr && typeof addr === 'object') {
        firstPartyPort = addr.port;
      }
      resolve();
    });
  });
});

test.afterAll(async () => {
  await Promise.all([
    new Promise<void>((resolve) => firstPartyServer.close(() => resolve())),
    new Promise<void>((resolve) => thirdPartyServer.close(() => resolve()))
  ]);
  if (tempUserData) {
    fs.rmSync(tempUserData, { recursive: true, force: true });
  }
});

test('Phase 2 privacy controls: third-party cookie stripping, permission prompts, isolation, and history opt-out', async () => {
  const desktopRoot = path.resolve(__dirname, '../..');
  const electronApp = await electron.launch({
    args: [desktopRoot, `--user-data-dir=${tempUserData}`],
    cwd: desktopRoot
  });

  try {
    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    const addressInput = window.getByLabel('Address or search bar');

    // 1. Third-party cookie stripping + Request Monitoring
    await addressInput.fill(`http://127.0.0.1:${firstPartyPort}/`);
    await addressInput.press('Enter');

    await expect(window.getByRole('tab', { name: /COOKIE:first_party_session=ok/i })).toBeVisible({
      timeout: 15000
    });

    // Open Privacy Inspector in new tab and verify real telemetry
    await window.getByLabel('New Tab').click();
    await addressInput.fill('octa://privacy');
    await addressInput.press('Enter');

    await expect(window.getByRole('heading', { name: 'Privacy Inspector' })).toBeVisible();
    await expect(window.getByText('1 stripped')).toBeVisible();
    await expect(window.getByText('localhost', { exact: true }).first()).toBeVisible();
    await expect(window.getByText('127.0.0.1', { exact: true }).first()).toBeVisible();

    // 2. Interactive 'ask' permission prompt + isolation from webpage context
    await addressInput.fill(`http://127.0.0.1:${firstPartyPort}/perm-test`);
    await addressInput.press('Enter');

    const promptAlert = window.getByRole('alert');
    await expect(promptAlert).toBeVisible({ timeout: 15000 });
    await expect(promptAlert).toContainText(`http://127.0.0.1:${firstPartyPort}`);
    await expect(promptAlert).toContainText('Notifications');

    await window.getByRole('button', { name: 'Allow for site' }).click();

    await expect(
      window.getByRole('tab', { name: /PERM:granted\|API:undefined\|PROC:undefined/i })
    ).toBeVisible({ timeout: 10000 });

    // Confirm site permission override was saved in SQLite and appears in Privacy Inspector
    await addressInput.fill('octa://privacy');
    await addressInput.press('Enter');
    await expect(window.getByText('Per-Site Permission Overrides (1)')).toBeVisible();

    // 3. Disabling browsing history prevents recording new history entries
    await window.getByLabel('Settings').click();
    await expect(window.getByRole('heading', { name: 'OCTA Settings' })).toBeVisible();
    const historyCheckbox = window.getByLabel(/Save Local Browsing History/i);
    await expect(historyCheckbox).toBeChecked();
    await historyCheckbox.uncheck();
    await expect(historyCheckbox).not.toBeChecked();

    await addressInput.fill(`http://127.0.0.1:${firstPartyPort}/no-history-page`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Secret Unrecorded Page/i })).toBeVisible({
      timeout: 10000
    });

    await window.getByLabel('Bookmarks & History').click();
    await expect(window.getByRole('heading', { name: 'Bookmarks & Local History' })).toBeVisible();
    await expect(window.getByText('Secret Unrecorded Page')).toHaveCount(0);

    // 4. Granular Clear Data removes site permissions & telemetry
    await addressInput.fill('octa://privacy');
    await addressInput.press('Enter');
    await window.getByLabel('Site Permissions').check();
    await window.getByRole('button', { name: 'Delete Selected Data' }).click();
    await expect(window.getByText('Selected local data has been deleted.')).toBeVisible();
    await expect(window.getByText('Per-Site Permission Overrides (0)')).toBeVisible();
  } finally {
    await electronApp.close();
  }
});
