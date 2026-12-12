import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DESKTOP_DIR = path.resolve(__dirname, '..');
export const REPO_ROOT = path.resolve(DESKTOP_DIR, '..');

interface CdpPending {
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
}

class MinimalCdpClient {
  private readonly ws: WebSocket;
  private nextId = 1;
  private readonly pending = new Map<number, CdpPending>();
  private readonly consoleErrors: string[] = [];
  private closed = false;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    this.ws.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : String(event.data);
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }
      if (typeof msg.method === 'string' && msg.params && typeof msg.params === 'object') {
        const params = msg.params as Record<string, unknown>;
        if (msg.method === 'Runtime.consoleAPICalled' && params.type === 'error') {
          const args = Array.isArray(params.args) ? params.args : [];
          const text = args
            .map((a) => {
              const obj = a as { value?: unknown; description?: string };
              return obj.description ?? (obj.value !== undefined ? String(obj.value) : '');
            })
            .filter(Boolean)
            .join(' ');
          if (text) this.consoleErrors.push(text);
        } else if (msg.method === 'Runtime.exceptionThrown') {
          const details = params.exceptionDetails as
            | { text?: string; exception?: { description?: string } }
            | undefined;
          const text = details?.exception?.description ?? details?.text ?? 'Unhandled exception';
          this.consoleErrors.push(text);
        }
        return;
      }
      if (typeof msg.id === 'number') {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error && typeof msg.error === 'object') {
          const errObj = msg.error as { message?: string };
          entry.reject(new Error(`CDP error: ${errObj.message ?? JSON.stringify(msg.error)}`));
        } else {
          entry.resolve((msg.result as Record<string, unknown>) ?? {});
        }
      }
    });
    this.ws.addEventListener('close', () => {
      this.closed = true;
      for (const [, p] of this.pending) {
        p.reject(new Error('CDP WebSocket closed'));
      }
      this.pending.clear();
    });
  }

  static async connect(wsUrl: string, timeoutMs = 15_000): Promise<MinimalCdpClient> {
    return new Promise<MinimalCdpClient>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`Timed out connecting to CDP target ${wsUrl}`));
      }, timeoutMs);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new MinimalCdpClient(ws));
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket error: ${String(err)}`));
      });
    });
  }

  send(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 20_000,
  ): Promise<Record<string, unknown>> {
    if (this.closed) {
      return Promise.reject(new Error(`CDP client already closed before ${method}`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate<T>(expression: string, timeoutMs = 20_000): Promise<T> {
    const res = await this.send(
      'Runtime.evaluate',
      {
        expression,
        awaitPromise: true,
        returnByValue: true,
      },
      timeoutMs,
    );
    if (res.exceptionDetails && typeof res.exceptionDetails === 'object') {
      const ex = res.exceptionDetails as {
        text?: string;
        exception?: { description?: string; value?: unknown };
      };
      throw new Error(
        `Renderer exception: ${ex.exception?.description ?? ex.text ?? JSON.stringify(ex)}`,
      );
    }
    const result = res.result as { value?: T } | undefined;
    return result?.value as T;
  }

  getConsoleErrors(): string[] {
    return [...this.consoleErrors];
  }

  clearConsoleErrors(): void {
    this.consoleErrors.length = 0;
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}

export interface ForgeE2ESession {
  readonly cdpPort: number;
  readonly pid: number | undefined;
  readonly dataDir: string;
  readonly userDataDir: string;
  readonly downloadDir: string;
  evaluate<T>(fnOrExpr: string): Promise<T>;
  sendCdp(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<Record<string, unknown>>;
  getConsoleErrors(): string[];
  clearConsoleErrors(): void;
  waitFor<T>(
    description: string,
    predicateExpr: string,
    timeoutMs?: number,
    pollMs?: number,
  ): Promise<T>;
  close(): Promise<void>;
}

/**
 * Resolves the real Spring Boot `forge-desktop-api*.jar` binary.
 * Checks `FORGE_API_JAR` first, then `../desktop-api/target/forge-desktop-api-*.jar`.
 */
export function resolveJavaApiJar(): string {
  const fromEnv = process.env.FORGE_API_JAR?.trim();
  if (fromEnv) {
    if (!fs.existsSync(fromEnv)) {
      throw new Error(`FORGE_API_JAR points to a missing file: ${fromEnv}`);
    }
    return path.resolve(fromEnv);
  }
  const targetDir = path.join(REPO_ROOT, 'desktop-api', 'target');
  if (fs.existsSync(targetDir)) {
    const candidates = fs
      .readdirSync(targetDir)
      .filter(
        (name) =>
          name.startsWith('forge-desktop-api-') &&
          name.endsWith('.jar') &&
          !name.endsWith('-sources.jar') &&
          !name.endsWith('-javadoc.jar'),
      )
      .sort();
    if (candidates.length > 0) {
      return path.join(targetDir, candidates[candidates.length - 1]);
    }
  }
  throw new Error(
    'Could not locate forge-desktop-api*.jar for Electron+Java E2E tests. ' +
      'Build it with `mvn -pl desktop-api -am package -DskipTests` or set FORGE_API_JAR=/path/to/forge-desktop-api.jar.',
  );
}

/**
 * Resolves the actual Electron binary directly (`electron` / `electron.exe`), bypassing
 * `.bin/electron(.cmd)` wrappers so Windows never hits `spawn EINVAL` and POSIX signals
 * target the real Electron main process (preventing orphaned Electron/Java children).
 */
function resolveElectronBinary(): string {
  const req = createRequire(path.join(DESKTOP_DIR, 'package.json'));
  const resolved = req('electron') as unknown;
  if (typeof resolved !== 'string' || !fs.existsSync(resolved)) {
    throw new Error(
      `Electron binary could not be resolved from ${DESKTOP_DIR}. Run npm ci in desktop/.`,
    );
  }
  return resolved;
}

function hasExited(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

function waitForProcessExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
  if (hasExited(child)) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    const onExit = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      child.off('exit', onExit);
      resolve(false);
    }, timeoutMs);
    child.once('exit', onExit);
  });
}

export function createIsolatedE2EDirs(prefix = 'forge-e2e-'): {
  root: string;
  dataDir: string;
  userDataDir: string;
  downloadDir: string;
  cleanup: () => void;
} {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dataDir = path.join(root, 'data');
  const userDataDir = path.join(root, 'user-data');
  const downloadDir = path.join(root, 'downloads');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(downloadDir, { recursive: true });
  return {
    root,
    dataDir,
    userDataDir,
    downloadDir,
    cleanup: () => {
      try {
        fs.rmSync(root, { recursive: true, force: true });
      } catch {
        // Best effort cleanup
      }
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForDevToolsPort(
  child: ChildProcess,
  getStderr: () => string,
  getSpawnError: () => Error | null,
  timeoutMs = 20_000,
): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const spawnErr = getSpawnError();
    if (spawnErr) {
      throw new Error(`Failed to spawn Electron binary: ${spawnErr.message}`);
    }
    const match = getStderr().match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
    if (match) return Number(match[1]);
    if (hasExited(child)) {
      throw new Error(
        `Electron exited early (code=${child.exitCode}, signal=${child.signalCode}) before opening DevTools:\n${getStderr()}`,
      );
    }
    await sleep(80);
  }
  throw new Error(`Timed out waiting for Electron DevTools port.\nStderr:\n${getStderr()}`);
}

interface CdpTarget {
  type: string;
  url: string;
  webSocketDebuggerUrl?: string;
}

async function waitForMainPageTarget(
  port: number,
  child: ChildProcess,
  getStderr: () => string,
  timeoutMs = 20_000,
): Promise<{ pageWsUrl: string; browserWsUrl: string }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (hasExited(child)) {
      throw new Error(
        `Electron exited early (code=${child.exitCode}, signal=${child.signalCode}) before page target appeared:\n${getStderr()}`,
      );
    }
    try {
      const [listRes, verRes] = await Promise.all([
        fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) }),
        fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) }),
      ]);
      if (listRes.ok && verRes.ok) {
        const targets = (await listRes.json()) as CdpTarget[];
        const ver = (await verRes.json()) as { webSocketDebuggerUrl?: string };
        const page = targets.find(
          (t) =>
            t.type === 'page' &&
            Boolean(t.webSocketDebuggerUrl) &&
            (t.url.includes('index.html') || t.url.startsWith('file://')),
        );
        if (page?.webSocketDebuggerUrl && ver.webSocketDebuggerUrl) {
          return {
            pageWsUrl: page.webSocketDebuggerUrl,
            browserWsUrl: ver.webSocketDebuggerUrl,
          };
        }
      }
    } catch {
      // Retry until ready
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for FORGE BrowserWindow page target on CDP port ${port}`);
}

/**
 * Launches the real built Electron desktop shell + real Java `desktop-api` jar
 * and attaches via native CDP WebSocket (zero external driver dependencies).
 */
export async function launchForgeElectron(opts: {
  jarPath: string;
  dataDir: string;
  userDataDir: string;
  downloadDir: string;
  envOverrides?: Record<string, string>;
}): Promise<ForgeE2ESession> {
  const mainJs = path.join(DESKTOP_DIR, 'out', 'electron', 'main.js');
  const distHtml = path.join(DESKTOP_DIR, 'dist', 'index.html');
  if (!fs.existsSync(mainJs) || !fs.existsSync(distHtml)) {
    throw new Error(
      'Desktop build artifacts missing (out/electron/main.js or dist/index.html). Run npm run build first.',
    );
  }

  const electronBin = resolveElectronBinary();
  const args = ['.', '--remote-debugging-port=0', `--user-data-dir=${opts.userDataDir}`];
  if (process.env.FORGE_E2E_NO_SANDBOX === '1') {
    args.push('--no-sandbox');
  }

  const child = spawn(electronBin, args, {
    cwd: DESKTOP_DIR,
    env: {
      ...process.env,
      FORGE_API_JAR: opts.jarPath,
      FORGE_DATA_DIR: opts.dataDir,
      ELECTRON_ENABLE_LOGGING: '1',
      ...opts.envOverrides,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let spawnError: Error | null = null;
  let stderrBuf = '';
  let stdoutBuf = '';
  child.once('error', (err) => {
    spawnError = err;
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrBuf = (stderrBuf + chunk.toString('utf8')).slice(-16_000);
  });
  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuf = (stdoutBuf + chunk.toString('utf8')).slice(-16_000);
  });

  let pageCdp: MinimalCdpClient | null = null;
  let browserCdp: MinimalCdpClient | null = null;
  let closed = false;

  const terminateChild = async (): Promise<void> => {
    if (closed) return;
    closed = true;

    // 1. Ask Chromium to close gracefully via CDP so LevelDB/localStorage flushes and before-quit stops Java
    if (browserCdp && !hasExited(child)) {
      await browserCdp.send('Browser.close', {}, 3000).catch(() => {});
    }
    pageCdp?.close();
    browserCdp?.close();

    if (await waitForProcessExit(child, 5000)) {
      return;
    }

    // 2. Escalate to SIGTERM if still alive after graceful close window
    if (!hasExited(child) && !child.killed) {
      child.kill('SIGTERM');
      if (await waitForProcessExit(child, 5000)) {
        return;
      }
    }

    // 3. Final escalation to SIGKILL
    if (!hasExited(child)) {
      child.kill('SIGKILL');
      await waitForProcessExit(child, 2000);
    }
  };

  try {
    const cdpPort = await waitForDevToolsPort(child, () => stderrBuf, () => spawnError, 25_000);
    const { pageWsUrl, browserWsUrl } = await waitForMainPageTarget(
      cdpPort,
      child,
      () => stderrBuf,
      25_000,
    );
    browserCdp = await MinimalCdpClient.connect(browserWsUrl, 15_000);
    pageCdp = await MinimalCdpClient.connect(pageWsUrl, 15_000);

    await pageCdp.send('Page.enable');
    await pageCdp.send('Runtime.enable');
    await browserCdp.send('Browser.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: opts.downloadDir,
      eventsEnabled: false,
    });

    const session: ForgeE2ESession = {
      cdpPort,
      pid: child.pid,
      dataDir: opts.dataDir,
      userDataDir: opts.userDataDir,
      downloadDir: opts.downloadDir,
      evaluate: async <T>(expr: string) => pageCdp!.evaluate<T>(expr),
      sendCdp: (method, params = {}, timeoutMs = 20_000) => pageCdp!.send(method, params, timeoutMs),
      getConsoleErrors: () => pageCdp!.getConsoleErrors(),
      clearConsoleErrors: () => pageCdp!.clearConsoleErrors(),
      waitFor: async <T>(
        description: string,
        predicateExpr: string,
        timeoutMs = 35_000,
        pollMs = 150,
      ): Promise<T> => {
        const deadline = Date.now() + timeoutMs;
        let lastErr: unknown = null;
        while (Date.now() < deadline) {
          if (spawnError) {
            throw new Error(`Electron spawn error while waiting for ${description}: ${spawnError.message}`);
          }
          if (hasExited(child)) {
            throw new Error(
              `Electron exited unexpectedly (code=${child.exitCode}, signal=${child.signalCode}) while waiting for: ${description}\nStdout: ${stdoutBuf}\nStderr: ${stderrBuf}`,
            );
          }
          try {
            const val = await pageCdp!.evaluate<T>(predicateExpr);
            if (val) return val;
          } catch (err) {
            lastErr = err;
          }
          await sleep(pollMs);
        }
        const domSnippet = await pageCdp!
          .evaluate<string>('document.body?.innerText?.slice(0, 1200) ?? ""')
          .catch(() => '');
        throw new Error(
          `Timed out after ${timeoutMs}ms waiting for: ${description}` +
            (lastErr ? `\nLast eval error: ${String(lastErr)}` : '') +
            `\nPage text:\n${domSnippet}`,
        );
      },
      close: terminateChild,
    };

    return session;
  } catch (err) {
    await terminateChild();
    throw err;
  }
}

/**
 * Waits until Electron's React UI has mounted, connected to the real Java API,
 * loaded the catalog, dismissed any intro curtain, and received the first Java compatibility report.
 * Fails fast if Java Core reports unavailable or diagnostics report a sync error.
 */
export async function waitForForgeReady(session: ForgeE2ESession): Promise<void> {
  const status = await session.waitFor<{ ready: boolean; fatal?: string }>(
    'FORGE app connected to live Java desktop-api and Studio mounted',
    `(() => {
      const introSkip = Array.from(document.querySelectorAll('button')).find((b) =>
        /пропустити/i.test(b.textContent || ''),
      );
      if (introSkip) introSkip.click();

      const bodyText = document.body?.innerText || '';
      if (document.querySelector('[data-testid="forge-api-unavailable"]') || bodyText.includes('Локальний сервіс FORGE недоступний')) {
        return { ready: false, fatal: 'Java Core unavailable in UI: ' + bodyText.slice(0, 400) };
      }
      if (document.querySelector('[data-testid="forge-api-connecting"]') || bodyText.includes('Запуск локального сервісу FORGE')) return null;

      const hasBridge = typeof window.forgeBridge?.apiRequest === 'function';
      const hasBuildRail = Boolean(document.querySelector('aside[aria-label="Склад збірки ПК"]'));
      const diag = document.querySelector('section[aria-label="Діагностика сумісності"]');
      if (!hasBridge || !hasBuildRail || !diag) return null;

      const diagText = diag.innerText || '';
      if (diagText.includes('ОЧІКУВАННЯ')) {
        if (diag.querySelector('button')?.textContent?.includes('Повторити підключення')) {
          return { ready: false, fatal: 'Java diagnostics sync failed: ' + diagText.slice(0, 300) };
        }
        return null;
      }
      if (diagText.includes('Синхронізація збірки')) return null;
      return { ready: true };
    })()`,
    45_000,
  );
  if (status.fatal) {
    throw new Error(status.fatal);
  }
}
