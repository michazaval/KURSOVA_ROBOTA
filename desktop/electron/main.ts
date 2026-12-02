import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import {
  createSecureWebPreferences,
  isAllowedLocalApiPath,
  isAllowedNavigationUrl,
  isSafeExternalUrl,
  parseSafePort,
} from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isSmokeTest = process.argv.includes('--forge-smoke-test');

// Per-launch loopback auth token for Claude's Java desktop-api (PR #6 CONTRACT.md: >= 32 chars)
const envToken = process.env.FORGE_API_TOKEN?.trim();
const localApiToken =
  envToken && envToken.length >= 32 ? envToken : crypto.randomBytes(24).toString('hex');
const localApiPort = parseSafePort(process.env.FORGE_API_PORT, 18742);
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const MAX_LOCAL_RESPONSE_BYTES = 16 * 1024 * 1024;

async function readTextCapped(res: Response, maxBytes: number): Promise<string | null> {
  const contentLength = Number(res.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return null;
  }
  if (!res.body) {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) return null;
    return new TextDecoder('utf-8').decode(buf);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(merged);
}

function createMainWindow(): BrowserWindow {
  const devServerUrl = process.env.FORGE_RENDERER_URL;
  const distIndexPath = path.join(__dirname, '../../dist/index.html');
  const allowedFileUrl = pathToFileURL(distIndexPath).href;

  const win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#08080A',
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
          'JSON.stringify({ title: document.title, hasBridge: typeof window.forgeBridge === "object", hasApiProxy: typeof window.forgeBridge?.localApiRequest === "function", hasRootMounted: Boolean(document.getElementById("root")?.firstElementChild) })',
        )) as string;
        const parsed = JSON.parse(result) as {
          hasBridge?: boolean;
          hasApiProxy?: boolean;
          hasRootMounted?: boolean;
        };
        if (!parsed.hasBridge || !parsed.hasApiProxy || !parsed.hasRootMounted) {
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
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  /**
   * Narrow IPC proxy to Claude's local Java desktop-api (PR #6 CONTRACT.md):
   * - Offline-only loopback 127.0.0.1, zero external network calls (PRD v1.2)
   * - Attaches per-launch X-Forge-Token (>=32 chars) + explicit Content-Length
   */
  ipcMain.handle(
    'forge:local-api-request',
    async (
      _event,
      req: { method?: unknown; path?: unknown; body?: unknown },
    ): Promise<{ ok: boolean; status: number; bodyText: string; contentType: string | null }> => {
      const method = typeof req?.method === 'string' ? req.method.toUpperCase() : 'GET';
      const apiPath = typeof req?.path === 'string' ? req.path : '';
      if (!ALLOWED_METHODS.has(method) || !isAllowedLocalApiPath(apiPath)) {
        return {
          ok: false,
          status: 400,
          bodyText: '{"code":"validation"}',
          contentType: 'application/json',
        };
      }

      const allowBody = method !== 'GET' && method !== 'DELETE';
      let bodyStr: string | undefined;
      if (allowBody && req?.body !== undefined && req?.body !== null) {
        try {
          bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
        } catch {
          return {
            ok: false,
            status: 400,
            bodyText: '{"code":"validation"}',
            contentType: 'application/json',
          };
        }
      }

      if (bodyStr && Buffer.byteLength(bodyStr, 'utf8') > MAX_LOCAL_RESPONSE_BYTES) {
        return {
          ok: false,
          status: 413,
          bodyText: '{"code":"payload-too-large"}',
          contentType: 'application/json',
        };
      }

      const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Forge-Token': localApiToken,
      };
      if (bodyStr !== undefined) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = String(Buffer.byteLength(bodyStr, 'utf8'));
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch(`http://127.0.0.1:${localApiPort}${apiPath}`, {
          method,
          headers,
          body: bodyStr,
          redirect: 'manual',
          signal: controller.signal,
        });
        const text = await readTextCapped(res, MAX_LOCAL_RESPONSE_BYTES);
        if (text === null) {
          return {
            ok: false,
            status: 413,
            bodyText: '{"code":"response-too-large"}',
            contentType: 'application/json',
          };
        }
        return {
          ok: res.ok,
          status: res.status,
          bodyText: text,
          contentType: res.headers.get('content-type'),
        };
      } catch {
        return { ok: false, status: 0, bodyText: '', contentType: null };
      } finally {
        clearTimeout(timeout);
      }
    },
  );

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
