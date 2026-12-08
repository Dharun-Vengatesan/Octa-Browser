import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { AICoreManager } from './ai/AICoreManager';
import { AutopilotRunner } from './browser/AutopilotRunner';
import { BrowserActionService } from './browser/BrowserActionService';
import { TabManager } from './browser/TabManager';
import { registerIpcHandlers } from './ipc/registerHandlers';
import { PrivacyGuard } from './privacy/PrivacyGuard';
import { ScheduledTaskManager } from './research/ScheduledTaskManager';
import { LocalDatabase } from './storage/LocalDatabase';

let mainWindow: BrowserWindow | null = null;
let tabManager: TabManager | null = null;
let db: LocalDatabase | null = null;
let aiCore: AICoreManager | null = null;
let scheduler: ScheduledTaskManager | null = null;

function resolveRepoRoot(): string {
  // dist-electron/main.cjs lives under apps/desktop/dist-electron
  return path.resolve(__dirname, '..', '..', '..');
}

function createMainWindow(): BrowserWindow {
  const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
  const preloadPath = path.join(__dirname, 'preload.cjs');

  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 920,
    minHeight: 620,
    show: false,
    frame: false,
    title: 'OCTA Browser',
    backgroundColor: '#090D16',
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      experimentalFeatures: false
    }
  });

  // Security: shell UI window must never navigate to arbitrary external pages or spawn popups.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    const isAllowed = devUrl ? targetUrl.startsWith(devUrl) : targetUrl.startsWith('file://');
    if (!isAllowed) {
      event.preventDefault();
    }
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('maximize', () => tabManager?.emitState());
  win.on('unmaximize', () => tabManager?.emitState());

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
    win.loadFile(indexHtml);
  }

  return win;
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
    db = new LocalDatabase(app.getPath('userData'));
    const settings = db.getSettings();

    aiCore = new AICoreManager(resolveRepoRoot());
    void aiCore.start(settings.aiMode, settings.ollamaEndpoint);

    mainWindow = createMainWindow();

    const privacyGuard = new PrivacyGuard({
      initialSettings: settings,
      isDev,
      db,
      mainWindow,
      getTabInfoForWebContents: (wcId) => tabManager?.getTabInfoForWebContents(wcId) ?? null,
      getActiveTabUrl: () => tabManager?.getActiveTabUrl() ?? null
    });

    tabManager = new TabManager(mainWindow, privacyGuard.webSession, db);
    const browserActions = new BrowserActionService(tabManager, db);
    const autopilot = new AutopilotRunner({
      mainWindow,
      tabManager,
      browserActions,
      aiCore,
      db
    });
    scheduler = new ScheduledTaskManager({
      mainWindow,
      db,
      aiCore
    });
    scheduler.start();

    registerIpcHandlers({
      mainWindow,
      tabManager,
      browserActions,
      autopilot,
      scheduler,
      db,
      privacyGuard,
      aiCore
    });
  });

  app.on('before-quit', () => {
    scheduler?.stop();
    tabManager?.disposeAll();
    aiCore?.stop();
    db?.close();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
