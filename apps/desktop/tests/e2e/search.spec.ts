import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let tempUserData = '';

test.beforeAll(() => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-search-'));
});

test.afterAll(() => {
  if (tempUserData) {
    fs.rmSync(tempUserData, { recursive: true, force: true });
  }
});

test('Phase 3 AI Search: Offline Mode disclosure, Local Mode search pipeline, and search history controls', async () => {
  const desktopRoot = path.resolve(__dirname, '../..');
  const electronApp = await electron.launch({
    args: [desktopRoot, `--user-data-dir=${tempUserData}`],
    cwd: desktopRoot
  });

  try {
    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    // Wait for ai-core FastAPI subprocess
    await expect(window.getByText('Core Ready')).toBeVisible({ timeout: 15000 });

    // 1. Switch to Offline Mode in Settings and verify AI Search discloses offline restriction
    await window.getByLabel('Settings').click();
    await window.getByLabel('AI Operating Mode').selectOption('offline');

    await window.getByLabel('Home').click();
    const homeSearch = window.getByLabel('Home search or URL');
    await homeSearch.fill('What is OCTA privacy model?');
    await window.getByRole('button', { name: 'Research', exact: true }).click();

    await expect(window.getByText('Evidence-Grounded Synthesis')).toBeVisible({ timeout: 15000 });
    await expect(window.getByText('Disabled (Offline Mode)').first()).toBeVisible();
    await expect(window.getByText(/Offline Mode\. Fresh internet search/i).first()).toBeVisible();

    // 2. Switch back to Local Mode and run an AI Search query
    await window.getByLabel('Settings').click();
    await window.getByLabel('AI Operating Mode').selectOption('local');

    await window.getByRole('button', { name: 'AI Search', exact: true }).click();
    const aiInput = window.getByLabel('AI Search query');
    await aiInput.fill('Ollama local inference privacy');
    await window.locator('form').getByRole('button', { name: 'AI Search', exact: true }).click();

    await expect(window.getByText(/Retrieved Sources \(\d+\)/)).toBeVisible({ timeout: 20000 });
    await expect(window.getByText('Source-Grounded').first()).toBeVisible();

    // 3. Verify search history chip appears on Home and can be cleared
    await window.getByLabel('Home').click();
    await expect(window.getByText('Recent searches:')).toBeVisible();
    await expect(
      window.getByRole('button', { name: 'Ollama local inference privacy' })
    ).toBeVisible();

    await window.getByLabel('Clear search history').click();
    await expect(
      window.getByRole('button', { name: 'Ollama local inference privacy' })
    ).toHaveCount(0);

    // 4. Disable Save Local Search History and verify new search is not saved
    await window.getByLabel('Settings').click();
    const searchHistToggle = window.getByLabel(/Save Local Search History/i);
    await searchHistToggle.uncheck();
    await expect(searchHistToggle).not.toBeChecked();

    await window.getByRole('button', { name: 'AI Search', exact: true }).click();
    await window.getByLabel('AI Search query').fill('unrecorded search topic');
    await window.locator('form').getByRole('button', { name: 'AI Search', exact: true }).click();
    await expect(window.getByText(/Retrieved Sources \(\d+\)/)).toBeVisible({ timeout: 20000 });

    await window.getByLabel('Home').click();
    await expect(window.getByRole('button', { name: 'unrecorded search topic' })).toHaveCount(0);
  } finally {
    await electronApp.close();
  }
});
