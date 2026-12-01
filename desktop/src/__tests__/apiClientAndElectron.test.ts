import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCatalogSearchQuery,
  fetchBuildCompatibilityWithFallback,
  HEALTH_TIMEOUT_MS,
  INITIAL_RETRY_MS,
  loadCatalog,
  MAX_RETRY_MS,
  normalizeApiBaseUrl,
  parseClaudeCompatibilityReport,
  probeServiceHealth,
  startNonBlockingHealthMonitor,
} from '../data/apiClient';
import {
  probeRemoteServerHealth,
  validateRemoteHealthResponse,
} from '../data/connectivity';
import { DEFAULT_DEMO_BUILD, DEMO_CATALOG } from '../data/demoFixtures';
import { DEFAULT_FILTERS } from '../store/useForgeStore';
import {
  createSecureWebPreferences,
  isAllowedLocalApiPath,
  isAllowedNavigationUrl,
  isSafeExternalUrl,
  parseJavaApiLifecycleLine,
} from '../../electron/security';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (window as { forgeBridge?: unknown }).forgeBridge;
});

function makeMockResponse(
  status: number,
  bodyText: string,
  contentType: string | null = 'application/json; charset=utf-8',
  type: ResponseType = 'basic',
) {
  return {
    status,
    type,
    ok: status >= 200 && status < 300,
    headers: new Headers(contentType ? { 'content-type': contentType } : {}),
    text: async () => bodyText,
  };
}

describe('Electron Security Guards & Claude PR #6 Lifecycle Parser (NFR04)', () => {
  it('allows only credential-free HTTPS external URLs', () => {
    expect(isSafeExternalUrl('https://telemart.ua/products/example')).toBe(true);
    expect(isSafeExternalUrl('http://telemart.ua/products/example')).toBe(false);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeExternalUrl('https://user:pass@example.com/item')).toBe(false);
    expect(isSafeExternalUrl('https://user@example.com/item')).toBe(false);
    expect(isSafeExternalUrl('not-a-url')).toBe(false);
  });

  it('blocks top-level navigation outside exact packaged dist/index.html, including UNC file://attacker hosts', () => {
    const packaged = 'file:///app/dist/index.html';
    expect(isAllowedNavigationUrl(packaged, packaged)).toBe(true);
    expect(isAllowedNavigationUrl('file:///etc/passwd', packaged)).toBe(false);
    expect(isAllowedNavigationUrl('file://attacker/app/dist/index.html', packaged)).toBe(false);
    expect(isAllowedNavigationUrl('https://evil.example.com', packaged)).toBe(false);
    expect(
      isAllowedNavigationUrl('http://127.0.0.1:5173/page', packaged, 'http://127.0.0.1:5173'),
    ).toBe(true);
    expect(
      isAllowedNavigationUrl('http://127.0.0.1:9999/other', packaged, 'http://127.0.0.1:5173'),
    ).toBe(false);
  });

  it('enforces strict Electron webPreferences sandbox flags and local API path guard', () => {
    const prefs = createSecureWebPreferences('/abs/preload.cjs');
    expect(prefs.contextIsolation).toBe(true);
    expect(prefs.nodeIntegration).toBe(false);
    expect(prefs.sandbox).toBe(true);
    expect(prefs.webSecurity).toBe(true);
    expect(prefs.webviewTag).toBe(false);

    expect(isAllowedLocalApiPath('/api/v1/health')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components?limit=500')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/../admin')).toBe(false);
    expect(isAllowedLocalApiPath('http://evil.com/api/v1/health')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/health\r\nX-Inject: 1')).toBe(false);
  });

  it('parses Claude PR #6 Java desktop-api stdout lifecycle protocol cleanly', () => {
    expect(parseJavaApiLifecycleLine('FORGE_API_READY port=54321')).toEqual({
      event: 'READY',
      port: 54321,
    });
    expect(parseJavaApiLifecycleLine('FORGE_API_FAILED reason=token_missing')).toEqual({
      event: 'FAILED',
      reason: 'token_missing',
    });
    expect(parseJavaApiLifecycleLine('FORGE_API_READY port=99999')).toBeNull();
    expect(parseJavaApiLifecycleLine('unrelated log output')).toBeNull();
  });
});

describe('PRD v1.1 Connectivity Validation (FR12a / FR12c)', () => {
  const validNow = Date.parse('2026-12-01T18:00:00.000Z');

  it('marks ONLINE only on HTTP 200 application/json with exact forge-server schema (ok and degraded)', () => {
    const okRes = validateRemoteHealthResponse(
      200,
      'application/json; charset=utf-8',
      JSON.stringify({
        service: 'forge-server',
        apiVersion: 1,
        status: 'ok',
        serverTime: '2026-12-01T18:00:10Z',
        services: { market: 'ok', assistant: 'ok' },
      }),
      { localNowMs: validNow },
    );
    expect(okRes.networkMode).toBe('ONLINE');
    expect(okRes.remoteStatus).toBe('ok');
    expect(okRes.marketService).toBe('ok');
    expect(okRes.copilotService).toBe('ok');
    expect(okRes.clockSkewDetected).toBe(false);

    const degradedRes = validateRemoteHealthResponse(
      200,
      'application/json',
      JSON.stringify({
        service: 'forge-server',
        apiVersion: 1,
        status: 'degraded',
        serverTime: '2026-12-01T18:00:10Z',
        services: { market: 'ok', assistant: 'down' },
      }),
      { localNowMs: validNow },
    );
    expect(degradedRes.networkMode).toBe('ONLINE');
    expect(degradedRes.remoteStatus).toBe('degraded');
    expect(degradedRes.marketService).toBe('ok');
    expect(degradedRes.copilotService).toBe('down');
  });

  it('rejects non-FORGE JSON (e.g. legacy {"remoteStatus":"ONLINE"}), real Cloudflare 502, 3xx redirects, 429, and HTML challenges as OFFLINE', () => {
    const nonForge = validateRemoteHealthResponse(
      200,
      'application/json',
      JSON.stringify({ remoteStatus: 'ONLINE' }),
    );
    expect(nonForge.networkMode).toBe('OFFLINE');
    expect(nonForge.offlineReason).toBe('invalid_response');

    // Exact observed Cloudflare response from https://api.zalupagriz.dev/api/v1/health
    const cf502 = validateRemoteHealthResponse(502, 'text/plain; charset=UTF-8', 'error code: 502');
    expect(cf502.networkMode).toBe('OFFLINE');
    expect(cf502.offlineReason).toBe('invalid_response');

    const cf530 = validateRemoteHealthResponse(530, 'text/html', '<html>Origin DNS error</html>');
    expect(cf530.networkMode).toBe('OFFLINE');

    const redirect302 = validateRemoteHealthResponse(302, 'text/html', '', {
      isOpaqueRedirect: true,
    });
    expect(redirect302.networkMode).toBe('OFFLINE');
    expect(redirect302.offlineReason).toBe('invalid_response');

    const rateLimited = validateRemoteHealthResponse(429, 'application/json', '{"error":"rate"}');
    expect(rateLimited.networkMode).toBe('OFFLINE');

    const htmlChallenge = validateRemoteHealthResponse(
      200,
      'text/html; charset=utf-8',
      '<!doctype html><title>Just a moment...</title>',
    );
    expect(htmlChallenge.networkMode).toBe('OFFLINE');
  });

  it('classifies unsupported apiVersion as OFFLINE (incompatible) and stops retries permanently', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(
      makeMockResponse(
        200,
        JSON.stringify({
          service: 'forge-server',
          apiVersion: 2,
          status: 'ok',
          serverTime: new Date().toISOString(),
          services: { market: 'ok', assistant: 'ok' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const updates: Array<{ mode: string; reason: string | null; stopped: boolean }> = [];
    const stop = startNonBlockingHealthMonitor((h) => {
      updates.push({
        mode: h.networkMode,
        reason: h.offlineReason,
        stopped: h.retriesStopped,
      });
    });

    await vi.advanceTimersByTimeAsync(10);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toEqual({ mode: 'OFFLINE', reason: 'incompatible', stopped: true });

    // Advance far past retry intervals — monitor MUST NOT poll again
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    stop();
  });

  it('detects clock_skew > 5 min without downgrading ONLINE status', () => {
    const skewed = validateRemoteHealthResponse(
      200,
      'application/json',
      JSON.stringify({
        service: 'forge-server',
        apiVersion: 1,
        status: 'ok',
        serverTime: '2026-12-01T18:10:00Z',
        services: { market: 'ok', assistant: 'ok' },
      }),
      { localNowMs: validNow },
    );
    expect(skewed.networkMode).toBe('ONLINE');
    expect(skewed.clockSkewDetected).toBe(true);
  });

  it('uses GET /api/v1/health?_t=<ts> with redirect: manual and aborts at 3s timeout', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation(
      (_url: string, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const promise = probeRemoteServerHealth('https://api.zalupagriz.dev///');
    expect(normalizeApiBaseUrl('https://api.zalupagriz.dev///')).toBe('https://api.zalupagriz.dev');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/api\.zalupagriz\.dev\/api\/v1\/health\?_t=\d+$/),
      expect.objectContaining({ method: 'GET', redirect: 'manual', cache: 'no-store' }),
    );

    await vi.advanceTimersByTimeAsync(HEALTH_TIMEOUT_MS + 10);
    const res = await promise;
    expect(res.networkMode).toBe('OFFLINE');
    expect(res.offlineReason).toBe('unreachable');
  });

  it('caps exponential retry backoff at 60s when OFFLINE', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    const retries: Array<number | null> = [];
    const stop = startNonBlockingHealthMonitor((h) => {
      retries.push(h.retryInSeconds);
    });

    await vi.advanceTimersByTimeAsync(10);
    expect(retries[0]).toBe(INITIAL_RETRY_MS / 1000); // 4s
    await vi.advanceTimersByTimeAsync(4000);
    expect(retries[1]).toBe(8);
    await vi.advanceTimersByTimeAsync(8000);
    expect(retries[2]).toBe(16);
    await vi.advanceTimersByTimeAsync(16000);
    expect(retries[3]).toBe(32);
    await vi.advanceTimersByTimeAsync(32000);
    expect(retries[4]).toBe(MAX_RETRY_MS / 1000); // 60s cap
    await vi.advanceTimersByTimeAsync(60000);
    expect(retries[5]).toBe(MAX_RETRY_MS / 1000);

    stop();
  });
});

describe('Claude PR #6 API Contract Query Builder, CompatibilityReport & IPC Proxy', () => {
  it('builds exact Claude PR #6 range/eq/compatibleWith catalog query strings', () => {
    const qs = buildCatalogSearchQuery(
      {
        ...DEFAULT_FILTERS,
        category: 'GPU',
        query: 'RTX',
        maxLengthMm: 310,
        minVramGb: 16,
        compatibleOnly: true,
        sortBy: 'power_desc',
      },
      'build-123',
    );
    const params = new URLSearchParams(qs);
    expect(params.get('category')).toBe('GPU');
    expect(params.get('q')).toBe('RTX');
    expect(params.getAll('range')).toEqual(['lengthMm::310', 'vramGb:16:']);
    expect(params.get('compatibleWith')).toBe('build-123');
    expect(params.get('sort')).toBe('tdpW');
    expect(params.get('desc')).toBe('true');
  });

  it('parses authoritative Claude PR #6 CompatibilityReport and rejects malformed payloads', () => {
    const valid = parseClaudeCompatibilityReport(
      {
        overall: 'CONFLICT',
        complete: true,
        missingCategories: [],
        verifiedCompatible: false,
        unverifiedComponentIds: ['cpu-r7-7800x3d'],
        results: [
          {
            ruleId: 'CPU_MOBO_SOCKET',
            status: 'CONFLICT',
            message: 'Несумісний сокет AM5 vs LGA1700',
            affectedIds: ['cpu-r7-7800x3d', 'mb-x670e-proart'],
          },
        ],
      },
      DEFAULT_DEMO_BUILD.slots,
      DEMO_CATALOG,
    );
    expect(valid).not.toBeNull();
    expect(valid?.authority).toBe('JAVA_API');
    expect(valid?.overallStatus).toBe('CONFLICT');
    expect(valid?.issues[0].affectedSlots).toEqual(['CPU', 'MOTHERBOARD']);

    expect(
      parseClaudeCompatibilityReport({ overall: 'PASS', results: [{}] }, DEFAULT_DEMO_BUILD.slots, DEMO_CATALOG),
    ).toBeNull();
  });

  it('safely falls back to DEMO_CATALOG and DEMO_FIXTURE_PREVIEW when Electron IPC proxy returns malformed payloads', async () => {
    window.forgeBridge = {
      getApiBaseUrl: async () => 'http://127.0.0.1:18742/api/v1',
      localApiRequest: vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        bodyText: JSON.stringify({ items: [{ id: 'bad', name: 'bad', category: 'CPU', specs: [], offer: [] }] }),
        contentType: 'application/json',
      }),
      openExternalUrl: async () => ({ ok: true }),
      platform: 'linux',
    };

    const catalog = await loadCatalog(true);
    expect(catalog).toBe(DEMO_CATALOG);

    const validation = await fetchBuildCompatibilityWithFallback(
      DEFAULT_DEMO_BUILD.id,
      DEFAULT_DEMO_BUILD.slots,
      DEMO_CATALOG,
      true,
    );
    expect(validation.authority).toBe('DEMO_FIXTURE_PREVIEW');

    // Combined probe verifies local Java health independently of remote server
    window.forgeBridge.localApiRequest = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      bodyText: JSON.stringify({ status: 'ok', apiVersion: 1 }),
      contentType: 'application/json',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(makeMockResponse(502, 'error code: 502', 'text/plain')),
    );
    const combined = await probeServiceHealth('https://api.zalupagriz.dev');
    expect(combined.localJavaAvailable).toBe(true);
    expect(combined.networkMode).toBe('OFFLINE');
  });
});
