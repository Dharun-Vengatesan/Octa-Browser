import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let testServer: http.Server;
let baseUrl = '';
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-assistant-'));

  testServer = http.createServer((req, res) => {
    if (req.url === '/secret-bank') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html><head><title>Private Account Tab</title></head><body><main><p>SECRET_ACCOUNT_BALANCE_99999 is confidential.</p></main></body></html>'
      );
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><head><title>Helios-9 Solar Lab</title></head><body><main><h1>Helios-9</h1><p>Helios-9 efficiency reached 41.2 percent in laboratory tests during 2026.</p></main></body></html>'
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

test('Phase 4 AI Assistant: explicit tab selection, unselected tab isolation, and cloud authorization gate', async () => {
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

    // Open Tab 1: Helios-9 Solar Lab
    await addressInput.fill(`${baseUrl}/helios`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Helios-9 Solar Lab/i })).toBeVisible({
      timeout: 15000
    });

    // Open Tab 2: Private Account Tab (must remain unselected and unread!)
    await window.getByLabel('New Tab').click();
    await addressInput.fill(`${baseUrl}/secret-bank`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Private Account Tab/i })).toBeVisible({
      timeout: 15000
    });

    // Open AI Assistant Sidebar
    await window.getByRole('button', { name: 'Toggle AI Assistant' }).click();
    const sidebar = window.getByLabel('OCTA AI Assistant Sidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByText('Selected Webpages (0)')).toBeVisible();

    // Explicitly select ONLY Tab 1 (Helios-9 Solar Lab)
    await sidebar.getByText('Helios-9 Solar Lab').click();
    await expect(sidebar.getByText('Selected Webpages (1)')).toBeVisible();

    // Summarize ONLY selected Tab 1
    await sidebar.getByRole('button', { name: 'Summarize Page' }).click();
    await expect(sidebar.getByText(/41\.2 percent/i).first()).toBeVisible({ timeout: 15000 });
    const pagesProcessedLine = sidebar.getByText(/Pages processed \(1\)/);
    await expect(pagesProcessedLine).toBeVisible();
    await expect(pagesProcessedLine).toContainText('/helios');
    await expect(pagesProcessedLine).not.toContainText('/secret-bank');
    await expect(sidebar).not.toContainText('SECRET_ACCOUNT_BALANCE_99999');

    // Privacy Inspector reflects explicit share
    await window.getByLabel('New Tab').click();
    await addressInput.fill('octa://privacy');
    await addressInput.press('Enter');
    await expect(window.getByText('AUTHORIZED (1)')).toBeVisible();

    // Cloud Mode blocks without explicit authorization checkbox
    await window.getByLabel('Settings').click();
    await window.getByLabel('AI Operating Mode').selectOption('cloud');

    await expect(sidebar.getByText(/Mode: CLOUD/i)).toBeVisible();
    await sidebar.getByRole('button', { name: 'Summarize Page' }).click();
    await expect(sidebar.getByText('Blocked (Cloud Authorization Required)')).toBeVisible({
      timeout: 15000
    });
  } finally {
    await electronApp.close();
  }
});
