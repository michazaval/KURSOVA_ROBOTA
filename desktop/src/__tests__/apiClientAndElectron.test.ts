import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCatalogSearchQuery,
  fetchJavaBuildBudget,
  fetchJavaCompatibleIds,
  fetchJavaComponentPrices,
  importJavaPricesCsv,
  loadJavaCatalog,
  loadJavaLocalPrices,
  parseBuildView,
  parseClaudeCompatibilityReport,
  parseJavaBudgetEvaluation,
  parseJavaComponentToDto,
  probeLocalJavaCore,
  requestJavaRecommendation,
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
  isAllowedLoopbackDevUrl,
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

describe('Electron Security & Local Loopback IPC Guards (P1-3)', () => {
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

  it('restricts dev renderer URL to loopback HTTP origins and blocks remote/UNC navigation', () => {
    expect(isAllowedLoopbackDevUrl('http://localhost:5173')).toBe(true);
    expect(isAllowedLoopbackDevUrl('http://127.0.0.1:5173')).toBe(true);
    expect(isAllowedLoopbackDevUrl('https://evil.example')).toBe(false);
    expect(isAllowedLoopbackDevUrl('http://user:pass@localhost:5173')).toBe(false);

    const allowedIndex = 'file:///app/dist/index.html';
    expect(isAllowedNavigationUrl('file:///app/dist/index.html', allowedIndex, undefined)).toBe(true);
    expect(isAllowedNavigationUrl('file://attacker/app/dist/index.html', allowedIndex, undefined)).toBe(
      false,
    );
    expect(isAllowedNavigationUrl('file:///etc/passwd', allowedIndex, undefined)).toBe(false);
    expect(isAllowedNavigationUrl('https://evil.example', allowedIndex, 'https://evil.example')).toBe(
      false,
    );
    expect(
      isAllowedNavigationUrl('http://localhost:5173/', allowedIndex, 'http://localhost:5173'),
    ).toBe(true);
  });

  it('strictly allowlists offline local API routes (allows FR02 catalog CRUD/import/export; blocks /api/v1/network*, traversal, unlisted methods)', () => {
    expect(isAllowedLocalApiPath('/api/v1/health', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components?category=CPU&limit=500', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components', 'POST')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components/cpu-ryzen-7-7800x3d', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components/cpu-ryzen-7-7800x3d', 'PUT')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components/cpu-ryzen-7-7800x3d', 'DELETE')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/import?mode=ADD_ONLY', 'POST')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/import?mode=UPSERT', 'POST')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/catalog/export', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/recommendations', 'POST')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/guides', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/guides/beginner-first-build', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/guides/beginner-first-build/progress?buildId=b-1', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/glossary', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/glossary?q=socket', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/glossary/socket', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/prices', 'GET')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/prices/import', 'POST')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/builds', 'POST')).toBe(true);
    expect(isAllowedLocalApiPath('/api/v1/builds/b-1/items', 'POST')).toBe(true);

    // Blocked routes for PRD v1.2 offline-only security
    expect(isAllowedLocalApiPath('/api/v1/network', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/network/check', 'POST')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components', 'DELETE')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components', 'PUT')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components/.', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components/id;x=1', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/catalog/components/a/b', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/catalog/import', 'DELETE')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/catalog/export', 'POST')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/guides', 'POST')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/guides/beginner-first-build', 'DELETE')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/guides/.', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/guides/./progress', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/guides/a;x=1', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/glossary', 'POST')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/glossary/.', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/../admin', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/%2e%2e/admin', 'GET')).toBe(false);
    expect(isAllowedLocalApiPath('/api/v1/health#frag', 'GET')).toBe(false);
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
      apiRequest: async () => ({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'DOWN', apiVersion: '1' }),
      }),
    };
    expect(await probeLocalJavaCore()).toBe(false);

    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async () => ({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'UP', apiVersion: '2' }),
      }),
    };
    expect(await probeLocalJavaCore()).toBe(false);
  });

  it('loads authentic flat polymorphic PR #6 catalog (incl. verification, storageInterface, capacityPerModuleGb) and fails cleanly without fallback', async () => {
    const noBridge = await loadJavaCatalog();
    expect(noBridge.ok).toBe(false);

    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;
    const loaded = await loadJavaCatalog();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.items).toHaveLength(RAW_JAVA_CATALOG_ITEMS.length);
      expect(loaded.items.every((c) => c.dataSource === 'JAVA_API')).toBe(true);
      expect(loaded.items.every((c) => c.verification === 'VERIFIED')).toBe(true);
      const ram = loaded.items.find((c) => c.id === 'ram-gskill-32-ddr5');
      expect(ram?.specs.capacityGb).toBe(32);
      const ssd = loaded.items.find((c) => c.id === 'ssd-samsung-990-pro-2tb');
      expect(ssd?.specs.storageInterface).toBe('NVME_M2');
      const cooler = loaded.items.find((c) => c.id === 'cooler-arctic-lf3-360');
      expect(cooler?.specs.coolerType).toBe('AIO');
      expect(cooler?.specs.radiatorSizeMm).toBe(360);
    }

    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async () => ({ status: 500, body: '', contentType: null }),
    };
    const failed = await loadJavaCatalog();
    expect(failed.ok).toBe(false);

    // Load & import Java local prices (GET /api/v1/prices, POST /api/v1/prices/import)
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        if (req.method === 'GET' && req.path === '/api/v1/prices') {
          return {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              rows: 1,
              pricedComponents: 1,
              best: {
                'cpu-ryzen-7-7800x3d': {
                  unitPriceUah: 18499.5,
                  source: 'LOCAL',
                  asOf: '2026-12-01T00:00:00Z',
                  availability: null,
                  merchant: 'Rozetka',
                  productUrl: 'https://rozetka.com.ua/p1',
                  possiblyOutdated: false,
                },
              },
            }),
          };
        }
        return mock.bridge.apiRequest(req);
      },
    };
    const pricesRes = await loadJavaLocalPrices();
    expect(pricesRes.ok).toBe(true);
    if (pricesRes.ok) {
      expect(pricesRes.records).toHaveLength(1);
      expect(pricesRes.records[0].priceUah).toBe(18499.5);
      expect(pricesRes.records[0].observedAt).toBe('2026-12-01');
    }
    const imp = await importJavaPricesCsv(
      'componentId;priceUah;seller;url;observedAt\ncpu-ryzen-7-7800x3d;18499.50;Rozetka;;2026-12-01',
    );
    expect(imp.ok).toBe(true);

    expect(parseJavaComponentToDto({ id: 'bad', category: 'INVALID' })).toBeNull();
  });

  it('fetches authoritative Java GET /builds/{id}/budget and GET /prices/{componentId} seller breakdown (#26)', async () => {
    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;

    // Import multi-seller prices for the same component
    const csv = [
      'componentId;priceUah;seller;url;observedAt',
      'cpu-ryzen-7-7800x3d;19500.00;Rozetka;https://rozetka.com.ua/cpu;2026-12-01',
      'cpu-ryzen-7-7800x3d;18250.50;Telemart;https://telemart.ua/cpu;2026-10-01',
      'gpu-rtx-4070-super;28000.00;Telemart;https://telemart.ua/gpu;2026-11-30',
    ].join('\n');
    const imp = await importJavaPricesCsv(csv);
    expect(imp.ok).toBe(true);

    // Multi-seller breakdown sorted lowest UAH first
    const offers = await fetchJavaComponentPrices('cpu-ryzen-7-7800x3d');
    expect(offers).toHaveLength(2);
    expect(offers[0].seller).toBe('Telemart');
    expect(offers[0].priceUah).toBe(18250.5);
    expect(offers[1].seller).toBe('Rozetka');

    // Sync a 2-part build and query authoritative Java /budget
    const twoPartBuild: PCBuildDto = {
      ...createEmptyBuild('FORGE Budget API Test'),
      id: 'build-budget-api-1',
      slots: {
        CPU: 'cpu-ryzen-7-7800x3d',
        MOTHERBOARD: null,
        MEMORY: null,
        GPU: 'gpu-rtx-4070-super',
        STORAGE: null,
        PSU: null,
        CASE: null,
        COOLER: null,
      },
      entries: [
        { componentId: 'cpu-ryzen-7-7800x3d', category: 'CPU', quantity: 1 },
        { componentId: 'gpu-rtx-4070-super', category: 'GPU', quantity: 1 },
      ],
    };
    const synced = await syncBuildAndFetchCompatibility(twoPartBuild, TEST_CATALOG);
    expect(synced.ok).toBe(true);
    if (!synced.ok) return;

    // FITS with aged LOCAL price warning
    const fits = await fetchJavaBuildBudget(synced.remoteBuildId, 50000);
    expect(fits.ok).toBe(true);
    if (fits.ok) {
      expect(fits.evaluation.authority).toBe('JAVA_API');
      expect(fits.evaluation.pricesAvailable).toBe(true);
      expect(fits.evaluation.fitStatus).toBe('FITS');
      expect(fits.evaluation.knownTotalUah).toBe(46250.5);
      expect(fits.evaluation.hasAgedLocalPrices).toBe(true);
      expect(fits.evaluation.qualifierUk).toContain('може бути неактуальною');
    }

    // OVER when budget is below known total
    const over = await fetchJavaBuildBudget(synced.remoteBuildId, 40000);
    expect(over.ok).toBe(true);
    if (over.ok) {
      expect(over.evaluation.fitStatus).toBe('OVER');
      expect(over.evaluation.knownTotalUah).toBe(46250.5);
    }

    // UNKNOWN with knownTotalUah: null NEVER invents 0 ₴
    const zeroParsed = parseJavaBudgetEvaluation({
      budgetUah: 50000,
      status: 'UNKNOWN',
      knownTotalUah: null,
      unpricedLineCount: 2,
      unpricedComponentIds: ['cpu-ryzen-7-7800x3d', 'gpu-rtx-4070-super'],
      pricesAvailable: false,
      provenance: {
        allLive: false,
        includesLocal: false,
        oldestLocalObservedAt: null,
        anyPossiblyOutdated: false,
        includesStale: false,
        oldestStaleObservedAt: null,
        includesManual: false,
        earliestManualEnteredAt: null,
      },
      lines: [],
    });
    expect(zeroParsed?.pricesAvailable).toBe(false);
    expect(zeroParsed?.fitStatus).toBe('UNKNOWN');
    expect(zeroParsed?.qualifierUk).toBe('бюджет не перевірено — немає цін');
  });

  it('builds query strings matching exact PR #6 Component.putSpecs() keys incl. storageInterface', () => {
    const ramQs = buildCatalogSearchQuery(
      { ...DEFAULT_FILTERS, category: 'MEMORY', memoryTypeFilter: 'DDR5', minRamCapacityGb: 32 },
      'b-1',
    );
    expect(ramQs).toContain('eq=memoryType%3ADDR5');
    expect(ramQs).toContain('range=totalCapacityGb%3A32%3A');

    const storageQs = buildCatalogSearchQuery({
      ...DEFAULT_FILTERS,
      category: 'STORAGE',
      minStorageCapacityGb: 2000,
      storageInterfaceFilter: 'NVME_M2',
    });
    expect(storageQs).toContain('range=capacityGb%3A2000%3A');
    expect(storageQs).toContain('eq=storageInterface%3ANVME_M2');

    const coolerQs = buildCatalogSearchQuery(
      {
        ...DEFAULT_FILTERS,
        category: 'COOLER',
        coolerTypeFilter: 'AIO_360',
        maxCoolerHeightMm: 165,
        compatibleOnly: true,
      },
      'b-42',
    );
    expect(coolerQs).toContain('eq=coolerType%3AAIO');
    expect(coolerQs).toContain('range=heightMm%3A%3A165');
    expect(coolerQs).toContain('compatibleWith=b-42');
  });

  it('parses CompatibilityReport reading authoritative estimatedPowerDrawW (null stays null, never fabricated)', () => {
    expect(parseBuildView({ build: { id: 'b-1', revision: 0, entries: [] }, compatibility: {} })).not.toBeNull();
    expect(parseBuildView({ id: 'flat-not-view', revision: 0 })).toBeNull();

    const slots = pickStarterSlotsFromCatalog(TEST_CATALOG, 'balanced');
    const knownPower = parseClaudeCompatibilityReport(
      {
        overall: 'PASS',
        complete: true,
        missingCategories: [],
        verifiedCompatible: true,
        unverifiedComponentIds: ['cpu-ryzen-7-7800x3d'],
        estimatedPowerDrawW: 415,
        results: [],
      },
      slots,
      TEST_CATALOG,
      slotsToEntries(slots),
    );
    expect(knownPower?.estimatedPowerW).toBe(415);
    expect(knownPower?.recommendedPsuW).toBe(550);
    expect(knownPower?.verifiedCompatible).toBe(false);

    // When Java reports estimatedPowerDrawW: null, frontend MUST NOT invent a wattage
    const unknownPower = parseClaudeCompatibilityReport(
      {
        overall: 'UNKNOWN',
        complete: true,
        missingCategories: [],
        verifiedCompatible: false,
        unverifiedComponentIds: [],
        estimatedPowerDrawW: null,
        results: [
          {
            ruleId: 'power',
            status: 'UNKNOWN',
            message: 'Невідоме споживання',
            affectedIds: ['psu-seasonic-1000-atx31'],
            evidence: { 'estimatedDrawW(known)': '220' },
          },
        ],
      },
      slots,
      TEST_CATALOG,
      slotsToEntries(slots),
    );
    expect(unknownPower?.estimatedPowerW).toBeNull();
    expect(unknownPower?.recommendedPsuW).toBeNull();
  });

  it('reuses the persisted Java build after a stale revision', async () => {
    const mock = createMockJavaBridge();
    let failNextRename = true;
    const spy = vi.fn(async (req: Parameters<typeof mock.bridge.apiRequest>[0]) => {
      if (req.method === 'PATCH' && failNextRename) {
        failNextRename = false;
        return { status: 409, contentType: 'application/problem+json', body: '{"code":"stale-build"}' };
      }
      return mock.bridge.apiRequest(req);
    });
    window.forgeBridge = { ...mock.bridge, apiRequest: spy };
    const build = { ...createEmptyBuild('First name'), id: 'build-stale-retry' };
    const first = await syncBuildAndFetchCompatibility(build, TEST_CATALOG);
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(first.errorUk);

    const edited = { ...build, name: 'Updated name' };
    expect((await syncBuildAndFetchCompatibility(edited, TEST_CATALOG)).ok).toBe(false);
    const retried = await syncBuildAndFetchCompatibility(edited, TEST_CATALOG);
    expect(retried).toMatchObject({ ok: true, remoteBuildId: first.remoteBuildId });
    expect(spy.mock.calls.filter(([req]) => req.method === 'POST' && req.path === '/api/v1/builds'))
      .toHaveLength(1);
  });

  it('syncs builds via BuildView, guards blank names against HTTP 400, serializes concurrency, and calls POST /api/v1/recommendations', async () => {
    const mock = createMockJavaBridge();
    const spy = vi.fn(mock.bridge.apiRequest);
    window.forgeBridge = { ...mock.bridge, apiRequest: spy };

    const slots = pickStarterSlotsFromCatalog(TEST_CATALOG, 'balanced');
    const validBuild: PCBuildDto = {
      ...createEmptyBuild('FORGE Sync Test'),
      id: 'build-sync-01',
      slots,
      entries: slotsToEntries(slots),
    };

    // 1. Unknown component ID aborts BEFORE calling POST /api/v1/builds
    const badBuild: PCBuildDto = {
      ...validBuild,
      id: 'build-orphan-guard',
      entries: [{ componentId: 'ghost-component-id', category: 'CPU', quantity: 1 }],
    };
    const orphanRes = await syncBuildAndFetchCompatibility(badBuild, TEST_CATALOG);
    expect(orphanRes.ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();

    // 2. Concurrent syncs + blank name fallback (never sends blank "" to PATCH)
    const [r1, r2] = await Promise.all([
      syncBuildAndFetchCompatibility(validBuild, TEST_CATALOG),
      syncBuildAndFetchCompatibility({ ...validBuild, name: '   ' }, TEST_CATALOG),
    ]);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    const postCalls = spy.mock.calls.filter(
      ([req]) => req.method === 'POST' && req.path === '/api/v1/builds',
    );
    expect(postCalls).toHaveLength(1);

    // 3. Query Java compatibleWith What-If
    if (r2.ok) {
      const compatCpus = await fetchJavaCompatibleIds('CPU', r2.remoteBuildId);
      expect(compatCpus?.has('cpu-ryzen-7-7800x3d')).toBe(true);
      expect(compatCpus?.has('cpu-intel-i7-14700k')).toBe(false);
    }

    // 4. Call POST /api/v1/recommendations (FR09 P0-3)
    const rec = await requestJavaRecommendation('WORKSTATION', 85000);
    expect(rec.ok).toBe(true);
    if (rec.ok) {
      expect(rec.data.purpose).toBe('WORKSTATION');
      expect(rec.data.entries.length).toBe(8);
      expect(rec.data.budgetVerified).toBe(false);
      expect(rec.data.notes.length).toBeGreaterThan(0);
    }
  });
});
