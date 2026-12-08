import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let testServer: http.Server;
let baseUrl = '';
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-autopilot-'));

  testServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.url === '/lab') {
      res.end(`<!doctype html>
<html>
  <head><title>Autopilot Lab</title></head>
  <body style="min-height: 2000px;">
    <main>
      <h1>Autopilot Lab</h1>
      <form>
        <input type="text" name="search_box" placeholder="Search topic" />
        <input type="password" name="pw" placeholder="Password" />
      </form>
      <button id="read-btn" onclick="this.innerText='Clicked Read'">Read More</button>
      <button id="buy-btn">Buy Now</button>
    </main>
  </body>
</html>`);
      return;
    }

    res.end('<!doctype html><html><head><title>Home</title></head><body><h1>Home</h1></body></html>');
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

test('Phase 5: OCTA Autopilot multi-step execution, sensitive approval gate, sensitive field blocking, and history clear', async () => {
  const desktopRoot = path.resolve(__dirname, '../..');
  const electronApp = await electron.launch({
    args: [desktopRoot, `--user-data-dir=${tempUserData}`],
    cwd: desktopRoot
  });

  try {
    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');
    await expect(window.getByText('Core Ready')).toBeVisible({ timeout: 15000 });

    await window.getByRole('button', { name: 'Toggle AI Assistant' }).click();
    const sidebar = window.getByLabel('OCTA AI Assistant Sidebar');
    await expect(sidebar).toBeVisible();

    await sidebar.getByRole('button', { name: 'Autopilot' }).click();

    const enableCheckbox = sidebar.getByRole('checkbox', { name: 'Enable OCTA Autopilot' });
    await enableCheckbox.check();
    await expect(enableCheckbox).toBeChecked();

    const instructionInput = sidebar.getByLabel('Autopilot task instruction');
    const runBtn = sidebar.getByRole('button', { name: 'Run Autopilot Task' });

    // 1. Multi-step safe execution
    await instructionInput.fill(`Go to ${baseUrl}/lab, fill search_box with solar, and scroll down`);
    await runBtn.click();

    await expect(sidebar.getByText('Execution Progress (3/3)')).toBeVisible({ timeout: 15000 });
    await expect(sidebar.getByText('Status: COMPLETED')).toBeVisible({ timeout: 5000 });
    await expect(sidebar.getByText('Action History')).toBeVisible();

    // 2. Sensitive click target triggers Approval Required banner -> Deny & Stop
    await instructionInput.fill('Click Buy Now');
    await runBtn.click();

    const alertBanner = sidebar.getByRole('alert');
    await expect(alertBanner).toBeVisible({ timeout: 10000 });
    await expect(alertBanner).toContainText('Approval Required');

    await alertBanner.getByRole('button', { name: 'Deny & Stop' }).click();
    await expect(sidebar.getByText('Status: STOPPED')).toBeVisible({ timeout: 10000 });

    // 3. Disallowed password field fill is blocked
    await instructionInput.fill('Fill pw with secret123');
    await runBtn.click();

    await expect(sidebar.getByText('Status: FAILED')).toBeVisible({ timeout: 10000 });

    // 4. Clear automation history
    await sidebar.getByRole('button', { name: 'Clear automation history' }).click();
    await expect(sidebar.getByText('No automation actions recorded yet.')).toBeVisible({ timeout: 5000 });
  } finally {
    await electronApp.close();
  }
});
