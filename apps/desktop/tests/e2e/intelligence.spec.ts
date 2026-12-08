import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let testServer: http.Server;
let baseUrl = '';
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-intel-'));

  testServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.url === '/laptop-a') {
      res.end(`<!doctype html>
<html>
  <head><title>Laptop Alpha</title></head>
  <body>
    <main>
      <h1>Laptop Alpha Pro</h1>
      <p>Laptop Alpha costs $999 and includes 16GB RAM with 512GB NVMe storage and 14 hours battery life.</p>
    </main>
  </body>
</html>`);
      return;
    }
    if (req.url === '/laptop-b') {
      res.end(`<!doctype html>
<html>
  <head><title>Laptop Beta</title></head>
  <body>
    <main>
      <h1>Laptop Beta Ultra</h1>
      <p>Laptop Beta costs $1299 and includes 32GB RAM with 1TB NVMe storage and 18 hours battery life.</p>
    </main>
  </body>
</html>`);
      return;
    }
    res.end(`<!doctype html>
<html>
  <head><title>Private Bank Vault</title></head>
  <body>
    <main>
      <h1>Confidential Account</h1>
      <p>Private bank account secret token 998877 must never be read silently.</p>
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

test('Phase 6: OCTA Intelligence multi-tab product diff, permission gate, research save, and local scheduled tasks', async () => {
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

    // Open Laptop Alpha in active tab
    await addressInput.fill(`${baseUrl}/laptop-a`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Laptop Alpha/i })).toBeVisible({ timeout: 10000 });

    // Open Laptop Beta in second tab
    await window.getByRole('button', { name: 'New Tab' }).click();
    await addressInput.fill(`${baseUrl}/laptop-b`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Laptop Beta/i })).toBeVisible({ timeout: 10000 });

    // Open Private Bank Vault in third tab (remains unselected)
    await window.getByRole('button', { name: 'New Tab' }).click();
    await addressInput.fill(`${baseUrl}/bank`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Private Bank Vault/i })).toBeVisible({
      timeout: 10000
    });

    // Open Assistant Sidebar -> OCTA Live Chat
    await window.getByRole('button', { name: 'Toggle AI Assistant' }).click();
    const sidebar = window.getByLabel('OCTA AI Assistant Sidebar');
    await expect(sidebar).toBeVisible();

    const chatInput = sidebar.getByLabel('Ask AI Assistant');
    const sendBtn = sidebar.getByRole('button', { name: 'Send to AI Assistant' });

    // 1. Refuse silent read when zero tabs are selected
    await chatInput.fill('Find the differences between these product pages');
    await sendBtn.click();
    await expect(
      sidebar.getByText(/Select at least two non-excluded browser tabs/i)
    ).toBeVisible({ timeout: 10000 });

    // 2. Explicitly select ONLY Laptop Alpha and Laptop Beta (leave Private Bank Vault unchecked)
    await sidebar.getByRole('checkbox', { name: /Laptop Alpha/i }).check();
    await sidebar.getByRole('checkbox', { name: /Laptop Beta/i }).check();

    await chatInput.fill('Find the differences between these product pages');
    await sendBtn.click();

    await expect(
      sidebar.getByText(/Pricing, Specs & Numeric Differences/i)
    ).toBeVisible({ timeout: 10000 });
    await expect(sidebar.getByText(/\$999/)).toBeVisible();
    await expect(sidebar.getByText(/\$1299/)).toBeVisible();
    await expect(sidebar.getByText(/Private Bank Vault/i).locator('nth=1')).toHaveCount(0);

    // 3. Summarize research and save markdown export locally
    await chatInput.fill('Summarize my research and save it');
    await sendBtn.click();
    await expect(sidebar.getByText(/Saved Markdown Export:/i)).toBeVisible({ timeout: 10000 });

    // Close sidebar before testing Research Workspace view
    await sidebar.getByRole('button', { name: 'Close AI Assistant' }).click();

    // 4. Open Research Workspace and verify Scheduled Local Research Task lifecycle
    await window.getByRole('button', { name: 'Research Workspace' }).click();
    await expect(window.getByText(/Scheduled Local Research Tasks/i)).toBeVisible({
      timeout: 10000
    });

    await window.getByLabel('Scheduled task title').fill('Battery Research Watch');
    await window.getByLabel('Scheduled task topic query').fill('solid state batteries');
    await window.getByRole('button', { name: 'Schedule Task' }).click();

    await expect(window.getByText('Battery Research Watch')).toBeVisible({ timeout: 5000 });
    await window.getByRole('button', { name: 'Run Now' }).click();
    await expect(window.getByText(/succeeded/i)).toBeVisible({ timeout: 10000 });

    await window.getByRole('button', { name: 'Delete schedule Battery Research Watch' }).click();
    await expect(window.getByText('Battery Research Watch')).toHaveCount(0);
  } finally {
    await electronApp.close();
  }
});
