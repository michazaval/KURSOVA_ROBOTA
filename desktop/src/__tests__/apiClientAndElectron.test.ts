import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCatalogSearchQuery,
  fetchJavaCompatibleIds,
  loadJavaCatalog,
  parseBuildView,
  parseClaudeCompatibilityReport,
  parseJavaComponentToDto,
  probeLocalJavaCore,
  resetJavaSyncCacheForTests,
  syncBuildAndFetchCompatibility,
} from '../data/apiClient';
import {
  createEmptyBuild,
  pickStarterSlotsFromCatalog,
  slotsToEntries,
} from '../data/buildSchema';
import { DEFAULT_FILTERS } from '../store/useForgeStore';
import {
  createSecureWebPreferences,
  isAllowedLocalApiPath,
  isAllowedNavigationUrl,
  isSafeExternalUrl,
  parseJavaApiLifecycleLine,
  parseSafePort,
} from '../../electron/security';
import type { PCBuildDto } from '../types/domain';
import { createMockJavaBridge, RAW_JAVA_CATALOG_ITEMS, TEST_CATALOG } from './testFixtures';

afterEach(() => {
  vi.restoreAllMocks();
  resetJavaSyncCacheForTests();
  delete window.forgeBridge;
});

describe('Electron Security & Local Loopback IPC Guards', () => {
  it('enforces sandbox:true, contextIsolation:true, nodeIntegration:false', () => {
    const prefs = createSecureWebPreferences('/app/out/electron/preload.cjs');
    expect(prefs.sandbox).toBe(true);
    expect(prefs.contextIsolation).toBe(true);
    expect(prefs.nodeIntegration).toBe(false);
    expect(prefs.webSecurity).toBe(true);
  });

  it('allows only safe credential-free https:// external URLs', () => {
    expect(isSafeExternalUrl('https://rozetka.com.ua/item/123')).toBe(true);
    expect(isSafeExternalUrl('http://rozetka.com.ua/item/123')).toBe(false);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeExternalUrl('https://user:pass@rozetka.com.ua/item')).toBe(false);
  });

  it('restricts navigation to bundled dist/ file:// or localhost dev server and blocks UNC file://', () => {
    const allowedIndex = 'file:///app/dist/index.html';
    expect(isAllowedNavigationUrl('file:///app/dist/index.html', allowedIndex, undefined)).toBe(true);
    expect(isAllowedNavigationUrl('file://attacker/app/dist/index.html', allowedIndex, undefined)).toBe(
      false,
    );
    expect(isAllowedNavigationUrl('file:///etc/passwd', allowedIndex, undefined)).toBe(false);
    expect(isAllowedNavigationUrl('https://evil.example', allowedIndex, undefined)).toBe(false);
    expect(
      isAllowedNavigationUrl('http://localhost:5173/', allowedIndex, 'http://localhost:5173'),
    ).toBe(true);
  });

  it('validates local API path strictly against traversal, fragments, and non-/api/v1 paths', () => {
    expect(isAllowedLocalApiPath('/api/v1/health')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components?category=CPU&limit=500')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/../admin')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/%2e%2e/admin')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/health#frag')).toBe(false);
    expect(isAllowedLocalApiPath('http://127.0.0.1/api/v1/health')).toBe(false);
  });

  it('parses safe loopback ports and Java lifecycle lines cleanly', () => {
    expect(parseSafePort('18742', 18742)).toBe(18742);
    expect(parseSafePort('0', 18742)).toBe(18742);
    expect(parseSafePort('99999', 18742)).toBe(18742);
    expect(parseSafePort('abc', 18742)).toBe(18742);
    expect(parseJavaApiLifecycleLine('FORGE_API_READY port=19001')).toEqual({
      event: 'READY',
      port: 19001,
    });
    expect(parseJavaApiLifecycleLine('FORGE_API_FAILED reason=Port in use')).toEqual({
      event: 'FAILED',
      reason: 'Port in use',
    });
    expect(parseJavaApiLifecycleLine('INFO Spring started')).toBeNull();
  });
});

describe('Claude PR #6 Java Contract Alignment (Offline-Local Only)', () => {
  it('probes GET /api/v1/health strictly checking status === UP and apiVersion === "1"', async () => {
    expect(await probeLocalJavaCore()).toBe(false);

    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;
    expect(await probeLocalJavaCore()).toBe(true);

    window.forgeBridge = {
      ...mock.bridge,
      localApiRequest: async () => ({
        ok: true,
        status: 200,
        contentType: 'application/json',
        bodyText: JSON.stringify({ status: 'DOWN', apiVersion: '1' }),
      }),
    };
    expect(await probeLocalJavaCore()).toBe(false);

    window.forgeBridge = {
      ...mock.bridge,
      localApiRequest: async () => ({
        ok: true,
        status: 200,
        contentType: 'application/json',
        bodyText: JSON.stringify({ status: 'UP', apiVersion: '2' }),
      }),
    };
    expect(await probeLocalJavaCore()).toBe(false);
  });

  it('loads authentic flat polymorphic PR #6 catalog and returns explicit error (no demo fallback) on failure', async () => {
    const noBridge = await loadJavaCatalog();
    expect(noBridge.ok).toBe(false);

    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;
    const loaded = await loadJavaCatalog();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.items).toHaveLength(RAW_JAVA_CATALOG_ITEMS.length);
      expect(loaded.items.every((c) => c.dataSource === 'JAVA_API')).toBe(true);
      const ram = loaded.items.find((c) => c.id === 'ram-gskill-32-ddr5');
      expect(ram?.specs.capacityGb).toBe(32);
      const cooler = loaded.items.find((c) => c.id === 'cooler-arctic-lf3-360');
      expect(cooler?.specs.coolerType).toBe('AIO');
    }

    // Broken payload fails cleanly without silent fallback
    window.forgeBridge = {
      ...mock.bridge,
      localApiRequest: async () => ({ ok: false, status: 500, bodyText: '', contentType: null }),
    };
    const failed = await loadJavaCatalog();
    expect(failed.ok).toBe(false);

    expect(parseJavaComponentToDto({ id: 'bad', category: 'INVALID' })).toBeNull();
  });

  it('builds query strings matching exact PR #6 Component.putSpecs() keys', () => {
    const ramQs = buildCatalogSearchQuery(
      { ...DEFAULT_FILTERS, category: 'MEMORY', memoryTypeFilter: 'DDR5', minRamCapacityGb: 32 },
      'b-1',
    );
    expect(ramQs).toContain('eq=memoryType%3ADDR5');
    expect(ramQs).toContain('range=totalCapacityGb%3A32%3A');

    const psuQs = buildCatalogSearchQuery({
      ...DEFAULT_FILTERS,
      category: 'PSU',
      minWattageW: 850,
      sortBy: 'power_desc',
    });
    expect(psuQs).toContain('range=wattage%3A850%3A');
    expect(psuQs).toContain('sort=wattage');
    expect(psuQs).toContain('desc=true');

    const coolerQs = buildCatalogSearchQuery({
      ...DEFAULT_FILTERS,
      category: 'COOLER',
      coolerTypeFilter: 'AIO_360',
      maxCoolerHeightMm: 165,
      compatibleOnly: true,
    }, 'b-42');
    expect(coolerQs).toContain('eq=coolerType%3AAIO');
    expect(coolerQs).toContain('range=heightMm%3A%3A165');
    expect(coolerQs).toContain('compatibleWith=b-42');
  });

  it('parses BuildView and CompatibilityReport enforcing strict verifiedCompatible & PowerRule evidence.estimatedDrawW', () => {
    expect(parseBuildView({ build: { id: 'b-1', revision: 0, entries: [] }, compatibility: {} })).not.toBeNull();
    expect(parseBuildView({ id: 'flat-not-view', revision: 0 })).toBeNull();

    const slots = pickStarterSlotsFromCatalog(TEST_CATALOG, 'balanced');
    const report = parseClaudeCompatibilityReport(
      {
        overall: 'PASS',
        complete: true,
        missingCategories: [],
        verifiedCompatible: true,
        unverifiedComponentIds: ['cpu-ryzen-7-7800x3d'],
        results: [
          {
            ruleId: 'power',
            status: 'PASS',
            message: 'OK',
            affectedIds: ['psu-seasonic-1000-atx31'],
            evidence: { estimatedDrawW: '415' },
          },
        ],
      },
      slots,
      TEST_CATALOG,
      slotsToEntries(slots),
    );
    expect(report).not.toBeNull();
    expect(report?.authority).toBe('JAVA_API');
    expect(report?.estimatedPowerW).toBe(415);
    // Strict PR #6 rule: non-empty unverifiedComponentIds forces verifiedCompatible = false
    expect(report?.verifiedCompatible).toBe(false);
  });

  it('syncs builds via BuildView, pre-checks unknown IDs without orphan POST, serializes concurrency, and queries compatibleWith', async () => {
    const mock = createMockJavaBridge();
    const spy = vi.fn(mock.bridge.localApiRequest);
    window.forgeBridge = { ...mock.bridge, localApiRequest: spy };

    const slots = pickStarterSlotsFromCatalog(TEST_CATALOG, 'balanced');
    const validBuild: PCBuildDto = {
      ...createEmptyBuild('FORGE Sync Test'),
      id: 'build-sync-01',
      slots,
      entries: slotsToEntries(slots),
    };

    // 1. Unknown component ID aborts BEFORE calling POST /api/v1/builds (zero orphan files!)
    const badBuild: PCBuildDto = {
      ...validBuild,
      id: 'build-orphan-guard',
      entries: [{ componentId: 'ghost-component-id', category: 'CPU', quantity: 1 }],
    };
    const orphanRes = await syncBuildAndFetchCompatibility(badBuild, TEST_CATALOG);
    expect(orphanRes.ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();

    // 2. Concurrent syncs for same build.id serialize cleanly (only 1 POST /api/v1/builds)
    const [r1, r2] = await Promise.all([
      syncBuildAndFetchCompatibility(validBuild, TEST_CATALOG),
      syncBuildAndFetchCompatibility({ ...validBuild, name: 'FORGE Renamed' }, TEST_CATALOG),
    ]);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    const postCalls = spy.mock.calls.filter(
      ([req]) => req.method === 'POST' && req.path === '/api/v1/builds',
    );
    expect(postCalls).toHaveLength(1);
    const patchCalls = spy.mock.calls.filter(([req]) => req.method === 'PATCH');
    expect(patchCalls.length).toBeGreaterThanOrEqual(1);

    // 3. Query Java compatibleWith What-If (AM5 motherboard rejects LGA1700 CPU & AM4 CPU)
    if (r2.ok) {
      const compatCpus = await fetchJavaCompatibleIds('CPU', r2.remoteBuildId);
      expect(compatCpus?.has('cpu-ryzen-7-7800x3d')).toBe(true);
      expect(compatCpus?.has('cpu-intel-i7-14700k')).toBe(false);
      expect(compatCpus?.has('cpu-ryzen-5-5600')).toBe(false);
    }

    // 4. Aborted signal cancels cleanly
    const ac = new AbortController();
    ac.abort();
    const aborted = await syncBuildAndFetchCompatibility(validBuild, TEST_CATALOG, ac.signal);
    expect(aborted.ok).toBe(false);
  });
});
