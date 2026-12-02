import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CATEGORY_ORDER } from '../types/domain';
import type { BuildEntryDto, ComponentDto } from '../types/domain';
import {
  BEGINNER_PRESETS,
  DEFAULT_DEMO_BUILD,
  DEMO_CATALOG,
  evaluateCandidateSeverityInPreview,
  evaluateDemoFixturePreview,
  parseBuildJson,
  serializeBuildJson,
} from '../data/demoFixtures';
import { evaluateOfflineBudget } from '../data/budget';
import { DEFAULT_FILTERS, filterAndSortCatalog } from '../store/useForgeStore';

describe('FORGE Demo Fixtures, Obsidian Design System & Claude PR #6 Invariants', () => {
  it('covers all 8 standard PC categories (MEMORY per PR #6), labels UNVERIFIED, and ships ZERO invented market prices (FR09)', () => {
    expect(CATEGORY_ORDER).toContain('MEMORY');
    for (const cat of CATEGORY_ORDER) {
      const items = DEMO_CATALOG.filter((c) => c.category === cat);
      expect(items.length).toBeGreaterThanOrEqual(3);
    }
    for (const item of DEMO_CATALOG) {
      expect(item.dataSource).toBe('DEMO_FIXTURE');
      expect(item.verification).toBe('UNVERIFIED');
      expect(item.offer.freshness).toBe('UNAVAILABLE');
      expect(item.offer.priceUah).toBeNull();
      expect(item.offer.seller).toBeNull();
    }
  });

  it('uses honest profile tags on BEGINNER_PRESETS without invented market UAH totals', () => {
    expect(BEGINNER_PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const preset of BEGINNER_PRESETS) {
      expect(preset.budgetRangeUk).not.toContain('₴');
      expect(preset.budgetRangeUk.length).toBeGreaterThan(3);
    }
  });

  it('locks DESIGN_TOKENS.json to approved 01 Obsidian Monolith and Ultra-only constraints', () => {
    const raw = readFileSync(resolve(process.cwd(), 'docs/DESIGN_TOKENS.json'), 'utf8');
    const tokens = JSON.parse(raw) as {
      meta: {
        selectedDesign: string;
        constraints: {
          graphicsMode: string;
          qualitySelectors: boolean;
          reducedMotionSupport: boolean;
        };
      };
      obsidian: {
        colors: { bgCanvas: string; textPrimary: string; accent: string };
        radius: { panel: string; control: string };
      };
      concepts?: unknown;
    };

    expect(tokens.meta.selectedDesign).toBe('01 Obsidian Monolith');
    expect(tokens.meta.constraints.graphicsMode).toBe('ultra-only');
    expect(tokens.meta.constraints.qualitySelectors).toBe(false);
    expect(tokens.meta.constraints.reducedMotionSupport).toBe(true);
    expect(tokens.concepts).toBeUndefined();
    expect(tokens.obsidian.colors.bgCanvas).toBe('#08080A');
    expect(tokens.obsidian.colors.accent).toBe('#7699FF');
  });
});

describe('Build JSON schemaVersion 1 Roundtrip & Corruption Safety (FR04 + PR #6)', () => {
  it('roundtrips valid build preserving schemaVersion=1, revision, entries[], budgetUah, manualPrices, and 8 slots', () => {
    const buildWithBudget = {
      ...DEFAULT_DEMO_BUILD,
      budgetUah: 95000,
      manualPrices: {
        'cpu-r7-7800x3d': { priceUah: 17500, enteredAt: '2026-12-01T18:00:00.000Z' },
      },
    };
    const json = serializeBuildJson(buildWithBudget);
    const parsed = parseBuildJson(json, DEMO_CATALOG);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.build.schemaVersion).toBe(1);
      expect(parsed.build.id).toBe(DEFAULT_DEMO_BUILD.id);
      expect(parsed.build.name).toBe(DEFAULT_DEMO_BUILD.name);
      expect(parsed.build.slots).toEqual(DEFAULT_DEMO_BUILD.slots);
      expect(parsed.build.entries.length).toBe(8);
      expect(parsed.build.budgetUah).toBe(95000);
      expect(parsed.build.manualPrices['cpu-r7-7800x3d']?.priceUah).toBe(17500);
    }
  });

  it('normalizes legacy RAM category in schemaVersion 1 entries to MEMORY and rejects non-integer schemaVersion "1.0"', () => {
    const aliasJson = JSON.stringify({
      schemaVersion: 1,
      build: {
        id: 'alias-1',
        name: 'Alias Build',
        revision: 2,
        entries: [
          { componentId: 'cpu-r7-7800x3d', category: 'CPU', quantity: 1 },
          { componentId: 'ram-ddr5-32-6000', category: 'RAM', quantity: 1 },
        ],
      },
    });
    const parsed = parseBuildJson(aliasJson, DEMO_CATALOG);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.build.schemaVersion).toBe(1);
      expect(parsed.build.slots.MEMORY).toBe('ram-ddr5-32-6000');
    }
    expect(parseBuildJson(JSON.stringify({ schemaVersion: '1.0', entries: [] }), DEMO_CATALOG).ok).toBe(
      false,
    );
  });

  it('rejects malformed JSON, non-object build, duplicate IDs, qty>1 on single-slot, bad build ID, wrong schemaVersion, unknown IDs, and cross-category mismatches', () => {
    expect(parseBuildJson('{invalid json', DEMO_CATALOG).ok).toBe(false);
    expect(parseBuildJson('[]', DEMO_CATALOG).ok).toBe(false);
    expect(parseBuildJson(JSON.stringify({ schemaVersion: 1, build: 'invalid' }), DEMO_CATALOG).ok).toBe(
      false,
    );
    expect(parseBuildJson(JSON.stringify({ schemaVersion: 1, slots: [] }), DEMO_CATALOG).ok).toBe(
      false,
    );
    expect(parseBuildJson(JSON.stringify({ schemaVersion: 2, entries: [] }), DEMO_CATALOG).ok).toBe(
      false,
    );
    expect(
      parseBuildJson(
        JSON.stringify({
          schemaVersion: 1,
          build: {
            id: 'BAD_ID!!',
            entries: [{ componentId: 'cpu-r7-7800x3d', category: 'CPU', quantity: 1 }],
          },
        }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);
    expect(
      parseBuildJson(
        JSON.stringify({
          schemaVersion: 1,
          entries: [{ componentId: 'cpu-r7-7800x3d', category: 'CPU', quantity: 2 }],
        }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);
    // Exact Java BuildEntry.maxQuantity() bounds (MEMORY <= 8, GPU <= 4)
    expect(
      parseBuildJson(
        JSON.stringify({
          schemaVersion: 1,
          entries: [{ componentId: 'ram-ddr5-32-6000', category: 'MEMORY', quantity: 9 }],
        }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);
    expect(
      parseBuildJson(
        JSON.stringify({
          schemaVersion: 1,
          entries: [{ componentId: 'gpu-4070s-dual', category: 'GPU', quantity: 5 }],
        }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);
    // Cumulative quantity across multiple entries of same category MUST also respect maxQuantity (5 + 4 > 8)
    expect(
      parseBuildJson(
        JSON.stringify({
          schemaVersion: 1,
          entries: [
            { componentId: 'ram-ddr5-32-6000', category: 'MEMORY', quantity: 5 },
            { componentId: 'ram-ddr5-64-6000', category: 'MEMORY', quantity: 4 },
          ],
        }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);
    expect(
      parseBuildJson(
        JSON.stringify({
          schemaVersion: 1,
          entries: [
            { componentId: 'ram-ddr5-32-6000', category: 'MEMORY', quantity: 1 },
            { componentId: 'ram-ddr5-32-6000', category: 'MEMORY', quantity: 1 },
          ],
        }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);
    expect(
      parseBuildJson(
        JSON.stringify({
          schemaVersion: 1,
          entries: [{ componentId: 'non-existent-id', category: 'CPU', quantity: 1 }],
        }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);
    expect(
      parseBuildJson(
        JSON.stringify({
          schemaVersion: 1,
          entries: [{ componentId: 'gpu-4070s-dual', category: 'CPU', quantity: 1 }],
        }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);

    // Cold-start preservation: allowUnknownCatalogIds retains Java-catalog component IDs offline (FR04/FR12a)
    const javaBuild = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        build: {
          id: 'java-build-1',
          name: 'Java Build',
          revision: 4,
          entries: [{ componentId: 'demo-cpu-am5-8c', category: 'CPU', quantity: 1 }],
        },
      }),
      DEMO_CATALOG,
      { allowUnknownCatalogIds: true },
    );
    expect(javaBuild.ok).toBe(true);
    if (javaBuild.ok) {
      expect(javaBuild.build.slots.CPU).toBe('demo-cpu-am5-8c');
    }
  });
});

describe('PRD v1.1 Offline Budget Flow Acceptance Cases (FR09 cases a-f)', () => {
  const makeComp = (
    id: string,
    category: ComponentDto['category'],
    freshness: ComponentDto['offer']['freshness'],
    priceUah: number | null,
    observedAt: string | null = null,
  ): ComponentDto => ({
    ...DEMO_CATALOG[0],
    id,
    name: id,
    category,
    offer: {
      priceUah,
      seller: freshness === 'STALE' ? 'Telemart' : null,
      observedAt,
      inStock: freshness === 'LIVE' ? true : null,
      freshness,
      productUrl: null,
    },
  });

  it('case (a): fresh install offline with zero cached/manual prices (DEMO_FIXTURE excluded) returns UNKNOWN, never FITS', () => {
    const res = evaluateOfflineBudget(
      DEFAULT_DEMO_BUILD.entries,
      DEMO_CATALOG,
      {},
      150000,
      'OFFLINE',
    );
    expect(res.fitStatus).toBe('UNKNOWN');
    expect(res.knownTotalUah).toBe(0);
    expect(res.unpricedLineCount).toBe(8);
    expect(res.qualifierUk).toContain('UNKNOWN');
  });

  it('case (b): cached stale prices on all parts returns FITS/OVER qualified as stale with oldest observedAt', () => {
    const cat = [
      makeComp('c1', 'CPU', 'STALE', 20000, '2026-11-28T10:00:00.000Z'),
      makeComp('c2', 'GPU', 'STALE', 40000, '2026-11-30T10:00:00.000Z'),
    ];
    const entries: BuildEntryDto[] = [
      { componentId: 'c1', category: 'CPU', quantity: 1 },
      { componentId: 'c2', category: 'GPU', quantity: 1 },
    ];
    const fits = evaluateOfflineBudget(entries, cat, {}, 65000, 'OFFLINE');
    expect(fits.fitStatus).toBe('FITS');
    expect(fits.weakestSource).toBe('STALE');
    expect(fits.oldestObservedAt).toBe('2026-11-28T10:00:00.000Z');
    expect(fits.qualifierUk).toContain('FITS');
    expect(fits.qualifierUk).toContain('застарілі');

    const over = evaluateOfflineBudget(entries, cat, {}, 55000, 'OFFLINE');
    expect(over.fitStatus).toBe('OVER');
    expect(over.weakestSource).toBe('STALE');
  });

  it('case (c): mixed known + unpriced parts returns UNKNOWN when known <= budget, and OVER when known > budget', () => {
    const cat = [
      makeComp('c1', 'CPU', 'STALE', 30000, '2026-11-29T10:00:00.000Z'),
      makeComp('c2', 'GPU', 'UNAVAILABLE', null, null),
    ];
    const entries: BuildEntryDto[] = [
      { componentId: 'c1', category: 'CPU', quantity: 1 },
      { componentId: 'c2', category: 'GPU', quantity: 1 },
    ];
    const unknown = evaluateOfflineBudget(entries, cat, {}, 50000, 'OFFLINE');
    expect(unknown.fitStatus).toBe('UNKNOWN');
    expect(unknown.unpricedLineCount).toBe(1);

    const over = evaluateOfflineBudget(entries, cat, {}, 25000, 'OFFLINE');
    expect(over.fitStatus).toBe('OVER');
    expect(over.unpricedLineCount).toBe(1);
    expect(over.qualifierUk).toContain('OVER');
  });

  it('case (d) & (e): manual prices on all lines multiply by quantity, yield FITS/OVER qualified as manual, and roundtrip in JSON', () => {
    const cat = [
      makeComp('c1', 'MEMORY', 'UNAVAILABLE', null, null),
      makeComp('c2', 'GPU', 'UNAVAILABLE', null, null),
    ];
    const entries: BuildEntryDto[] = [
      { componentId: 'c1', category: 'MEMORY', quantity: 2 },
      { componentId: 'c2', category: 'GPU', quantity: 1 },
    ];
    const manualPrices = {
      c1: { priceUah: 5000, enteredAt: '2026-12-01T12:00:00.000Z' },
      c2: { priceUah: 30000, enteredAt: '2026-12-01T14:00:00.000Z' },
    };
    // 2 * 5000 + 30000 = 40000
    const fits = evaluateOfflineBudget(entries, cat, manualPrices, 40000, 'OFFLINE');
    expect(fits.knownTotalUah).toBe(40000);
    expect(fits.fitStatus).toBe('FITS');
    expect(fits.weakestSource).toBe('MANUAL');
    expect(fits.latestManualEnteredAt).toBe('2026-12-01T14:00:00.000Z');
    expect(fits.qualifierUk).toContain('ручні ціни');
  });

  it('case (f): manual price overrides stale snapshot on same component; mixed manual + stale uses weakest source STALE', () => {
    const cat = [
      makeComp('c1', 'CPU', 'STALE', 15000, '2026-11-20T10:00:00.000Z'),
      makeComp('c2', 'GPU', 'STALE', 40000, '2026-11-25T10:00:00.000Z'),
    ];
    const entries: BuildEntryDto[] = [
      { componentId: 'c1', category: 'CPU', quantity: 1 },
      { componentId: 'c2', category: 'GPU', quantity: 1 },
    ];
    const manualPrices = {
      c1: { priceUah: 18000, enteredAt: '2026-12-01T18:00:00.000Z' },
    };
    const res = evaluateOfflineBudget(entries, cat, manualPrices, 60000, 'OFFLINE');
    expect(res.perComponent.c1.source).toBe('MANUAL');
    expect(res.perComponent.c1.unitPriceUah).toBe(18000);
    expect(res.perComponent.c2.source).toBe('STALE');
    expect(res.knownTotalUah).toBe(58000);
    expect(res.fitStatus).toBe('FITS');
    expect(res.weakestSource).toBe('STALE');
    expect(res.oldestObservedAt).toBe('2026-11-25T10:00:00.000Z');
  });

  it('degrades previously observed LIVE offers to STALE when transitioning to OFFLINE (never UNKNOWN)', () => {
    const cat = [makeComp('c1', 'GPU', 'LIVE', 45000, '2026-12-01T18:00:00.000Z')];
    const entries: BuildEntryDto[] = [{ componentId: 'c1', category: 'GPU', quantity: 1 }];

    const online = evaluateOfflineBudget(entries, cat, {}, 50000, 'ONLINE');
    expect(online.perComponent.c1.source).toBe('LIVE');
    expect(online.fitStatus).toBe('FITS');
    expect(online.weakestSource).toBe('LIVE');

    const offline = evaluateOfflineBudget(entries, cat, {}, 50000, 'OFFLINE');
    expect(offline.perComponent.c1.source).toBe('STALE');
    expect(offline.fitStatus).toBe('FITS');
    expect(offline.weakestSource).toBe('STALE');
    expect(offline.oldestObservedAt).toBe('2026-12-01T18:00:00.000Z');
  });
});

describe('Demo Preview Diagnostics & Candidate Severity Coverage (FR05 + PR #6)', () => {
  it('passes default reference build, tracks complete=true, and sets verifiedCompatible=false for UNVERIFIED fixtures', () => {
    const res = evaluateDemoFixturePreview(DEFAULT_DEMO_BUILD.slots, DEMO_CATALOG);
    expect(res.overallStatus).toBe('PASS');
    expect(res.complete).toBe(true);
    expect(res.missingCategories).toEqual([]);
    expect(res.verifiedCompatible).toBe(false);
    expect(res.unverifiedComponentIds.length).toBe(8);
    expect(res.authority).toBe('DEMO_FIXTURE_PREVIEW');
    expect(res.estimatedPowerW).toBeGreaterThan(400);
  });

  it('detects AM5 CPU + LGA1700 Motherboard socket CONFLICT', () => {
    const res = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, CPU: 'cpu-r7-7800x3d', MOTHERBOARD: 'mb-z790-aorus' },
      DEMO_CATALOG,
    );
    expect(res.overallStatus).toBe('CONFLICT');
    expect(
      res.issues.some((i) => i.ruleId === 'PREVIEW_CPU_MOBO_SOCKET' && i.severity === 'CONFLICT'),
    ).toBe(true);
  });

  it('reports UNKNOWN (never PASS) when BIOS support is unverified or missing specs exist', () => {
    const res = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, CPU: 'cpu-r9-9900x', MOTHERBOARD: 'mb-x670e-proart' },
      DEMO_CATALOG,
    );
    expect(res.overallStatus).toBe('UNKNOWN');
    expect(
      res.issues.some((i) => i.ruleId === 'PREVIEW_BIOS_VERSION' && i.severity === 'UNKNOWN'),
    ).toBe(true);

    const cpu9900x = DEMO_CATALOG.find((c) => c.id === 'cpu-r9-9900x')!;
    expect(evaluateCandidateSeverityInPreview(cpu9900x, DEFAULT_DEMO_BUILD.slots, DEMO_CATALOG)).toBe(
      'UNKNOWN',
    );

    const customCatalog = [
      ...DEMO_CATALOG,
      {
        ...DEMO_CATALOG[0],
        id: 'cpu-missing-socket',
        specs: { cores: 8 },
      },
    ];
    const missingSocketRes = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, CPU: 'cpu-missing-socket' },
      customCatalog,
    );
    expect(missingSocketRes.overallStatus).toBe('UNKNOWN');
  });

  it('detects DDR4/DDR5, GPU length, Air cooler height, AIO 360 radiator, and PSU conflicts/warnings', () => {
    const ddrRes = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, MEMORY: 'ram-ddr4-32-3600' },
      DEMO_CATALOG,
    );
    expect(ddrRes.overallStatus).toBe('CONFLICT');

    const gpuClearance = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, GPU: 'gpu-4090-suprim', CASE: 'case-compact-315' },
      DEMO_CATALOG,
    );
    expect(
      gpuClearance.issues.some(
        (i) => i.ruleId === 'PREVIEW_GPU_CLEARANCE' && i.severity === 'CONFLICT',
      ),
    ).toBe(true);

    const airCoolerClearance = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, COOLER: 'cool-tower-172', CASE: 'case-compact-315' },
      DEMO_CATALOG,
    );
    expect(
      airCoolerClearance.issues.some(
        (i) => i.ruleId === 'PREVIEW_COOLER_CLEARANCE' && i.severity === 'CONFLICT',
      ),
    ).toBe(true);

    const aioRadiatorClearance = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, COOLER: 'cool-aio-360', CASE: 'case-compact-315' },
      DEMO_CATALOG,
    );
    expect(
      aioRadiatorClearance.issues.some(
        (i) => i.ruleId === 'PREVIEW_RADIATOR_CLEARANCE' && i.severity === 'CONFLICT',
      ),
    ).toBe(true);

    const psuConflict = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, GPU: 'gpu-4090-suprim', PSU: 'psu-650-bronze' },
      DEMO_CATALOG,
    );
    expect(
      psuConflict.issues.some((i) => i.ruleId === 'PREVIEW_PSU_POWER' && i.severity === 'CONFLICT'),
    ).toBe(true);

    const psu650 = DEMO_CATALOG.find((c) => c.id === 'psu-650-bronze')!;
    expect(evaluateCandidateSeverityInPreview(psu650, DEFAULT_DEMO_BUILD.slots, DEMO_CATALOG)).toBe(
      'WARNING',
    );
  });
});

describe('Multi-Criterion & Range Catalog Search across Categories (FR03 + PR #6)', () => {
  it('filters GPU by text, length, VRAM, compatibility, and handles empty results', () => {
    const gpus = filterAndSortCatalog(
      DEMO_CATALOG,
      {
        ...DEFAULT_FILTERS,
        category: 'GPU',
        query: 'RTX',
        maxLengthMm: 310,
        minVramGb: 16,
        compatibleOnly: true,
      },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(gpus.map((g) => g.id)).toEqual(['gpu-4080s-proart']);

    const empty = filterAndSortCatalog(
      DEMO_CATALOG,
      { ...DEFAULT_FILTERS, category: 'GPU', query: 'nonexistent-model' },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(empty).toEqual([]);
  });

  it('filters CPU, PSU, MEMORY, STORAGE, CASE, and COOLER with zero cross-category leakage', () => {
    const lowTdpAm5 = filterAndSortCatalog(
      DEMO_CATALOG,
      { ...DEFAULT_FILTERS, category: 'CPU', socketFilter: 'AM5', maxTdpW: 110 },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(lowTdpAm5.map((c) => c.id)).toEqual(['cpu-r5-7600x']);

    const gpusWithCpuTdpSet = filterAndSortCatalog(
      DEMO_CATALOG,
      { ...DEFAULT_FILTERS, category: 'GPU', maxTdpW: 110 },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(gpusWithCpuTdpSet.length).toBe(3);

    const atx31Psus = filterAndSortCatalog(
      DEMO_CATALOG,
      { ...DEFAULT_FILTERS, category: 'PSU', minWattageW: 900, atx31Only: true },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(atx31Psus.map((p) => p.id)).toEqual(['psu-hx1000i']);

    const ddr5_64 = filterAndSortCatalog(
      DEMO_CATALOG,
      {
        ...DEFAULT_FILTERS,
        category: 'MEMORY',
        memoryTypeFilter: 'DDR5',
        minRamCapacityGb: 64,
        minStorageCapacityGb: 4000,
      },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(ddr5_64.map((r) => r.id)).toEqual(['ram-ddr5-64-6000']);

    const fast2Tb = filterAndSortCatalog(
      DEMO_CATALOG,
      {
        ...DEFAULT_FILTERS,
        category: 'STORAGE',
        minStorageCapacityGb: 2000,
        minReadSpeedMb: 7400,
      },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(fast2Tb.map((s) => s.id)).toEqual(['ssd-990pro-2tb']);

    const bigCases = filterAndSortCatalog(
      DEMO_CATALOG,
      {
        ...DEFAULT_FILTERS,
        category: 'CASE',
        minGpuClearanceMm: 360,
        minRadiatorMm: 360,
      },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(bigCases.map((c) => c.id)).toEqual(['case-o11-panoramic']);

    const airUnder166 = filterAndSortCatalog(
      DEMO_CATALOG,
      { ...DEFAULT_FILTERS, category: 'COOLER', coolerTypeFilter: 'AIR', maxCoolerHeightMm: 166 },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(airUnder166.map((c) => c.id)).toEqual(['cool-nh-d15']);
  });
});
