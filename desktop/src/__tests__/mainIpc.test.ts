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
