import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { isAllowedLocalApiPath } from '../../electron/security';
import {
  appendJavaLog,
  isAllowedApiPath,
  isDeadOrConnectionError,
  MAX_JAVA_LOG_BYTES,
  parseStartupLine,
  resolveLaunch,
  startJavaApi,
} from '../../electron/javaApi';

describe('javaApi bridge', () => {
  it('parses the startup lines of the Java API', () => {
    expect(parseStartupLine('FORGE_API_READY port=45123')).toEqual({ port: 45123 });
    expect(parseStartupLine('FORGE_API_FAILED reason=StreamReadException: bad')).toEqual({ failure: 'StreamReadException: bad' });
    expect(parseStartupLine('Started ForgeApiApplication')).toBeNull();
  });

  it('allows only relative /api/v1/ paths', () => {
    expect(isAllowedApiPath('/api/v1/health')).toBe(true);
    expect(isAllowedApiPath('/api/v1/catalog/components?category=GPU&range=lengthMm::300')).toBe(true);
    for (const bad of ['http://evil.test/api/v1/x', '/api/v2/x', '/api/v1/../x', '//evil.test/api/v1/x', '/api/v1/a\\b', '/api/v1/a\nb', '', 42, null]) {
      expect(isAllowedApiPath(bad as unknown)).toBe(false);
    }
  });

  it('preserves escaped query values while rejecting invalid request syntax', () => {
    expect(isAllowedApiPath('/api/v1/glossary?q=BIOS%20%2F%20UEFI')).toBe(true);
    expect(isAllowedApiPath('/api/v1/catalog/components?q=m%2e2%20%2f%20NVMe')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components?q=M%2E2%20%2F%20NVMe', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components?q=M%2E2%20%2F%20NVMe', 'DELETE')).toBe(false);
    for (const input of ['/api/v1/catalog/components?q=a%00b', '/api/v1/catalog/components?q=a%0Ab',
      '/api/v1/catalog/components?q=a%0Db', '/api/v1/catalog/components?q=x#frag']) {
      expect(isAllowedApiPath(input)).toBe(false);
    }
  });

  it('allowlists saved build list, export, duplicate and delete by their exact methods', () => {
    expect(isAllowedLocalApiPath('/api/v1/builds', 'GET')).toBe(true);
    // A JSON build can have the ID "import"; only POST uses the import operation.
    expect(isAllowedLocalApiPath('/api/v1/builds/import', 'POST')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/builds/import', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/builds/b-123/export', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/builds/b-123/duplicate', 'POST')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/builds/b-123', 'DELETE')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/builds', 'DELETE')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/builds/b-123/duplicate', 'DELETE')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/builds/b-123/archive', 'POST')).toBe(false);
  });

  const launch = {
    appDir: '/forge',
    dataDir: '/data',
    env: { FORGE_JAVA: '/dev/java', FORGE_API_JAR: '/dev/custom.jar' },
    platform: 'linux',
  } as const;

  it('uses the bundled runtime and jar in a packaged app even when dev overrides are set', () => {
    const spec = resolveLaunch({ ...launch, packaged: true, exists: () => true });
    expect(spec.command).toBe('/forge/jre/bin/java');
    expect(spec.args.at(-1)).toBe('/forge/api/forge-desktop-api.jar');
    expect(spec.env).toMatchObject({ FORGE_DATA_DIR: '/data', FORGE_API_PORT: '0' });
    expect(resolveLaunch({ ...launch, packaged: true, platform: 'win32', exists: () => true }).command)
      .toMatch(/jre.bin.java\.exe$/);
  });

  it('fails before launching when either packaged file is absent', () => {
    expect(() => resolveLaunch({ ...launch, packaged: true, exists: () => false }))
      .toThrow(/Вбудована Java не знайдена/);
    expect(() => resolveLaunch({ ...launch, packaged: true, exists: (file) => file.endsWith('/java') }))
      .toThrow(/Файл сервісу не знайдено/);
  });

  it('accepts overrides and the PATH fallback in development', () => {
    const dev = resolveLaunch({ ...launch, packaged: false, exists: () => false });
    expect(dev.command).toBe('/dev/java');
    expect(dev.args.at(-1)).toBe('/dev/custom.jar');
    expect(resolveLaunch({ ...launch, env: {}, packaged: false, exists: () => false }).command)
      .toBe('java');
  });

  it('gives a packaged Java process only the allowed inherited variables', async () => {
    const windows = process.platform === 'win32';
    const hostile = ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS', 'CLASSPATH',
      'SPRING_APPLICATION_JSON', 'SERVER_ADDRESS', 'LOGGING_CONFIG', 'LD_PRELOAD_PROBE', 'FORGE_JAVA',
      'SOME_RANDOM_VARIABLE'];
    if (!windows) hostile.push('java_tool_options');
    const script = `
      const http = require('node:http');
      const server = http.createServer((req, res) => res.end(JSON.stringify(process.env)))
        .listen(0, '127.0.0.1', () => console.log('FORGE_API_READY port=' + server.address().port));
    `;
    const seenByChild = async (packaged: boolean) => {
      const spec = resolveLaunch({ ...launch, env: process.env, platform: process.platform, packaged, exists: () => true });
      const api = await startJavaApi({ ...spec, command: process.execPath, args: ['-e', script] }, 10_000);
      try {
        return JSON.parse((await api.request({ method: 'GET', path: '/api/v1/health' })).body) as NodeJS.ProcessEnv;
      } finally {
        api.stop();
      }
    };
    // harmless for the Node stand-in, only presence is checked
    for (const name of hostile) vi.stubEnv(name, '-Dforge.test=1');
    vi.stubEnv('LANG', 'C.UTF-8');
    vi.stubEnv('FORGE_API_TOKEN', 'inherited-token');
    try {
      const packaged = await seenByChild(true);
      const unpackedNames = (env: NodeJS.ProcessEnv) => new Set(Object.keys(env).map(
        (name) => windows ? name.toUpperCase() : name,
      ));
      expect(hostile.filter((name) => unpackedNames(packaged).has(name))).toEqual([]);
      const allowed = ['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE',
        'TEMP', 'TMP', 'USERPROFILE', 'FORGE_DATA_DIR', 'FORGE_API_PORT', 'FORGE_API_TOKEN',
        'FORGE_EXIT_ON_STDIN_CLOSE', 'FORGE_NETWORK_ENABLED'];
      // libuv on Windows adds a few system variables of its own
      if (windows) {
        expect(unpackedNames(packaged).has('LANG')).toBe(false);
      } else {
        expect(packaged.LANG).toBe('C.UTF-8');
        expect(Object.keys(packaged).filter((name) => !allowed.includes(name))).toEqual([]);
      }
      expect(packaged).toMatchObject({ FORGE_DATA_DIR: '/data', FORGE_API_PORT: '0' });
      expect(packaged.FORGE_API_TOKEN).toMatch(/^[0-9a-f]{64}$/);
      const development = await seenByChild(false);
      expect(hostile.filter((name) => unpackedNames(development).has(name))).toEqual(hostile);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('matches the allowed names without regard to case on Windows only', () => {
    const env = { Path: 'p', SystemRoot: 'r', Temp: 't', tmp: 't2', Java_Tool_Options: 'x', ClassPath: 'c', HOME: 'h' };
    const names = (platform: NodeJS.Platform) =>
      Object.keys(resolveLaunch({ ...launch, env, platform, packaged: true, exists: () => true }).inherit ?? {});
    expect(names('win32')).toEqual(['Path', 'SystemRoot', 'Temp', 'tmp']);
    expect(names('linux')).toEqual(['HOME']);
  });

  it('starts a process, adds the token and proxies requests', async () => {
    const script = `
      const http = require('node:http');
      const server = http.createServer((req, res) => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ token: req.headers['x-forge-token'], method: req.method, url: req.url }));
      }).listen(0, '127.0.0.1', () => console.log('FORGE_API_READY port=' + server.address().port));
    `;
    const api = await startJavaApi({ command: process.execPath, args: ['-e', script] }, 10_000);
    try {
      const res = await api.request({ method: 'GET', path: '/api/v1/health' });
      const body = JSON.parse(res.body);
      expect(res.status).toBe(200);
      expect(body.token).toMatch(/^[0-9a-f]{64}$/);
      expect(body.url).toBe('/api/v1/health');
      const queryPath = '/api/v1/catalog/components?q=M%2E2%20%2F%20NVMe';
      const queryResponse = await api.request({ method: 'GET', path: queryPath });
      expect(JSON.parse(queryResponse.body).url).toBe(queryPath);
      await expect(api.request({ method: 'GET', path: 'http://evil.test/' })).rejects.toThrow();
      await expect(api.request({ method: 'TRACE', path: '/api/v1/health' })).rejects.toThrow();
    } finally {
      api.stop();
    }
  });

  it('reports a startup failure line and an early exit', async () => {
    await expect(
      startJavaApi({ command: process.execPath, args: ['-e', "console.log('FORGE_API_FAILED reason=Boom'); setTimeout(()=>{},5000)"] }, 5000),
    ).rejects.toThrow(/Boom/);
    await expect(startJavaApi({ command: process.execPath, args: ['-e', 'process.exit(3)'] }, 5000)).rejects.toThrow(/кодом 3|code 3/);
    await expect(startJavaApi({ command: 'definitely-not-a-binary-xyz', args: [] }, 5000)).rejects.toThrow(/Не вдалося запустити|Cannot start/);
    await expect(startJavaApi({ command: process.execPath, args: ['-e', 'setTimeout(()=>{},5000)'] }, 300)).rejects.toThrow(/не запустився|did not start/);
  });

  it('sends exact UTF-8 Content-Length, enforces FORGE_NETWORK_ENABLED=false, and notifies onExit after ready', async () => {
    const script = `
      const http = require('node:http');
      const server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({
            contentLength: req.headers['content-length'],
            networkEnabled: process.env.FORGE_NETWORK_ENABLED,
            receivedBody: Buffer.concat(chunks).toString('utf8'),
          }));
          if (req.url === '/api/v1/crash') setTimeout(() => process.exit(7), 20);
        });
      }).listen(0, '127.0.0.1', () => console.log('FORGE_API_READY port=' + server.address().port));
    `;
    let exitCode: number | null | undefined;
    const api = await startJavaApi(
      { command: process.execPath, args: ['-e', script] },
      10_000,
      (code) => {
        exitCode = code;
      },
    );
    try {
      const payload = JSON.stringify({ name: 'Збірка ПК' });
      const res = await api.request({ method: 'POST', path: '/api/v1/builds', body: payload });
      const parsed = JSON.parse(res.body);
      expect(parsed.networkEnabled).toBe('false');
      expect(parsed.contentLength).toBe(String(Buffer.byteLength(payload, 'utf8')));
      expect(parsed.receivedBody).toBe(payload);

      await api.request({ method: 'POST', path: '/api/v1/crash', body: '{}' });
      await new Promise((r) => setTimeout(r, 150));
      expect(exitCode).toBe(7);
    } finally {
      api.stop();
    }
  });

  it('rotates desktop-api.log when exceeding maxBytes and redacts tokens (#126 P2-3)', () => {
    expect(MAX_JAVA_LOG_BYTES).toBe(1024 * 1024);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-log-rot-'));
    const logPath = path.join(tmpDir, 'logs', 'desktop-api.log');
    try {
      const secret = 'supersecret64hextoken';
      for (let i = 0; i < 8; i++) {
        appendJavaLog(logPath, `line-${i} ${'x'.repeat(60)} token=${secret}`, secret, 200);
      }
      expect(fs.existsSync(logPath)).toBe(true);
      expect(fs.existsSync(`${logPath}.1`)).toBe(true);
      expect(fs.statSync(logPath).size).toBeLessThanOrEqual(200);
      expect(fs.readFileSync(logPath, 'utf8')).not.toContain(secret);
      expect(fs.readFileSync(`${logPath}.1`, 'utf8')).not.toContain(secret);
      expect(fs.readFileSync(logPath, 'utf8')).toContain('[REDACTED]');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('classifies connection/dead-process errors vs live timeouts (#126 P2-2)', () => {
    const timeoutErr = Object.assign(new Error('The operation was aborted due to timeout'), {
      name: 'TimeoutError',
    });
    const connErr = new Error('fetch failed: ECONNREFUSED');
    const liveApi = { port: 1234, request: vi.fn(), stop: vi.fn(), isAlive: () => true };
    const deadApi = { port: 1234, request: vi.fn(), stop: vi.fn(), isAlive: () => false };

    expect(isDeadOrConnectionError(timeoutErr, liveApi)).toBe(false);
    expect(isDeadOrConnectionError(connErr, liveApi)).toBe(true);
    expect(isDeadOrConnectionError(timeoutErr, deadApi)).toBe(true);
  });
});
