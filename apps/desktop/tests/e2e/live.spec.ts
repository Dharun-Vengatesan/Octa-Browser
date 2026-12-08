import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let testServer: http.Server;
let baseUrl = '';
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-live-'));

  testServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><head><title>Cryo Cooling Lab</title></head><body><main><h1>Cryo Cooling</h1><p>Cryogenic cooling stabilizes superconducting sensors at 4.2 Kelvin.</p></main></body></html>'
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

test('OCTA Live continuous chat: qwen2.5:1.5b status, multi-turn follow-up, clear, and delete', async () => {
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
    await addressInput.fill(`${baseUrl}/cryo`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Cryo Cooling Lab/i })).toBeVisible({
      timeout: 15000
    });

    await window.getByRole('button', { name: 'Toggle AI Assistant' }).click();
    const sidebar = window.getByLabel('OCTA AI Assistant Sidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByText('Model: qwen2.5:1.5b')).toBeVisible();

    // Select active tab explicitly
    await sidebar.getByRole('checkbox', { name: /Cryo Cooling Lab/i }).check();

    // Turn 1
    const chatInput = sidebar.getByLabel('Ask AI Assistant');
    await chatInput.fill('OCTA, explain this webpage.');
    await sidebar.getByRole('button', { name: 'Send to AI Assistant' }).click();

    await expect(sidebar.getByText(/4\.2 Kelvin/i).first()).toBeVisible({ timeout: 15000 });

    // Turn 2 follow-up
    await chatInput.fill('Explain Kelvin temperature more simply.');
    await sidebar.getByRole('button', { name: 'Send to AI Assistant' }).click();

    await expect(
      sidebar.getByText('Explain Kelvin temperature more simply.')
    ).toBeVisible({ timeout: 15000 });
    await expect(sidebar.getByLabel('Conversation history selector')).toContainText('(4)');

    // Clear conversation messages
    await sidebar.getByLabel('Clear conversation').click();
    await expect(sidebar.getByText('Explain Kelvin temperature more simply.')).toHaveCount(0);

    // Delete conversation
    await sidebar.getByLabel('Delete conversation').click();
    await expect(sidebar.getByLabel('Conversation history selector')).toContainText(
      'New Conversation'
    );
  } finally {
    await electronApp.close();
  }
});
