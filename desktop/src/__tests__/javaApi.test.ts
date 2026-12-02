import { describe, expect, it } from 'vitest';
import { isAllowedApiPath, parseStartupLine, resolveLaunch, startJavaApi } from '../../electron/javaApi';

describe('javaApi bridge', () => {
  it('parses the startup lines of the Java API', () => {
    expect(parseStartupLine('FORGE_API_READY port=45123')).toEqual({ port: 45123 });
    expect(parseStartupLine('FORGE_API_FAILED reason=StreamReadException: bad')).toEqual({ failure: 'StreamReadException: bad' });
    expect(parseStartupLine('Started ForgeApiApplication')).toBeNull();
  });

  it('allows only relative /api/v1/ paths', () => {
    expect(isAllowedApiPath('/api/v1/health')).toBe(true);
    expect(isAllowedApiPath('/api/v1/catalog/components?category=GPU&range=lengthMm::300')).toBe(true);
    // encoded slash / dot inside a QUERY value is legitimate (glossary term "BIOS / UEFI", "m.2")
    expect(isAllowedApiPath('/api/v1/glossary?q=BIOS%20%2F%20UEFI')).toBe(true);
    expect(isAllowedApiPath('/api/v1/catalog/components?q=DDR4%20%2f%20DDR5')).toBe(true);
    expect(isAllowedApiPath('/api/v1/glossary?q=m%2e2')).toBe(true);
    for (const bad of [
      '/api/v1/%2e%2e/%2e%2e/v3/api-docs',
      '/api/v1/%2E%2E/x',
      '/api/v1/.%2e/x',
      '/api/v1/a%2fb',
      '/api/v1/a%5Cb',
      '/api/v1/a%00b',
      '/api/v1/glossary?q=a%00b',
      '/api/v1/glossary?q=a%0Ab',
      '/api/v1/x%2f..%2fy?q=1',
      '/api/v1/x#frag','http://evil.test/api/v1/x', '/api/v2/x', '/api/v1/../x', '//evil.test/api/v1/x', '/api/v1/a\\b', '/api/v1/a\nb', '', 42, null]) {
      expect(isAllowedApiPath(bad as unknown)).toBe(false);
    }
  });

  it('prefers the bundled JRE and jar next to the executable', () => {
    const spec = resolveLaunch({
      appDir: 'C:\\FORGE',
      dataDir: 'C:\\data',
      env: {},
      platform: 'win32',
      packaged: true,
      exists: () => true,
    });
    expect(spec.command).toMatch(/jre.bin.java\.exe$/);
    expect(spec.args.at(-1)).toMatch(/api.forge-desktop-api\.jar$/);
    expect(spec.env).toMatchObject({ FORGE_DATA_DIR: 'C:\\data', FORGE_API_PORT: '0' });
    expect(resolveLaunch({ appDir: '/x', dataDir: '/d', env: {}, platform: 'linux', packaged: false, exists: () => false }).command).toBe('java');
    expect(resolveLaunch({ appDir: '/x', dataDir: '/d', env: { FORGE_JAVA: '/opt/j/java' }, platform: 'linux', packaged: false }).command).toBe('/opt/j/java');
  });

  it('a packaged build ignores env overrides and never falls back to PATH', () => {
    const base = { appDir: '/app', dataDir: '/d', platform: 'linux' as const, packaged: true };
    const spec = resolveLaunch({ ...base, env: { FORGE_JAVA: '/evil/java', FORGE_API_JAR: '/evil.jar' }, exists: () => true });
    expect(spec.command).toBe('/app/jre/bin/java');
    expect(spec.args.at(-1)).toBe('/app/api/forge-desktop-api.jar');
    expect(() => resolveLaunch({ ...base, env: {}, exists: (p) => !p.includes('jre') })).toThrow(/Вбудована Java/);
    expect(() => resolveLaunch({ ...base, env: {}, exists: (p) => !p.endsWith('.jar') })).toThrow(/Файл сервісу/);
  });

  it('reports a Java process that dies after it was ready, but not after stop()', async () => {
    const script = `const s = require('node:http').createServer((q, r) => r.end('{}')).listen(0, '127.0.0.1', () => {
      console.log('FORGE_API_READY port=' + s.address().port); setTimeout(() => process.exit(7), 300); });`;
    const exits: Array<number | null> = [];
    const api = await startJavaApi({ command: process.execPath, args: ['-e', script] }, 10_000, (code) => exits.push(code));
    await new Promise((r) => setTimeout(r, 900));
    expect(exits).toEqual([7]);
    const stopped: Array<number | null> = [];
    const api2 = await startJavaApi(
      { command: process.execPath, args: ['-e', `require('node:http').createServer().listen(0,'127.0.0.1',function(){console.log('FORGE_API_READY port='+this.address().port)})`] },
      10_000,
      (code) => stopped.push(code),
    );
    api2.stop();
    await new Promise((r) => setTimeout(r, 400));
    expect(stopped).toEqual([]);
    expect(api.port).toBeGreaterThan(0);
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
    await expect(startJavaApi({ command: process.execPath, args: ['-e', 'process.exit(3)'] }, 5000)).rejects.toThrow(/code 3/);
    await expect(startJavaApi({ command: 'definitely-not-a-binary-xyz', args: [] }, 5000)).rejects.toThrow(/Cannot start/);
    await expect(startJavaApi({ command: process.execPath, args: ['-e', 'setTimeout(()=>{},5000)'] }, 300)).rejects.toThrow(/did not start/);
  });
});
