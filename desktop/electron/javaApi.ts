import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Starts and talks to the local Java API (docs/api/CONTRACT.md). The renderer never sees the per-launch token:
 * every call goes through `apiRequest` in the main process, which adds `X-Forge-Token` (the API sends no CORS headers).
 */

export interface JavaApi {
  port: number;
  request: (req: ApiRequest) => Promise<ApiResponse>;
  stop: () => void;
}

export interface ApiRequest {
  method: string;
  path: string; // must start with /api/v1/
  body?: string;
  contentType?: string;
}

export interface ApiResponse {
  status: number;
  contentType: string | null;
  body: string;
}

export interface LaunchSpec {
  command: string;
  args: string[];
  env?: NodeJS.ProcessEnv;
}

const READY = /^FORGE_API_READY port=(\d+)\s*$/;
const FAILED = /^FORGE_API_FAILED reason=(.*)$/;
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
export const MAX_REQUEST_BYTES = 16 * 1024 * 1024;
export const START_TIMEOUT_MS = 30_000;

export function parseStartupLine(line: string): { port?: number; failure?: string } | null {
  const ready = READY.exec(line);
  if (ready) return { port: Number(ready[1]) };
  const failed = FAILED.exec(line);
  if (failed) return { failure: failed[1] };
  return null;
}

/**
 * Only relative API paths: no scheme/host, no traversal (also percent-encoded), nothing outside /api/v1/.
 * The string is also normalized the way `fetch` will, and the normalized path must still be inside /api/v1/.
 */
export function isAllowedApiPath(p: unknown): p is string {
  if (typeof p !== 'string' || !p.startsWith('/api/v1/') || p.length > 2048) return false;
  if (p.includes('\\') || /[\u0000-\u001f]/.test(p) || p.includes('#')) return false;
  // Traversal tricks matter in the path only. A query value may legitimately contain an encoded slash or dot
  // (for example q=DDR4%20%2F%20DDR5 for the glossary term "BIOS / UEFI"), so those checks stop at the "?".
  const queryStart = p.indexOf('?');
  const pathPart = queryStart < 0 ? p : p.slice(0, queryStart);
  if (pathPart.includes('..') || pathPart.includes('//') || /%(2e|2f|5c|00|0a|0d)/i.test(pathPart)) return false;
  if (/%(00|0a|0d)/i.test(p)) return false; // no encoded NUL/CR/LF anywhere
  try {
    const base = 'http://127.0.0.1';
    const url = new URL(p, base);
    return url.origin === base && url.pathname.startsWith('/api/v1/') && !url.pathname.includes('..');
  } catch {
    return false;
  }
}

/** Where the packaged portable build keeps the runtime and the API jar, with dev fallbacks. */
export function resolveLaunch(opts: {
  appDir: string; // directory containing the app executable
  dataDir: string;
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  /** Packaged build: only the bundled JRE and jar are used, env overrides and PATH are ignored. */
  packaged: boolean;
  exists?: (p: string) => boolean;
}): LaunchSpec {
  const exists = opts.exists ?? fs.existsSync;
  const javaName = opts.platform === 'win32' ? 'java.exe' : 'java';
  const bundledJava = path.join(opts.appDir, 'jre', 'bin', javaName);
  const bundledJar = path.join(opts.appDir, 'api', 'forge-desktop-api.jar');
  let java: string;
  let jar: string;
  if (opts.packaged) {
    // A damaged unzip must fail clearly instead of running some other java found via PATH or the working directory.
    if (!exists(bundledJava)) throw new Error(`Вбудована Java не знайдена: ${bundledJava}. Розпакуйте архів повністю.`);
    if (!exists(bundledJar)) throw new Error(`Файл сервісу не знайдено: ${bundledJar}. Розпакуйте архів повністю.`);
    java = bundledJava;
    jar = bundledJar;
  } else {
    java = opts.env.FORGE_JAVA ?? (exists(bundledJava) ? bundledJava : 'java');
    jar = opts.env.FORGE_API_JAR ?? bundledJar;
  }
  return {
    command: java,
    args: ['-Xmx512m', '-jar', jar],
    env: { FORGE_DATA_DIR: opts.dataDir, FORGE_API_PORT: '0' },
  };
}

/** @param onUnexpectedExit called once if the Java process ends after it was ready and before `stop()` */
export function startJavaApi(
  spec: LaunchSpec,
  timeoutMs = START_TIMEOUT_MS,
  onUnexpectedExit?: (code: number | null) => void,
): Promise<JavaApi> {
  const token = randomBytes(32).toString('hex');
  return new Promise<JavaApi>((resolve, reject) => {
    const child: ChildProcess = spawn(spec.command, spec.args, {
      // stdin stays an open pipe: the API exits when it closes (FORGE_EXIT_ON_STDIN_CLOSE), i.e. whenever this
      // process ends, so no orphaned Java process remains after a crash or kill.
      env: { ...process.env, ...spec.env, FORGE_API_TOKEN: token, FORGE_EXIT_ON_STDIN_CLOSE: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let settled = false;
    let stdoutBuffer = '';
    let stderrTail = '';
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      reject(new Error(message));
    };
    const timer = setTimeout(() => fail(`Java API did not start within ${timeoutMs / 1000} s`), timeoutMs);

    child.once('error', (e) => fail(`Cannot start Java (${spec.command}): ${e.message}`));
    child.once('exit', (code) => fail(`Java API exited with code ${code}${stderrTail ? `: ${stderrTail.trim()}` : ''}`));
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
    });
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf8');
      let newline: number;
      while ((newline = stdoutBuffer.indexOf('\n')) >= 0) {
        const line = stdoutBuffer.slice(0, newline).replace(/\r$/, '');
        stdoutBuffer = stdoutBuffer.slice(newline + 1);
        const parsed = parseStartupLine(line);
        if (parsed?.failure) return fail(`Java API failed to start: ${parsed.failure}`);
        if (parsed?.port && !settled) {
          settled = true;
          clearTimeout(timer);
          child.removeAllListeners('exit');
          resolve(createApi(child, parsed.port, token, onUnexpectedExit));
        }
      }
      if (stdoutBuffer.length > 64 * 1024) stdoutBuffer = '';
    });
  });
}

function createApi(child: ChildProcess, port: number, token: string, onUnexpectedExit?: (code: number | null) => void): JavaApi {
  let stopping = false;
  child.once('exit', (code) => {
    if (!stopping) onUnexpectedExit?.(code);
  });
  return {
    port,
    stop: () => {
      stopping = true;
      if (!child.killed) child.kill();
    },
    request: async (req) => {
      if (!ALLOWED_METHODS.has(req.method)) throw new Error('method not allowed');
      if (!isAllowedApiPath(req.path)) throw new Error('path not allowed');
      const body = req.body;
      if (body !== undefined && Buffer.byteLength(body, 'utf8') > MAX_REQUEST_BYTES) throw new Error('body too large');
      const headers: Record<string, string> = { 'X-Forge-Token': token, Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = req.contentType ?? 'application/json';
      const res = await fetch(`http://127.0.0.1:${port}${req.path}`, {
        method: req.method,
        headers,
        body: body ?? undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
      });
      return { status: res.status, contentType: res.headers.get('content-type'), body: await res.text() };
    },
  };
}
