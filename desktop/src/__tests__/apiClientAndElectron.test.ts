import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HEALTH_TIMEOUT_MS,
  INITIAL_RETRY_MS,
  loadCatalog,
  MAX_RETRY_MS,
  normalizeApiBaseUrl,
  probeServiceHealth,
  startNonBlockingHealthMonitor,
  validateBuildWithFallback,
} from '../data/apiClient';
import { DEFAULT_DEMO_BUILD, DEMO_CATALOG } from '../data/demoFixtures';
import {
  createSecureWebPreferences,
  isAllowedNavigationUrl,
  isSafeExternalUrl,
} from '../../electron/security';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Electron Security Guards (NFR04)', () => {
  it('allows only credential-free HTTPS external URLs', () => {
    expect(isSafeExternalUrl('https://telemart.ua/products/example')).toBe(true);
    expect(isSafeExternalUrl('http://telemart.ua/products/example')).toBe(false);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeExternalUrl('https://user:pass@example.com/item')).toBe(false);
    expect(isSafeExternalUrl('https://user@example.com/item')).toBe(false);
    expect(isSafeExternalUrl('not-a-url')).toBe(false);
  });

  it('blocks top-level navigation outside exact packaged dist/index.html or configured dev origin', () => {
    const packaged = 'file:///app/dist/index.html';
    expect(isAllowedNavigationUrl(packaged, packaged)).toBe(true);
    expect(isAllowedNavigationUrl('file:///etc/passwd', packaged)).toBe(false);
    expect(isAllowedNavigationUrl('https://evil.example.com', packaged)).toBe(false);
    expect(
      isAllowedNavigationUrl('http://127.0.0.1:5173/page', packaged, 'http://127.0.0.1:5173'),
    ).toBe(true);
    expect(
      isAllowedNavigationUrl('http://127.0.0.1:9999/other', packaged, 'http://127.0.0.1:5173'),
    ).toBe(false);
  });

  it('enforces strict Electron webPreferences sandbox flags', () => {
    const prefs = createSecureWebPreferences('/abs/preload.js');
    expect(prefs.contextIsolation).toBe(true);
    expect(prefs.nodeIntegration).toBe(false);
    expect(prefs.sandbox).toBe(true);
    expect(prefs.webSecurity).toBe(true);
    expect(prefs.webviewTag).toBe(false);
  });
});

describe('API Client Health, Timeout, Backoff & Runtime DTO Validation (FR12/NFR03/NFR04)', () => {
  it('normalizes trailing slashes before appending endpoints', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        remoteStatus: 'ONLINE',
        services: { market: 'UP', copilot: 'UP' },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await probeServiceHealth('http://127.0.0.1:18742/api/v1///');
    expect(normalizeApiBaseUrl('http://127.0.0.1:18742/api/v1///')).toBe(
      'http://127.0.0.1:18742/api/v1',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:18742/api/v1/health',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(res.networkMode).toBe('ONLINE');
    expect(res.localJavaAvailable).toBe(true);
  });

  it('aborts hung health requests at 3s timeout and returns OFFLINE without blocking', async () => {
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

    const promise = probeServiceHealth('http://127.0.0.1:18742/api/v1');
    await vi.advanceTimersByTimeAsync(HEALTH_TIMEOUT_MS + 10);
    const health = await promise;
    expect(health.networkMode).toBe('OFFLINE');
    expect(health.localJavaAvailable).toBe(false);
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
    expect(retries[5]).toBe(MAX_RETRY_MS / 1000); // stays capped at 60s

    stop();
  });

  it('rejects malformed Java API payloads (including malformed issue items & array specs) and safely falls back', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [{ id: 'x', name: 'x', category: 'CPU', specs: [], offer: [] }],
      }),
    );

    const catalog = await loadCatalog(true);
    expect(catalog).toBe(DEMO_CATALOG);

    // Malformed issues entry `{}` MUST be rejected instead of crashing UI
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          overallStatus: 'PASS',
          estimatedPowerW: 400,
          recommendedPsuW: 650,
          totalPriceUah: 50000,
          issues: [{}],
        }),
      }),
    );

    const validation = await validateBuildWithFallback(DEFAULT_DEMO_BUILD.slots, DEMO_CATALOG, true);
    expect(validation.authority).toBe('DEMO_FIXTURE_PREVIEW');
  });
});
