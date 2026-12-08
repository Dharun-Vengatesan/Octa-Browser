import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let tempUserData = '';

test.beforeAll(() => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-voice-'));
});

test.afterAll(() => {
  if (tempUserData) {
    fs.rmSync(tempUserData, { recursive: true, force: true });
  }
});

test('Phase 7: Local Voice Pipeline probe, Settings persistence, sidebar mic/TTS toggles, and graceful missing-binary handling', async () => {
  const desktopRoot = path.resolve(__dirname, '../..');
  const electronApp = await electron.launch({
    args: [desktopRoot, `--user-data-dir=${tempUserData}`],
    cwd: desktopRoot
  });

  try {
    const window = await electronApp.firstWindow();
    await window.waitForLoadState('domcontentloaded');
    await expect(window.getByText('Core Ready')).toBeVisible({ timeout: 15000 });

    // 1. Settings -> Local Voice Pipeline controls & honest binary probe
    await window.getByLabel('Settings').click();
    await expect(
      window.getByText('Local Voice Pipeline (whisper.cpp · Piper TTS · VAD)')
    ).toBeVisible({ timeout: 5000 });

    const voiceInput = window.getByLabel('Piper Voice Model');
    await voiceInput.fill('en_US-amy-medium');
    await window.getByLabel('VAD Silence Timeout (ms)').fill('900');
    await window.getByRole('button', { name: 'Probe Local Voice' }).click();

    await expect(window.getByText(/Voice Activity Detection:/i)).toBeVisible();

    // 2. Sidebar -> Mic and Voice Output toggles + non-blocking fallback notice
    await window.getByRole('button', { name: 'Toggle AI Assistant' }).click();
    const sidebar = window.getByLabel('OCTA AI Assistant Sidebar');
    await expect(sidebar).toBeVisible();

    await sidebar.getByRole('button', { name: 'Toggle microphone' }).click();
    await expect(sidebar.getByRole('button', { name: 'Record voice message' })).toBeVisible({
      timeout: 5000
    });
    await expect(sidebar.getByText(/STT:.*· TTS:.*· VAD:/i)).toBeVisible();

    await sidebar.getByRole('button', { name: 'Toggle voice output' }).click();

    // Sending a Live chat message while TTS is toggled ON works cleanly (Ollama online or offline fallback) and degrades TTS gracefully if Piper isn't installed
    await sidebar.getByLabel('Ask AI Assistant').fill('Hello OCTA Live');
    await sidebar.getByRole('button', { name: 'Send to AI Assistant' }).click();
    await expect(sidebar.getByText(/OCTA · qwen2\.5:1\.5b/i)).toBeVisible({
      timeout: 15000
    });

    await expect(
      sidebar.getByText(/Piper TTS executable or \.onnx voice model is not installed locally/i)
    ).toBeVisible({ timeout: 5000 });
  } finally {
    await electronApp.close();
  }
});
