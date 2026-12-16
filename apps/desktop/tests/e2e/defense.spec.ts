import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test, expect, _electron as electron } from '@playwright/test';

let testServer: http.Server;
let baseUrl = '';
let tempUserData = '';

test.beforeAll(async () => {
  tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'octa-e2e-defense-'));

  testServer = http.createServer((req, res) => {
    if (req.url?.startsWith('/hardened')) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'",
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'geolocation=()'
      });
      res.end('<!doctype html><html><head><title>Hardened Endpoint</title></head><body><h1>Hardened</h1></body></html>');
      return;
    }

    if (req.url?.startsWith('/smuggle')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><title>HTML Smuggling Probe</title></head>
  <body>
    <a id="smuggle-link" download="payload.bat" href="data:text/plain,whoami">Smuggle</a>
    <script>
      setTimeout(() => document.getElementById('smuggle-link').click(), 120);
    </script>
  </body>
</html>`);
      return;
    }

    if (req.url?.startsWith('/safe-file')) {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'attachment; filename="octa-verified.txt"'
      });
      res.end('octa-safe-bytes');
      return;
    }

    if (req.url?.startsWith('/safe-download')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><title>Safe Download Probe</title></head>
  <body>
    <a id="safe-link" href="${baseUrl}/safe-file">Download Text</a>
    <script>
      setTimeout(() => document.getElementById('safe-link').click(), 120);
    </script>
  </body>
</html>`);
      return;
    }

    if (req.url?.startsWith('/spoof')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><title>Link Spoof Probe</title></head>
  <body>
    <a id="spoof-link" href="https://trusted.example.com" onclick="event.preventDefault(); window.location.href='${baseUrl}/actual-target'">Bank Login</a>
    <script>
      setTimeout(() => document.getElementById('spoof-link').click(), 120);
    </script>
  </body>
</html>`);
      return;
    }

    if (req.url?.startsWith('/actual-target')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Actual Destination</title></head><body><h1>Actual</h1></body></html>');
      return;
    }

    // Default /track route triggers a cryptominer fetch without security headers
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
<html>
  <head><title>Track & Miner Probe</title></head>
  <body>
    <h1>Track & Miner Probe</h1>
    <script>
      fetch('https://coinhive.com/lib/coinhive.min.js').catch(() => {});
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

test('Blue-Team Defense vs Pen-Test QA: param stripping, cryptominer block, header audit, HTML smuggling cancel, and link spoof protection', async () => {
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

    // 1. Tracking Parameter Stripping + Cryptominer blocking
    await addressInput.fill(`${baseUrl}/track?id=77&utm_source=ads&fbclid=123`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Track & Miner Probe/i })).toBeVisible({
      timeout: 15000
    });
    await expect(addressInput).toHaveValue(`${baseUrl}/track?id=77`, { timeout: 5000 });

    // 2. Hardened endpoint security header audit
    await addressInput.fill(`${baseUrl}/hardened`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Hardened Endpoint/i })).toBeVisible({
      timeout: 15000
    });

    await window.getByTitle('Open Privacy Inspector').click();
    await expect(window.getByText('HTTP Security Headers Audit')).toBeVisible({ timeout: 10000 });
    await expect(window.getByText('Content-Security-Policy')).toBeVisible();
    await expect(window.getByText('Present').first()).toBeVisible();

    // 3. HTML Smuggling defense cancels script-triggered .bat payload
    await addressInput.fill(`${baseUrl}/smuggle`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /HTML Smuggling Probe/i })).toBeVisible({
      timeout: 15000
    });

    // Verify Downloads UI quarantined/cancelled the smuggled .bat file
    await window.getByRole('button', { name: 'Downloads' }).click();
    await expect(window.getByText('payload.bat', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(window.getByText('high-risk', { exact: true }).first()).toBeVisible();
    await expect(window.getByText('cancelled', { exact: true }).first()).toBeVisible();

    // Verify Privacy Inspector logs cryptominer block, stripped params, and HTML smuggling block
    await window.getByTitle('Open Privacy Inspector').click();
    await expect(window.getByText('Active Security Defense Alerts', { exact: false })).toBeVisible({
      timeout: 10000
    });
    await expect(window.getByText(/Blocked Downloads: 1/i)).toBeVisible();
    await expect(window.getByText(/\[html-smuggling\] payload\.bat/i).first()).toBeVisible();
    await expect(window.getByText(/\[cryptominer\] coinhive\.com/i).first()).toBeVisible();
    await expect(window.getByText('HTTP Security Headers Audit')).toBeVisible();

    // 4. Link Spoof defense: address bar reflects true navigated destination, never spoofed href
    await addressInput.fill(`${baseUrl}/spoof`);
    await addressInput.press('Enter');
    await expect(window.getByRole('tab', { name: /Actual Destination/i })).toBeVisible({
      timeout: 15000
    });
    await expect(addressInput).toHaveValue(`${baseUrl}/actual-target`);

    // 5. Completed safe download computes SHA-256 and supports scoped file deletion
    await addressInput.fill(`${baseUrl}/safe-download`);
    await addressInput.press('Enter');
    await window.getByRole('button', { name: 'Downloads' }).click();
    await expect(window.getByText('octa-verified.txt', { exact: true })).toBeVisible({
      timeout: 15000
    });
    await expect(window.getByText(/SHA-256:\s*[a-f0-9]{64}/i)).toBeVisible({ timeout: 10000 });
    await window.getByRole('button', { name: 'Delete' }).first().click();
    await expect(window.getByText('octa-verified.txt', { exact: true })).toHaveCount(0);

    // 6. Transport & WebRTC hardening settings persist cleanly
    await addressInput.fill('octa://settings');
    await addressInput.press('Enter');
    await expect(window.getByText('HTTPS-Only Mode')).toBeVisible({ timeout: 10000 });
    await expect(window.getByText('WebRTC IP Leak Lock')).toBeVisible();
    await window.getByLabel('DNS-over-HTTPS provider').selectOption('quad9');
    await expect(window.getByLabel('DNS-over-HTTPS provider')).toHaveValue('quad9');
  } finally {
    await electronApp.close();
  }
});
