import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, session, shell, type IpcMainInvokeEvent } from 'electron';
import {
  isAllowedApiPath,
  isDeadOrConnectionError,
  resolveLaunch,
  sanitizeJavaLogText,
  START_TIMEOUT_MS,
  startJavaApi,
  type ApiRequest,
  type JavaApi,
} from './javaApi.js';
import {
  createSecureWebPreferences,
  isAllowedLocalApiPath,
  isAllowedLoopbackDevUrl,
  isAllowedNavigationUrl,
  isSafeExternalUrl,
} from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isSmokeTest = process.argv.includes('--forge-smoke-test');
// With --forge-smoke-java the smoke test also starts the Java API and checks the bridge end to end.
const smokeWithJava = process.argv.includes('--forge-smoke-java');

const rawDevUrl = process.env.FORGE_RENDERER_URL;
const devServerUrl = !app.isPackaged && isAllowedLoopbackDevUrl(rawDevUrl) ? rawDevUrl : undefined;
const distIndexPath = path.join(__dirname, '../../dist/index.html');
const allowedFileUrl = pathToFileURL(distIndexPath).href;

function isTrustedIpcSender({ senderFrame }: IpcMainInvokeEvent): boolean {
  return senderFrame !== null && senderFrame.parent === null
    && isAllowedNavigationUrl(senderFrame.url, allowedFileUrl, devServerUrl);
}

let javaApi: JavaApi | undefined;
let javaStartError: string | null = null;
let javaStartPromise: Promise<void> | null = null;

function resolveDataDir(): string {
  return process.env.FORGE_DATA_DIR ?? path.join(app.getPath('userData'), 'data');
}

function resolveJavaLogPath(): string {
  return path.join(resolveDataDir(), 'logs', 'desktop-api.log');
}

async function ensureJavaApiStarted(): Promise<void> {
  if (javaApi) return;
  if (javaStartPromise) return javaStartPromise;
  javaStartPromise = (async () => {
    try {
      const dataDir = resolveDataDir();
      const logPath = resolveJavaLogPath();
      const launched = await startJavaApi(
        resolveLaunch({
          appDir: path.dirname(app.getPath('exe')),
          dataDir,
          env: process.env,
          platform: process.platform,
          packaged: app.isPackaged,
        }),
        START_TIMEOUT_MS,
        (code) => {
          // Clear stale reference on unexpected exit so in-app Retry can respawn Java (P1-2)
          if (javaApi === launched) {
            javaApi = undefined;
            javaStartError = `Локальний сервіс несподівано завершився (код ${code ?? 'unknown'}).`;
          }
        },
        logPath,
      );
      javaApi = launched;
      javaStartError = null;
    } catch (err) {
      javaApi = undefined;
      javaStartError = sanitizeJavaLogText(err instanceof Error ? err.message : String(err));
    }
  })();
  try {
    await javaStartPromise;
  } finally {
    javaStartPromise = null;
  }
}

function createMainWindow(): BrowserWindow {
  // No default File/Edit/View/Window menu bar on Windows/Linux: the app has its own controls.
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#14161B',
    title: 'FORGE — Конфігуратор ПК',
    show: !isSmokeTest,
    webPreferences: createSecureWebPreferences(path.join(__dirname, 'preload.cjs')),
  });

  if (!isSmokeTest) {
    win.once('ready-to-show', () => {
      win.show();
    });
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigationUrl(url, allowedFileUrl, devServerUrl)) {
      event.preventDefault();
    }
  });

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
        await new Promise((r) => setTimeout(r, 350));
        const result = (await win.webContents.executeJavaScript(
          `(async () => {
            const out = {
              title: document.title,
              hasBridge: typeof window.forgeBridge === "object",
              hasApiProxy: typeof window.forgeBridge?.apiRequest === "function",
              hasRootMounted: Boolean(document.getElementById("root")?.firstElementChild)
            };
            ${
              smokeWithJava
                ? `const r = await window.forgeBridge.apiRequest({ method: "GET", path: "/api/v1/health" });
            out.apiStatus = r.status; out.apiService = JSON.parse(r.body).service;`
                : ''
            }
            return JSON.stringify(out);
          })()`,
        )) as string;
        const parsed = JSON.parse(result) as {
          hasBridge?: boolean;
          hasApiProxy?: boolean;
          hasRootMounted?: boolean;
          apiStatus?: number;
        };
        if (
          !parsed.hasBridge ||
          !parsed.hasApiProxy ||
          !parsed.hasRootMounted ||
          (smokeWithJava && parsed.apiStatus !== 200)
        ) {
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

  // Start local Java desktop-api: non-blocking in interactive mode so Obsidian connecting screen shows immediately (P2-3)
  if (smokeWithJava) {
    await ensureJavaApiStarted();
    if (!javaApi) {
      console.error(`FORGE_ELECTRON_SMOKE_FAIL java_start_error=${javaStartError ?? 'unknown'}`);
      app.exit(1);
      return;
    }
  } else if (!isSmokeTest) {
    void ensureJavaApiStarted();
  }

  /**
   * Narrow IPC proxy to Claude's local Java desktop-api (PR #6 & PR #21):
   * - Offline-only loopback 127.0.0.1, zero external network calls (PRD v1.2)
   * - Strict route & method allowlist (blocks /api/v1/network* and unlisted routes; allows FR02 catalog CRUD/import/export)
   * - If Java failed to start, returns 503 so Obsidian renders its honest in-app error screen
   *   and retries Java startup on subsequent `/api/v1/health` retry requests.
   */
  ipcMain.handle('forge:api-request', async (event, req: ApiRequest) => {
    if (!isTrustedIpcSender(event)) {
      return { status: 403, contentType: 'application/json', body: '{"code":"bridge-forbidden-sender"}' };
    }
    if (!req || typeof req !== 'object') {
      return { status: 400, contentType: 'application/json', body: '{"code":"bridge-rejected"}' };
    }
    const method = String(req.method ?? 'GET').toUpperCase();
    const apiPath = typeof req.path === 'string' ? req.path : '';
    if (!isAllowedApiPath(apiPath) || !isAllowedLocalApiPath(apiPath, method)) {
      return { status: 400, contentType: 'application/json', body: '{"code":"bridge-rejected"}' };
    }

    const isHealthProbe = method === 'GET' && apiPath === '/api/v1/health';

    // Allow in-app "Спробувати ще раз" and renderer reloads to wait for or retry starting Java
    if (!javaApi && isHealthProbe && (!isSmokeTest || smokeWithJava)) {
      await ensureJavaApiStarted();
    }

    if (!javaApi) {
      return {
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'java-unavailable',
          detail: javaStartError ?? 'Локальний сервіс FORGE не запущено.',
          logPath: resolveJavaLogPath(),
        }),
      };
    }

    const forwardRequest = () =>
      javaApi!.request({
        method,
        path: apiPath,
        body: typeof req.body === 'string' ? req.body : undefined,
        contentType: typeof req.contentType === 'string' ? req.contentType : undefined,
      });

    try {
      return await forwardRequest();
    } catch (err) {
      // On reload/health probe, only stop & respawn if the Java process is actually dead or refused connection.
      // Never kill a live, slow-responding process on timeout.
      if (isHealthProbe && (!isSmokeTest || smokeWithJava)) {
        if (!isDeadOrConnectionError(err, javaApi)) {
          return {
            status: 504,
            contentType: 'application/json',
            body: JSON.stringify({
              code: 'bridge-timeout',
              detail: 'Локальний сервіс ще відповідає — спробуйте ще раз за кілька секунд.',
              logPath: resolveJavaLogPath(),
            }),
          };
        }
        const stale = javaApi;
        javaApi = undefined;
        try {
          stale?.stop();
        } catch {
          // Ignore stop errors on dead child
        }
        await ensureJavaApiStarted();
        if (javaApi) {
          try {
            return await forwardRequest();
          } catch (retryErr) {
            return {
              status: 502,
              contentType: 'application/json',
              body: JSON.stringify({
                code: 'bridge-error',
                detail: sanitizeJavaLogText(retryErr instanceof Error ? retryErr.message : String(retryErr)),
                logPath: resolveJavaLogPath(),
              }),
            };
          }
        }
        return {
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 'java-unavailable',
            detail: javaStartError ?? sanitizeJavaLogText(err instanceof Error ? err.message : String(err)),
            logPath: resolveJavaLogPath(),
          }),
        };
      }
      return {
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'bridge-error',
          detail: sanitizeJavaLogText(err instanceof Error ? err.message : String(err)),
          logPath: resolveJavaLogPath(),
        }),
      };
    }
  });

  ipcMain.handle('forge:open-external-url', async (event, rawUrl: unknown) => {
    if (!isTrustedIpcSender(event)) {
      return { ok: false, reason: 'FORBIDDEN_SENDER' };
    }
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
  javaApi = undefined;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
