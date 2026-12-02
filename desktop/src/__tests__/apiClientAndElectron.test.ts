import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCatalogSearchQuery,
  fetchBuildCompatibilityWithFallback,
  fetchJavaCompatibleIds,
  HEALTH_TIMEOUT_MS,
  INITIAL_RETRY_MS,
  loadCatalog,
  MAX_RETRY_MS,
  normalizeApiBaseUrl,
  parseBuildView,
  parseClaudeCompatibilityReport,
  parseJavaComponentToDto,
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
  parseSafePort,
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
    expect(isAllowedLocalApiPath('/api/v1/%2e%2e/admin')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/health#frag')).toBe(false);
    expect(isAllowedLocalApiPath('http://evil.com/api/v1/health')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/health\r\nX-Inject: 1')).toBe(false);
    expect(parseSafePort('54321', 18742)).toBe(54321);
    expect(parseSafePort('99999', 18742)).toBe(18742);
    expect(parseSafePort('NaN', 18742)).toBe(18742);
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

describe('Claude PR #6 API Contract Query Builder, Flat Component Adapter, CompatibilityReport & IPC Sync', () => {
  it('builds exact Claude PR #6 putSpecs range/eq/compatibleWith/sort query strings across categories', () => {
    const gpuQs = buildCatalogSearchQuery(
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
    const gpuParams = new URLSearchParams(gpuQs);
    expect(gpuParams.get('category')).toBe('GPU');
    expect(gpuParams.get('q')).toBe('RTX');
    expect(gpuParams.getAll('range')).toEqual(['lengthMm::310', 'vramGb:16:']);
    expect(gpuParams.get('compatibleWith')).toBe('build-123');
    expect(gpuParams.get('sort')).toBe('boardPowerW');
    expect(gpuParams.get('desc')).toBe('true');

    const memParams = new URLSearchParams(
      buildCatalogSearchQuery({
        ...DEFAULT_FILTERS,
        category: 'MEMORY',
        memoryTypeFilter: 'DDR5',
        minRamCapacityGb: 32,
      }),
    );
    expect(memParams.getAll('eq')).toEqual(['memoryType:DDR5']);
    expect(memParams.getAll('range')).toEqual(['totalCapacityGb:32:']);

    const psuParams = new URLSearchParams(
      buildCatalogSearchQuery({
        ...DEFAULT_FILTERS,
        category: 'PSU',
        minWattageW: 850,
        sortBy: 'power_desc',
      }),
    );
    expect(psuParams.getAll('range')).toEqual(['wattage:850:']);
    expect(psuParams.get('sort')).toBe('wattage');

    const coolerParams = new URLSearchParams(
      buildCatalogSearchQuery({
        ...DEFAULT_FILTERS,
        category: 'COOLER',
        coolerTypeFilter: 'AIO_360',
        maxCoolerHeightMm: 165,
      }),
    );
    expect(coolerParams.getAll('eq')).toEqual(['coolerType:AIO']);
    expect(coolerParams.getAll('range')).toEqual(['heightMm::165']);
  });

  it('maps real flat polymorphic Claude PR #6 catalog.sample.json components cleanly in loadCatalog()', async () => {
    const javaSampleItems = [
      {
        category: 'CPU',
        id: 'demo-cpu-am5-8c',
        name: '[DEMO] AM5 8-core desktop CPU',
        manufacturer: 'Demo',
        verification: 'UNVERIFIED',
        socket: 'AM5',
        cores: 8,
        tdpW: 120,
      },
      {
        category: 'MEMORY',
        id: 'demo-ram-ddr5-2x16',
        name: '[DEMO] DDR5 32 GB kit (2x16)',
        manufacturer: 'Demo',
        verification: 'UNVERIFIED',
        memoryType: 'DDR5',
        modules: 2,
        capacityPerModuleGb: 16,
        speedMts: 6000,
      },
      {
        category: 'GPU',
        id: 'demo-gpu-high',
        name: '[DEMO] High-end graphics card',
        manufacturer: 'Demo',
        verification: 'UNVERIFIED',
        vramGb: 16,
        lengthMm: 336,
        boardPowerW: 320,
      },
      {
        category: 'PSU',
        id: 'demo-psu-850',
        name: '[DEMO] 850 W ATX 3.1 power supply',
        manufacturer: 'Demo',
        verification: 'UNVERIFIED',
        wattage: 850,
        efficiency: '80+ Gold',
        connectors: { PCIE_8PIN: 3, PCIE_12V_2X6: 1 },
      },
      {
        category: 'COOLER',
        id: 'demo-aio-240',
        name: '[DEMO] 240 mm AIO liquid cooler',
        manufacturer: 'Demo',
        verification: 'UNVERIFIED',
        coolerType: 'AIO',
        radiatorSizeMm: 240,
      },
      {
        category: 'MOTHERBOARD',
        id: 'demo-mb-am4-itx',
        name: '[DEMO] AM4 Mini-ITX board',
        manufacturer: 'Demo',
        verification: 'UNVERIFIED',
        socket: 'AM4',
        formFactor: 'MINI_ITX',
        memoryType: 'DDR4',
        m2Slots: 2,
        supportedCpuIds: ['demo-cpu-am4-6c'],
      },
    ];

    window.forgeBridge = {
      localApiRequest: vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        bodyText: JSON.stringify({ items: javaSampleItems, total: javaSampleItems.length }),
        contentType: 'application/json',
      }),
      openExternalUrl: async () => ({ ok: true }),
      platform: 'linux',
    };

    const loaded = await loadCatalog(true);
    expect(loaded).not.toBe(DEMO_CATALOG);
    expect(loaded).toHaveLength(6);
    expect(loaded[0].dataSource).toBe('JAVA_API');
    expect(loaded[0].offer.freshness).toBe('UNAVAILABLE');
    expect(loaded[0].offer.priceUah).toBeNull();
    expect(loaded[1].specs.capacityGb).toBe(32);
    expect(loaded[2].specs.tdpW).toBe(320);
    expect(loaded[3].specs.wattageW).toBe(850);
    expect(loaded[3].specs.atx31).toBe(true);
    expect(loaded[4].specs.coolerType).toBe('AIO');
    expect(loaded[4].specs.radiatorSizeMm).toBe(240);
    expect(loaded[5].specs.socket).toBe('AM4');
    expect(loaded[5].specs.formFactor).toBe('MINI_ITX');
    expect(loaded[5].specs.supportedCpuIds).toEqual(['demo-cpu-am4-6c']);
    expect(parseJavaComponentToDto({ id: 'broken' })).toBeNull();
  });

  it('parses Claude PR #6 CompatibilityReport, reads PowerRule evidence.estimatedDrawW, and enforces verifiedCompatible=false when unverified or incomplete', () => {
    const unverifiedPass = parseClaudeCompatibilityReport(
      {
        overall: 'PASS',
        complete: true,
        missingCategories: [],
        verifiedCompatible: true,
        unverifiedComponentIds: ['cpu-r7-7800x3d'],
        results: [
          {
            ruleId: 'power',
            status: 'PASS',
            message: 'Оціночне навантаження 52%',
            affectedIds: ['psu-rm850x'],
            evidence: { estimatedDrawW: 442 },
          },
        ],
      },
      DEFAULT_DEMO_BUILD.slots,
      DEMO_CATALOG,
    );
    expect(unverifiedPass).not.toBeNull();
    expect(unverifiedPass?.authority).toBe('JAVA_API');
    expect(unverifiedPass?.overallStatus).toBe('PASS');
    expect(unverifiedPass?.verifiedCompatible).toBe(false);
    expect(unverifiedPass?.estimatedPowerW).toBe(442);
    expect(unverifiedPass?.recommendedPsuW).toBe(600);

    const incompletePass = parseClaudeCompatibilityReport(
      {
        overall: 'PASS',
        complete: false,
        missingCategories: ['GPU'],
        verifiedCompatible: true,
        unverifiedComponentIds: [],
        results: [],
      },
      DEFAULT_DEMO_BUILD.slots,
      DEMO_CATALOG,
    );
    expect(incompletePass?.verifiedCompatible).toBe(false);

    expect(
      parseClaudeCompatibilityReport(
        { overall: 'PASS', results: [{}] },
        DEFAULT_DEMO_BUILD.slots,
        DEMO_CATALOG,
      ),
    ).toBeNull();
  });

  it('syncs builds via authentic PR #6 BuildView wrappers, aborts on 409 stale-build, and queries compatibleWith=<remoteBuildId>', async () => {
    expect(parseBuildView({ id: 'flat-invalid', revision: 0 })).toBeNull();

    const makeCompat = (overall = 'PASS') => ({
      overall,
      complete: true,
      missingCategories: [],
      verifiedCompatible: true,
      unverifiedComponentIds: [],
      results: [],
    });

    const calls: Array<{ method: string; path: string; body?: unknown }> = [];
    window.forgeBridge = {
      localApiRequest: vi.fn().mockImplementation(async (req) => {
        calls.push({ method: req.method, path: req.path, body: req.body });
        if (req.method === 'GET' && req.path === '/api/v1/health') {
          return {
            ok: true,
            status: 200,
            bodyText: JSON.stringify({
              status: 'UP',
              apiVersion: '1',
              catalogSize: 17,
              buildLoadProblems: [],
            }),
            contentType: 'application/json',
          };
        }
        if (req.method === 'GET' && req.path.startsWith('/api/v1/builds/') && !req.path.endsWith('/compatibility')) {
          return { ok: false, status: 404, bodyText: '{"code":"not-found"}', contentType: 'application/json' };
        }
        if (req.method === 'POST' && req.path === '/api/v1/builds') {
          return {
            ok: true,
            status: 201,
            bodyText: JSON.stringify({
              build: { id: 'srv-build-1', name: 'Test', revision: 0, entries: [] },
              compatibility: makeCompat('NOT_APPLICABLE'),
            }),
            contentType: 'application/json',
          };
        }
        if (req.method === 'POST' && req.path === '/api/v1/builds/srv-build-1/items') {
          return {
            ok: true,
            status: 200,
            bodyText: JSON.stringify({
              build: {
                id: 'srv-build-1',
                name: 'Test',
                revision: 1,
                entries: [{ componentId: 'cpu-r7-7800x3d', category: 'CPU', quantity: 1 }],
              },
              compatibility: makeCompat('PASS'),
            }),
            contentType: 'application/json',
          };
        }
        if (req.method === 'GET' && req.path.startsWith('/api/v1/catalog/components?')) {
          return {
            ok: true,
            status: 200,
            bodyText: JSON.stringify({ items: [{ id: 'gpu-4080s-proart' }], total: 1 }),
            contentType: 'application/json',
          };
        }
        return { ok: false, status: 500, bodyText: '', contentType: null };
      }),
      openExternalUrl: async () => ({ ok: true }),
      platform: 'linux',
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(makeMockResponse(502, 'error code: 502', 'text/plain')),
    );
    const combined = await probeServiceHealth('https://api.zalupagriz.dev');
    expect(combined.localJavaAvailable).toBe(true);
    expect(combined.networkMode).toBe('OFFLINE');

    const synced = await fetchBuildCompatibilityWithFallback(
      { ...DEFAULT_DEMO_BUILD, id: 'sync-test-build', entries: [DEFAULT_DEMO_BUILD.entries[0]] },
      DEMO_CATALOG,
      true,
    );
    expect(synced.validation.authority).toBe('JAVA_API');
    expect(synced.validation.verifiedCompatible).toBe(true);
    expect(synced.remoteBuildId).toBe('srv-build-1');
    expect(calls.some((c) => c.method === 'POST' && c.path === '/api/v1/builds')).toBe(true);
    expect(calls.some((c) => c.method === 'POST' && c.path === '/api/v1/builds/srv-build-1/items')).toBe(true);

    // Verify Java What-If compatibleWith query
    const compatIds = await fetchJavaCompatibleIds('GPU', 'srv-build-1');
    expect(compatIds?.has('gpu-4080s-proart')).toBe(true);
    expect(
      calls.some((c) => c.path.includes('compatibleWith=srv-build-1')),
    ).toBe(true);

    // Verify overlapping sync calls on same build.id are serialized cleanly (no concurrent expectedRevision race)
    let inFlight = 0;
    let maxInFlight = 0;
    window.forgeBridge.localApiRequest = vi.fn().mockImplementation(async (req) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 15));
      inFlight -= 1;
      if (req.method === 'GET' && req.path.startsWith('/api/v1/builds/')) {
        return {
          ok: true,
          status: 200,
          bodyText: JSON.stringify({
            build: { id: 'serial-srv', revision: 1, entries: [] },
            compatibility: makeCompat('PASS'),
          }),
          contentType: 'application/json',
        };
      }
      return {
        ok: true,
        status: 200,
        bodyText: JSON.stringify({
          build: { id: 'serial-srv', revision: 2, entries: [{ componentId: 'cpu-r7-7800x3d', quantity: 1 }] },
          compatibility: makeCompat('PASS'),
        }),
        contentType: 'application/json',
      };
    });
    const bSerial = { ...DEFAULT_DEMO_BUILD, id: 'serial-build', entries: [DEFAULT_DEMO_BUILD.entries[0]] };
    await Promise.all([
      fetchBuildCompatibilityWithFallback(bSerial, DEMO_CATALOG, true),
      fetchBuildCompatibilityWithFallback(bSerial, DEMO_CATALOG, true),
    ]);
    expect(maxInFlight).toBe(1);

    // Failed item mutation (409 stale-build) MUST abort and fall back without fetching /compatibility
    const abortCalls: string[] = [];
    window.forgeBridge.localApiRequest = vi.fn().mockImplementation(async (req) => {
      abortCalls.push(`${req.method} ${req.path}`);
      if (req.method === 'GET' && req.path.startsWith('/api/v1/builds/')) {
        return {
          ok: true,
          status: 200,
          bodyText: JSON.stringify({
            build: { id: 'srv-build-conflict', revision: 2, entries: [] },
            compatibility: makeCompat('NOT_APPLICABLE'),
          }),
          contentType: 'application/json',
        };
      }
      if (req.method === 'POST' && req.path.endsWith('/items')) {
        return { ok: false, status: 409, bodyText: '{"code":"stale-build"}', contentType: 'application/json' };
      }
      return { ok: true, status: 200, bodyText: JSON.stringify(makeCompat('PASS')), contentType: 'application/json' };
    });

    const aborted = await fetchBuildCompatibilityWithFallback(
      { ...DEFAULT_DEMO_BUILD, id: 'conflict-build', entries: [DEFAULT_DEMO_BUILD.entries[0]] },
      DEMO_CATALOG,
      true,
    );
    expect(aborted.validation.authority).toBe('DEMO_FIXTURE_PREVIEW');
    expect(aborted.remoteBuildId).toBeNull();
    expect(abortCalls.some((c) => c.endsWith('/compatibility'))).toBe(false);
  });
});
