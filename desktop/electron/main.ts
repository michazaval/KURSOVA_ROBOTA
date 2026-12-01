import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import {
  createSecureWebPreferences,
  isAllowedNavigationUrl,
  isSafeExternalUrl,
} from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isSmokeTest = process.argv.includes('--forge-smoke-test');

function createMainWindow(): BrowserWindow {
  const devServerUrl = process.env.FORGE_RENDERER_URL;
  const win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#09090B',
    title: 'FORGE — Конфігуратор ПК',
    show: !isSmokeTest,
    webPreferences: createSecureWebPreferences(path.join(__dirname, 'preload.cjs')),
  });

  if (!isSmokeTest) {
    win.once('ready-to-show', () => {
      win.show();
    });
  }

  // NFR04: deny arbitrary window.open; allow safe credential-free HTTPS URLs only via shell
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // NFR04: prevent top-level navigation outside app origin
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigationUrl(url, devServerUrl)) {
      event.preventDefault();
    }
  });

  // NFR04: block any <webview> attachment
  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  if (isSmokeTest) {
    win.webContents.once('did-finish-load', async () => {
      try {
        const result = (await win.webContents.executeJavaScript(
          'JSON.stringify({ title: document.title, hasBridge: typeof window.forgeBridge === "object", hasRoot: Boolean(document.getElementById("root")) })',
        )) as string;
        const parsed = JSON.parse(result) as { hasBridge?: boolean; hasRoot?: boolean };
        if (!parsed.hasBridge || !parsed.hasRoot) {
          console.error(`FORGE_ELECTRON_SMOKE_FAIL ${result}`);
          app.exit(1);
          return;
        }
        console.log(`FORGE_ELECTRON_SMOKE_OK ${result}`);
        app.exit(0);
      } catch (err) {
        console.error('FORGE_ELECTRON_SMOKE_FAIL', err);
        app.exit(1);
      }
    });
  }

  return win;
}

app.whenReady().then(() => {
  // NFR04: deny all unsolicited browser permissions (camera, geolocation, notifications, etc.)
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  ipcMain.handle('forge:get-api-base-url', () => {
    return process.env.FORGE_LOCAL_API_URL ?? 'http://127.0.0.1:18742/api/v1';
  });

  ipcMain.handle('forge:open-external-url', async (_event, rawUrl: unknown) => {
    if (typeof rawUrl !== 'string' || !isSafeExternalUrl(rawUrl)) {
      return { ok: false, reason: 'INVALID_OR_UNSAFE_URL' };
    }
    await shell.openExternal(rawUrl);
    return { ok: true };
  });

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
