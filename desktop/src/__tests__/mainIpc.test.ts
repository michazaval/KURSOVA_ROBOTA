import { pathToFileURL } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';

type SenderEvent = { senderFrame: { url: string; parent: object | null } | null };
type Handler = (event: SenderEvent, payload: unknown) => Promise<unknown>;

const electron = vi.hoisted(() => {
  const request = vi.fn().mockResolvedValue({ status: 200, contentType: null, body: '' });
  return {
    app: { isPackaged: true, whenReady: () => Promise.resolve(), on: vi.fn(), getPath: () => '/forge' },
    ipcMain: { handle: vi.fn<(channel: string, handler: Handler) => void>() },
    shell: { openExternal: vi.fn().mockResolvedValue(undefined) },
    loadFile: vi.fn<(path: string) => void>(),
    loadURL: vi.fn(),
    resolveLaunch: vi.fn(),
    request,
    startJavaApi: vi.fn().mockResolvedValue({ request }),
  };
});

vi.mock('electron', () => ({
  ...electron,
  session: { defaultSession: { setPermissionRequestHandler: vi.fn() } },
  Menu: { setApplicationMenu: vi.fn() },
  BrowserWindow: class {
    webContents = { setWindowOpenHandler: vi.fn(), on: vi.fn() };
    once = vi.fn();
    loadFile = electron.loadFile;
    loadURL = electron.loadURL;
  },
}));

vi.mock('../../electron/javaApi.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../electron/javaApi')>(),
  resolveLaunch: electron.resolveLaunch,
  startJavaApi: electron.startJavaApi,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.resetModules();
});

const healthRequest = { method: 'GET', path: '/api/v1/health' };
const externalUrl = 'https://example.com/product';
const event = (url: string, parent: object | null = null) => ({ senderFrame: { url, parent } });

async function handlers(packaged: boolean) {
  electron.app.isPackaged = packaged;
  vi.stubEnv('FORGE_RENDERER_URL', 'http://localhost:5173/');
  await import('../../electron/main');
  const registered = new Map(electron.ipcMain.handle.mock.calls);
  return {
    api: registered.get('forge:api-request')!,
    external: registered.get('forge:open-external-url')!,
  };
}

it('accepts both IPC channels from the packaged app page and rejects other frames before acting', async () => {
  const { api, external } = await handlers(true);
  const ownUrl = pathToFileURL(electron.loadFile.mock.calls[0][0]).href;

  for (const sender of [
    { senderFrame: null },
    event('https://example.com/'),
    event('http://localhost:5173/'),
    event(new URL('other.html', ownUrl).href),
    event(ownUrl, {}),
  ]) {
    expect(await api(sender, healthRequest)).toMatchObject({ status: 403 });
    expect(await external(sender, externalUrl)).toMatchObject({ ok: false });
  }
  expect(electron.resolveLaunch).toHaveBeenCalledWith(expect.objectContaining({ packaged: true }));
  expect(electron.request).not.toHaveBeenCalled();
  expect(electron.shell.openExternal).not.toHaveBeenCalled();

  expect(await api(event(ownUrl), healthRequest)).toMatchObject({ status: 200 });
  expect(await external(event(ownUrl), externalUrl)).toEqual({ ok: true });
});

it('accepts the configured loopback origin in development and rejects a different origin', async () => {
  const { api } = await handlers(false);
  expect(electron.loadURL).toHaveBeenCalledWith('http://localhost:5173/');
  expect(await api(event('http://localhost:5174/'), healthRequest)).toMatchObject({ status: 403 });
  expect(await api(event('http://localhost:5173/'), healthRequest)).toMatchObject({ status: 200 });
  expect(electron.resolveLaunch).toHaveBeenCalledWith(expect.objectContaining({ packaged: false }));
});

it('retries Java after a synchronous packaged launch validation failure', async () => {
  electron.resolveLaunch.mockImplementationOnce(() => { throw new Error('Missing bundled jar'); });
  const { api } = await handlers(true);
  const ownUrl = pathToFileURL(electron.loadFile.mock.calls[0][0]).href;
  expect(electron.startJavaApi).not.toHaveBeenCalled();
  expect(await api(event(ownUrl), healthRequest)).toMatchObject({ status: 200 });
  expect(electron.startJavaApi).toHaveBeenCalledOnce();
});

it('serves reloaded renderer frames against the running Java API without restarting or leaking tokens (#124)', async () => {
  const { api } = await handlers(false);
  const devUrl = 'http://localhost:5173/';

  // Initial load health probe
  const first = (await api(event(devUrl), healthRequest)) as { status: number; body: string };
  expect(first.status).toBe(200);
  expect(electron.startJavaApi).toHaveBeenCalledTimes(1);

  // Simulated Ctrl+R / location.reload(): new main-frame sender at same origin
  const reloaded = (await api(event(devUrl), healthRequest)) as { status: number; body: string };
  expect(reloaded.status).toBe(200);
  expect(electron.startJavaApi).toHaveBeenCalledTimes(1);
  expect(reloaded.body).not.toMatch(/FORGE_API_TOKEN|X-Forge-Token/i);
});

it('recovers from a stale/dead Java handle on reload health probe (#124)', async () => {
  const stop = vi.fn();
  electron.startJavaApi
    .mockResolvedValueOnce({
      request: vi.fn().mockRejectedValueOnce(new Error('fetch failed: ECONNREFUSED X-Forge-Token=secret123')),
      stop,
    })
    .mockResolvedValueOnce({ request: electron.request, stop: vi.fn() });

  const { api } = await handlers(false);
  const devUrl = 'http://localhost:5173/';

  // Health probe after reload detects dead handle, stops it, respawns Java, and succeeds
  const recovered = (await api(event(devUrl), healthRequest)) as { status: number; body: string };
  expect(recovered.status).toBe(200);
  expect(stop).toHaveBeenCalledOnce();
  expect(electron.startJavaApi).toHaveBeenCalledTimes(2);
});

it('does not kill or respawn a live but slow Java process on health timeout (#126 P2-2)', async () => {
  const stop = vi.fn();
  const timeoutErr = Object.assign(new Error('The operation was aborted due to timeout'), {
    name: 'TimeoutError',
  });
  electron.startJavaApi.mockResolvedValueOnce({
    request: vi.fn().mockRejectedValueOnce(timeoutErr),
    stop,
    isAlive: () => true,
  });

  const { api } = await handlers(false);
  const devUrl = 'http://localhost:5173/';
  const res = (await api(event(devUrl), healthRequest)) as { status: number; body: string };
  expect(res.status).toBe(504);
  expect(stop).not.toHaveBeenCalled();
  expect(electron.startJavaApi).toHaveBeenCalledTimes(1);
  const parsed = JSON.parse(res.body) as { code: string; logPath?: string };
  expect(parsed.code).toBe('bridge-timeout');
  expect(parsed.logPath).toContain('desktop-api.log');
});

it('returns sanitized 503 error with logPath when Java fails to start and never leaks tokens (#124)', async () => {
  electron.startJavaApi.mockRejectedValue(new Error('Startup failed FORGE_API_TOKEN=topsecret999'));
  try {
    const { api } = await handlers(false);
    const devUrl = 'http://localhost:5173/';
    const res = (await api(event(devUrl), healthRequest)) as { status: number; body: string };
    expect(res.status).toBe(503);
    const parsed = JSON.parse(res.body) as { code: string; detail: string; logPath?: string };
    expect(parsed.code).toBe('java-unavailable');
    expect(parsed.logPath).toContain('desktop-api.log');
    expect(parsed.detail).not.toContain('topsecret999');
    expect(parsed.detail).toContain('[REDACTED]');
  } finally {
    electron.startJavaApi.mockReset().mockResolvedValue({ request: electron.request });
  }
});
