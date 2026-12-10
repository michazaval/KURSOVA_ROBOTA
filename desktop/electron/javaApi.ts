import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ApiRequest {
  method: string;
  path: string;
  body?: string;
  contentType?: string;
}

export interface ApiResponse {
  status: number;
  contentType: string | null;
  body: string;
}

export interface JavaApi {
  readonly port: number;
  request(req: ApiRequest): Promise<ApiResponse>;
  stop(): void;
  isAlive?(): boolean;
}

export interface LaunchSpec {
  command: string;
  args: string[];
  /** What the child inherits; the whole environment of this process when omitted. */
  inherit?: NodeJS.ProcessEnv;
  env?: NodeJS.ProcessEnv;
}

const READY = /^FORGE_API_READY port=(\d+)\s*$/;
const FAILED = /^FORGE_API_FAILED reason=(.*)$/;
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
export const MAX_REQUEST_BYTES = 16 * 1024 * 1024;
export const START_TIMEOUT_MS = 30_000;
// All that a packaged app lets Java inherit. The rest is dropped: the JVM takes options (e.g. a debug agent that listens
// on the network) and Spring takes settings, including the logging configuration, from the environment.
const WINDOWS_INHERITED = new Set(['SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'PATH', 'TEMP', 'TMP', 'USERPROFILE']);
// LANG and LC_*: without a locale Java on Linux cannot use non-ASCII file names.
const POSIX_INHERITED = new Set(['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE']);

function inheritedEnv(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): NodeJS.ProcessEnv {
  const windows = platform === 'win32';
  const allowed = windows ? WINDOWS_INHERITED : POSIX_INHERITED;
  // Windows environment names are case-insensitive.
  return Object.fromEntries(Object.entries(env).filter(([name]) => allowed.has(windows ? name.toUpperCase() : name)));
}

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
  packaged: boolean;
  exists?: (p: string) => boolean;
}): LaunchSpec {
  const exists = opts.exists ?? fs.existsSync;
  const javaName = opts.platform === 'win32' ? 'java.exe' : 'java';
  const bundledJava = path.join(opts.appDir, 'jre', 'bin', javaName);
  const bundledJar = path.join(opts.appDir, 'api', 'forge-desktop-api.jar');
  if (opts.packaged && !exists(bundledJava)) {
    throw new Error(`Вбудована Java не знайдена: ${bundledJava}. Розпакуйте програму повністю.`);
  }
  if (opts.packaged && !exists(bundledJar)) {
    throw new Error(`Файл сервісу не знайдено: ${bundledJar}. Розпакуйте програму повністю.`);
  }

  const java = opts.packaged ? bundledJava : opts.env.FORGE_JAVA ?? (exists(bundledJava) ? bundledJava : 'java');
  const jar = opts.packaged ? bundledJar : opts.env.FORGE_API_JAR ?? bundledJar;
  return {
    command: java,
    args: ['-Xmx512m', '-jar', jar],
    inherit: opts.packaged ? inheritedEnv(opts.env, opts.platform) : undefined,
    env: {
      FORGE_DATA_DIR: opts.dataDir,
      FORGE_API_PORT: '0',
      FORGE_NETWORK_ENABLED: 'false',
    },
  };
}

async function readTextCapped(res: Response, maxBytes: number): Promise<string> {
  const contentLength = Number(res.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new Error('response too large');
  }
  if (!res.body) {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) throw new Error('response too large');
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
        throw new Error('response too large');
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

export function sanitizeJavaLogText(text: string, secretToken?: string): string {
  let out = text;
  if (secretToken && secretToken.length > 0) {
    out = out.split(secretToken).join('[REDACTED]');
  }
  out = out.replace(/(FORGE_API_TOKEN|X-Forge-Token)\s*[:=]\s*\S+/gi, '$1=[REDACTED]');
  return out;
}

export const MAX_JAVA_LOG_BYTES = 1024 * 1024;

export function isDeadOrConnectionError(err: unknown, api?: JavaApi): boolean {
  if (api?.isAlive && !api.isAlive()) return true;
  if (!(err instanceof Error)) return false;
  if (err.name === 'TimeoutError' || err.name === 'AbortError') return false;
  const msg = err.message || '';
  if (/timed?\s*out|aborted/i.test(msg)) return false;
  const code =
    (err as { code?: unknown }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  if (
    typeof code === 'string' &&
    ['ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CLOSED'].includes(code)
  ) {
    return true;
  }
  return /ECONNREFUSED|ECONNRESET|EPIPE|socket hang up|fetch failed/i.test(msg);
}

export function appendJavaLog(
  logPath: string | undefined,
  line: string,
  secretToken?: string,
  maxBytes = MAX_JAVA_LOG_BYTES,
): void {
  if (!logPath) return;
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const safe = sanitizeJavaLogText(line, secretToken).trimEnd();
    if (!safe) return;
    let entry = `[${new Date().toISOString()}] ${safe}\n`;
    const entryBytes = Buffer.byteLength(entry, 'utf8');
    if (entryBytes > maxBytes) {
      entry = `${Buffer.from(entry, 'utf8').subarray(0, Math.max(0, maxBytes - 1)).toString('utf8')}\n`;
    }
    if (fs.existsSync(logPath)) {
      const currentSize = fs.statSync(logPath).size;
      if (currentSize + Buffer.byteLength(entry, 'utf8') > maxBytes) {
        const rotatedPath = `${logPath}.1`;
        try {
          fs.renameSync(logPath, rotatedPath);
        } catch {
          fs.truncateSync(logPath, 0);
        }
      }
    }
    fs.appendFileSync(logPath, entry, 'utf8');
  } catch {
    // Logging must never block startup on read-only or restricted filesystems.
  }
}

export function startJavaApi(
  spec: LaunchSpec,
  timeoutMs = START_TIMEOUT_MS,
  onExit?: (code: number | null) => void,
  logPath?: string,
): Promise<JavaApi> {
  const token = randomBytes(32).toString('hex');
  appendJavaLog(logPath, `Starting local FORGE service (${spec.command})`, token);
  return new Promise<JavaApi>((resolve, reject) => {
    const child: ChildProcess = spawn(spec.command, spec.args, {
      // stdin stays an open pipe: the API exits when it closes (FORGE_EXIT_ON_STDIN_CLOSE), i.e. whenever this
      // process ends, so no orphaned Java process remains after a crash or kill.
      env: {
        ...(spec.inherit ?? process.env),
        ...spec.env,
        FORGE_API_TOKEN: token,
        FORGE_EXIT_ON_STDIN_CLOSE: '1',
        FORGE_NETWORK_ENABLED: 'false',
      },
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
      const safeMsg = sanitizeJavaLogText(message, token);
      appendJavaLog(logPath, `Startup failed: ${safeMsg}`, token);
      child.kill();
      reject(new Error(safeMsg));
    };
    const timer = setTimeout(
      () => fail(`Сервіс не запустився протягом ${Math.round(timeoutMs / 1000)} с.`),
      timeoutMs,
    );

    child.once('error', (e) => fail(`Не вдалося запустити Java (${spec.command}): ${e.message}`));
    child.once('exit', (code) =>
      fail(`Локальний сервіс завершився з кодом ${code}${stderrTail ? `: ${stderrTail.trim()}` : ''}`),
    );
    child.stderr?.on('data', (chunk: Buffer) => {
      const safeChunk = sanitizeJavaLogText(chunk.toString('utf8'), token);
      stderrTail = (stderrTail + safeChunk).slice(-2000);
      appendJavaLog(logPath, `STDERR: ${safeChunk}`, token);
    });
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf8');
      let newline: number;
      while ((newline = stdoutBuffer.indexOf('\n')) >= 0) {
        const line = stdoutBuffer.slice(0, newline).replace(/\r$/, '');
        stdoutBuffer = stdoutBuffer.slice(newline + 1);
        const parsed = parseStartupLine(line);
        if (parsed?.failure) return fail(`Помилка запуску сервісу: ${parsed.failure}`);
        if (parsed?.port && !settled) {
          settled = true;
          clearTimeout(timer);
          appendJavaLog(logPath, `Service ready on 127.0.0.1:${parsed.port}`, token);
          child.removeAllListeners('exit');
          // Propagate post-ready unexpected exit so Electron main clears stale handle & allows Retry (P1-2)
          child.once('exit', (code) => {
            appendJavaLog(logPath, `Service exited unexpectedly (code=${code ?? 'unknown'})`, token);
            onExit?.(code);
          });
          resolve(createApi(child, parsed.port, token));
        }
      }
      if (stdoutBuffer.length > 64 * 1024) stdoutBuffer = '';
    });
  });
}

function createApi(child: ChildProcess, port: number, token: string): JavaApi {
  return {
    port,
    isAlive: () => !child.killed && child.exitCode === null && child.signalCode === null,
    stop: () => {
      if (!child.killed) child.kill();
    },
    request: async (req) => {
      if (!ALLOWED_METHODS.has(req.method)) throw new Error('method not allowed');
      if (!isAllowedApiPath(req.path)) throw new Error('path not allowed');
      const body = req.body;
      const bodyBuf = body !== undefined ? Buffer.from(body, 'utf8') : undefined;
      if (bodyBuf && bodyBuf.byteLength > MAX_REQUEST_BYTES) throw new Error('body too large');
      const headers: Record<string, string> = {
        'X-Forge-Token': token,
        Accept: 'application/json',
      };
      if (bodyBuf !== undefined) {
        headers['Content-Type'] = req.contentType ?? 'application/json';
      }
      const res = await fetch(`http://127.0.0.1:${port}${req.path}`, {
        method: req.method,
        headers,
        body: bodyBuf,
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
      });
      return {
        status: res.status,
        contentType: res.headers.get('content-type'),
        body: await readTextCapped(res, MAX_REQUEST_BYTES),
      };
    },
  };
}
