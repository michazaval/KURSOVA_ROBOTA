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
    for (const bad of ['http://evil.test/api/v1/x', '/api/v2/x', '/api/v1/../x', '//evil.test/api/v1/x', '/api/v1/a\\b', '/api/v1/a\nb', '', 42, null]) {
      expect(isAllowedApiPath(bad as unknown)).toBe(false);
    }
  });

  it('prefers the bundled JRE and jar next to the executable', () => {
    const spec = resolveLaunch({
      appDir: 'C:\\FORGE',
      dataDir: 'C:\\data',
      env: {},
      platform: 'win32',
      exists: () => true,
    });
    expect(spec.command).toMatch(/jre.bin.java\.exe$/);
    expect(spec.args.at(-1)).toMatch(/api.forge-desktop-api\.jar$/);
    expect(spec.env).toMatchObject({ FORGE_DATA_DIR: 'C:\\data', FORGE_API_PORT: '0' });
    expect(resolveLaunch({ appDir: '/x', dataDir: '/d', env: {}, platform: 'linux', exists: () => false }).command).toBe('java');
    expect(resolveLaunch({ appDir: '/x', dataDir: '/d', env: { FORGE_JAVA: '/opt/j/java' }, platform: 'linux' }).command).toBe('/opt/j/java');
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
