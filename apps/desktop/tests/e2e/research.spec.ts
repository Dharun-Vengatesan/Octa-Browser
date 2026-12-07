import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let testServer: http.Server;
let baseUrl = '';
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-research-'));

  testServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.url === '/source-local') {
      res.end(
        '<!doctype html><html><head><title>Local Inference Guide</title></head><body><main><p>Local AI inference keeps user prompts on 127.0.0.1 for strong privacy.</p></main></body></html>'
      );
      return;
    }
    if (req.url === '/source-cloud') {
      res.end(
        '<!doctype html><html><head><title>Cloud Gateway Notes</title></head><body><main><p>Cloud inference requires explicit user authorization before sending data over HTTPS.</p></main></body></html>'
      );
      return;
    }
    res.end(
      '<!doctype html><html><head><title>Sensitive Payroll Sheet</title></head><body><main><p>PAYROLL_SECRET_SALARY_55555 must be excluded.</p></main></body></html>'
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

test('Phase 5 Private Research Workspace: session creation, source exclusion, multi-source comparison, export, and deletion', async () => {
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

    // Open 3 tabs
    await addressInput.fill(`${baseUrl}/source-local`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Local Inference Guide/i })).toBeVisible({
      timeout: 15000
    });

    await window.getByLabel('New Tab').click();
    await addressInput.fill(`${baseUrl}/source-cloud`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Cloud Gateway Notes/i })).toBeVisible({
      timeout: 15000
    });

    await window.getByLabel('New Tab').click();
    await addressInput.fill(`${baseUrl}/payroll`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Sensitive Payroll Sheet/i })).toBeVisible({
      timeout: 15000
    });

    // Open Private Research Workspace in a 4th tab
    await window.getByLabel('New Tab').click();
    await window.getByRole('button', { name: 'Research Workspace' }).click();
    await expect(window.getByRole('heading', { name: 'Research Sessions' })).toBeVisible();

    // Create a session
    await window.getByLabel('New research session title').fill('Local vs Cloud Research');
    await window.getByLabel('Create research session').click();
    await expect(
      window.getByRole('heading', { name: 'Local vs Cloud Research' })
    ).toBeVisible();

    // Import all 3 tabs explicitly
    await window.getByRole('checkbox', { name: 'Local Inference Guide' }).check();
    await window.getByRole('checkbox', { name: 'Cloud Gateway Notes' }).check();
    await window.getByRole('checkbox', { name: 'Sensitive Payroll Sheet' }).check();
    await window.getByRole('button', { name: 'Import Selected Tabs (3)' }).click();
    await expect(window.getByText('Session Sources (3)')).toBeVisible();

    // Exclude the sensitive page
    await window.getByLabel('Exclude Sensitive Payroll Sheet').click();
    await expect(window.getByText('EXCLUDED FROM AI')).toBeVisible();
    await expect(window.getByText(/2 of 3 source\(s\) included/)).toBeVisible();

    // Compare the 2 active sources
    await window.getByRole('button', { name: 'Compare Sources' }).click();
    await expect(window.getByText(/Sources processed \(2\)/)).toBeVisible({ timeout: 15000 });
    await expect(window.getByText('Organized Citations (2)')).toBeVisible();
    await expect(window.getByText('Shared Vocabulary & Themes')).toBeVisible();
    await expect(window.getByText(/PAYROLL_SECRET_SALARY_55555/)).toHaveCount(0);

    // Export Markdown preview
    await window.getByRole('button', { name: 'Preview Export' }).click();
    await expect(window.getByText(/Export Preview \(local-vs-cloud-research\.md\)/)).toBeVisible();

    // Delete the research session
    await window.getByLabel('Delete Local vs Cloud Research').click();
    await expect(window.getByText(/No research sessions yet\./)).toBeVisible();
  } finally {
    await electronApp.close();
  }
});
