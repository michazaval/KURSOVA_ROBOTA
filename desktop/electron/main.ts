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
const MAX_REMOTE_HEALTH_BYTES = 256 * 1024;
const MAX_COPILOT_RESPONSE_BYTES = 2 * 1024 * 1024;

function isAllowedRemoteOriginUrl(targetUrl: string): boolean {
  if (isSafeExternalUrl(targetUrl)) return true;
  if (process.env.FORGE_ALLOW_LOCAL_REMOTE_MOCK === '1') {
    try {
      const u = new URL(targetUrl);
      return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
    } catch {
      return false;
    }
  }
  return false;
}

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

  ipcMain.handle('forge:get-remote-server-url', () => {
    return process.env.FORGE_REMOTE_SERVER_URL ?? 'https://api.zalupagriz.dev';
  });

  /**
   * PRD v1.1 FR12a/FR12c CORS-free remote /api/v1/health probe executed in main process
   * with redirect: 'manual', no-store cache, 256 KB cap, and 3s timeout.
   */
  ipcMain.handle(
    'forge:probe-remote-health',
    async (): Promise<{
      reachable: boolean;
      status: number;
      contentType: string | null;
      bodyText: string;
      isRedirect: boolean;
    }> => {
      const origin = (process.env.FORGE_REMOTE_SERVER_URL ?? 'https://api.zalupagriz.dev')
        .trim()
        .replace(/\/+$/, '');
      const url = `${origin}/api/v1/health?_t=${Date.now()}`;
      if (!isAllowedRemoteOriginUrl(url)) {
        return { reachable: false, status: 0, contentType: null, bodyText: '', isRedirect: false };
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch(url, {
          method: 'GET',
          redirect: 'manual',
          cache: 'no-store',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        const isRedirect = res.status >= 300 && res.status < 400;
        const bodyText = isRedirect ? '' : ((await readTextCapped(res, MAX_REMOTE_HEALTH_BYTES)) ?? '');
        return {
          reachable: true,
          status: res.status,
          contentType: res.headers.get('content-type'),
          bodyText,
          isRedirect,
        };
      } catch {
        return { reachable: false, status: 0, contentType: null, bodyText: '', isRedirect: false };
      } finally {
        clearTimeout(timeout);
      }
    },
  );

  /**
   * Narrow CORS-free IPC proxy to remote FORGE Copilot (/api/v1/assistant/chat).
   */
  ipcMain.handle(
    'forge:copilot-chat',
    async (
      _event,
      payload: { prompt?: unknown; slots?: unknown },
    ): Promise<{ ok: boolean; status: number; bodyText: string }> => {
      const origin = (process.env.FORGE_REMOTE_SERVER_URL ?? 'https://api.zalupagriz.dev')
        .trim()
        .replace(/\/+$/, '');
      const url = `${origin}/api/v1/assistant/chat`;
      if (!isAllowedRemoteOriginUrl(url) || typeof payload?.prompt !== 'string') {
        return { ok: false, status: 400, bodyText: '' };
      }
      const bodyStr = JSON.stringify({ prompt: payload.prompt.slice(0, 4000), slots: payload.slots ?? {} });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'Content-Length': String(Buffer.byteLength(bodyStr, 'utf8')),
          },
          body: bodyStr,
          redirect: 'manual',
          signal: controller.signal,
        });
        const text = (await readTextCapped(res, MAX_COPILOT_RESPONSE_BYTES)) ?? '';
        return { ok: res.ok, status: res.status, bodyText: text };
      } catch {
        return { ok: false, status: 0, bodyText: '' };
      } finally {
        clearTimeout(timeout);
      }
    },
  );

  /**
   * Narrow IPC proxy to Claude's local Java desktop-api (PR #6 CONTRACT.md):
   * - Loopback 127.0.0.1 only, no CORS needed in renderer
   * - Attaches per-launch X-Forge-Token + explicit Content-Length (required by Java API)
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
        return { ok: false, status: 400, bodyText: '{"code":"validation"}', contentType: 'application/json' };
      }

      const allowBody = method !== 'GET' && method !== 'DELETE';
      let bodyStr: string | undefined;
      if (allowBody && req?.body !== undefined && req?.body !== null) {
        try {
          bodyStr = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
        } catch {
          return { ok: false, status: 400, bodyText: '{"code":"validation"}', contentType: 'application/json' };
        }
      }

      if (bodyStr && Buffer.byteLength(bodyStr, 'utf8') > MAX_LOCAL_RESPONSE_BYTES) {
        return { ok: false, status: 413, bodyText: '{"code":"payload-too-large"}', contentType: 'application/json' };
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
          return { ok: false, status: 413, bodyText: '{"code":"response-too-large"}', contentType: 'application/json' };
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
