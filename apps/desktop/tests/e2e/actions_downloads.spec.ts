import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let testServer: http.Server;
let baseUrl = '';
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-actions-'));

  testServer = http.createServer((req, res) => {
    if (req.url === '/next') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Next Page</title></head><body><h1>Next</h1></body></html>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
<html>
  <head><title>Action Tools Lab</title></head>
  <body>
    <main>
      <h1>Main Heading</h1>
      <h2>Sub Section</h2>
      <p>BrowserActionService validates headings, links, screenshots, and find-in-page safely.</p>
      <a href="/next">Safe Link</a>
    </main>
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

test('Phase 3 & 4: PageContext outline, screenshot, find-in-page, Downloads view, and active-tab permission prompt', async () => {
  const desktopRoot = path.resolve(__dirname, '../..');
  const electronApp = await electron.launch({
    args: [desktopRoot, `--user-data-dir=${tempUserData}`],
    cwd: desktopRoot
  });

  try {
    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');
    await expect(window.getByText('Core Ready')).toBeVisible({ timeout: 15000 });

    const addressInput = window.getByLabel('Address or search bar');
    await addressInput.fill(`${baseUrl}/`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Action Tools Lab/i })).toBeVisible({
      timeout: 15000
    });

    // Open Sidebar -> test active-tab permission gate in OCTA Live Chat
    await window.getByRole('button', { name: 'Toggle AI Assistant' }).click();
    const sidebar = window.getByLabel('OCTA AI Assistant Sidebar');
    await expect(sidebar).toBeVisible();

    await sidebar.getByLabel('Ask AI Assistant').fill('OCTA, explain this webpage.');
    await sidebar.getByRole('button', { name: 'Send to AI Assistant' }).click();
    await expect(
      sidebar.getByText(/Permit OCTA Live to extract readable text from/i)
    ).toBeVisible();

    await sidebar.getByRole('button', { name: 'Permit Active Tab & Send' }).click();
    await expect(sidebar.getByText(/BrowserActionService validates headings/i).first()).toBeVisible({
      timeout: 15000
    });

    // Switch to Quick Page Tools and test Outline, Screenshot, and Find-in-Page
    await sidebar.getByRole('button', { name: 'Quick Page Tools' }).click();
    await sidebar.getByRole('button', { name: 'Outline' }).click();
    await expect(sidebar.getByText(/H1:Main Heading/i)).toBeVisible({ timeout: 10000 });
    await expect(sidebar.getByText(/Links extracted: 1/i)).toBeVisible();

    await sidebar.getByRole('button', { name: 'Shot' }).click();
    await expect(sidebar.getByAltText('Captured tab screenshot')).toBeVisible({ timeout: 10000 });

    await sidebar.getByRole('textbox', { name: 'Find in page' }).fill('Main Heading');
    await sidebar.getByRole('button', { name: 'Run find in page' }).click();
    await expect(sidebar.getByText(/Found 1 match\(es\)/i)).toBeVisible({ timeout: 10000 });

    // Open Downloads view
    await window.getByLabel('Downloads').click();
    await expect(window.getByRole('heading', { name: 'Downloads' })).toBeVisible();
  } finally {
    await electronApp.close();
  }
});
