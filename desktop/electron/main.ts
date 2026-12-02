import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import {
  isAllowedApiPath,
  resolveLaunch,
  startJavaApi,
  type ApiRequest,
  type JavaApi,
} from './javaApi.js';
import {
  createSecureWebPreferences,
  isAllowedNavigationUrl,
  isSafeExternalUrl,
} from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isSmokeTest = process.argv.includes('--forge-smoke-test');
// With --forge-smoke-java the smoke test also starts the Java API and checks the bridge end to end.
const smokeWithJava = process.argv.includes('--forge-smoke-java');
let javaApiReady: Promise<JavaApi> | undefined;
let javaApi: JavaApi | undefined;

function rendererLocation() {
  return {
    devServerUrl: process.env.FORGE_RENDERER_URL,
    allowedFileUrl: pathToFileURL(path.join(__dirname, '../../dist/index.html')).href,
  };
}

function createMainWindow(): BrowserWindow {
  const { devServerUrl, allowedFileUrl } = rendererLocation();
  const distIndexPath = path.join(__dirname, '../../dist/index.html');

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

  // NFR04: prevent top-level navigation outside packaged dist/index.html or configured dev origin
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigationUrl(url, allowedFileUrl, devServerUrl)) {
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
    void win.loadFile(distIndexPath);
  }

  if (isSmokeTest) {
    win.webContents.once('did-finish-load', async () => {
      try {
        // Give React a brief tick to hydrate #root before verifying mounted children
        await new Promise((r) => setTimeout(r, 350));
        const result = (await win.webContents.executeJavaScript(
          `(async () => {
            const out = { title: document.title, hasBridge: typeof window.forgeBridge === "object", hasRootMounted: Boolean(document.getElementById("root")?.firstElementChild) };
            ${smokeWithJava ? `const r = await window.forgeBridge.apiRequest({ method: "GET", path: "/api/v1/health" });
            out.apiStatus = r.status; out.apiService = JSON.parse(r.body).service;` : ''}
            return JSON.stringify(out);
          })()`,
        )) as string;
        const parsed = JSON.parse(result) as { hasBridge?: boolean; hasRootMounted?: boolean; apiStatus?: number };
        if (!parsed.hasBridge || !parsed.hasRootMounted || (smokeWithJava && parsed.apiStatus !== 200)) {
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

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  // The Java API (bundled JRE + jar in the portable build) holds all business logic and data.
  // The window opens immediately; API calls wait for the service, a failed start shows an error and quits.
  if (!isSmokeTest || smokeWithJava) {
    try {
      const dataDir = process.env.FORGE_DATA_DIR ?? path.join(app.getPath('userData'), 'data');
      const launch = resolveLaunch({
        appDir: path.dirname(app.getPath('exe')),
        dataDir,
        env: process.env,
        platform: process.platform,
        packaged: app.isPackaged,
      });
      javaApiReady = startJavaApi(launch, undefined, (code) => {
        dialog.showErrorBox('FORGE: Java-сервіс несподівано зупинився', `Код виходу: ${code}. Перезапустіть програму.`);
        app.quit();
      });
      javaApiReady
        .then((api) => {
          javaApi = api;
        })
        .catch((err: unknown) => {
          dialog.showErrorBox('FORGE: не вдалося запустити Java-сервіс', err instanceof Error ? err.message : String(err));
          app.quit();
        });
    } catch (err) {
      dialog.showErrorBox('FORGE: не вдалося запустити Java-сервіс', err instanceof Error ? err.message : String(err));
      app.quit();
      return;
    }
  }

  ipcMain.handle('forge:api-request', async (event, req: ApiRequest) => {
    const { devServerUrl, allowedFileUrl } = rendererLocation();
    const senderUrl = event.senderFrame?.url ?? '';
    if (!isAllowedNavigationUrl(senderUrl, allowedFileUrl, devServerUrl)) {
      return { status: 403, contentType: null, body: '{"code":"bridge-forbidden-sender"}' };
    }
    if (!javaApiReady || !req || typeof req !== 'object' || !isAllowedApiPath(req.path)) {
      return { status: 400, contentType: null, body: '{"code":"bridge-rejected"}' };
    }
    try {
      const api = javaApi ?? (await javaApiReady);
      return await api.request({
        method: String(req.method).toUpperCase(),
        path: req.path,
        body: typeof req.body === 'string' ? req.body : undefined,
        contentType: typeof req.contentType === 'string' ? req.contentType : undefined,
      });
    } catch (err) {
      return { status: 502, contentType: null, body: JSON.stringify({ code: 'bridge-error', detail: String(err) }) };
    }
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

app.on('before-quit', () => {
  javaApi?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
