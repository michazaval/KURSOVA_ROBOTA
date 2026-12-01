import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CATEGORY_ORDER } from '../types/domain';
import {
  BEGINNER_PRESETS,
  computeSlotsTotalUah,
  DEFAULT_DEMO_BUILD,
  DEMO_CATALOG,
  evaluateCandidateSeverityInPreview,
  evaluateDemoFixturePreview,
  formatUah,
  parseBuildJson,
  serializeBuildJson,
} from '../data/demoFixtures';
import { DEFAULT_FILTERS, filterAndSortCatalog } from '../store/useForgeStore';

describe('FORGE M1 Demo Fixtures & Honesty Invariants', () => {
  it('covers all 8 standard PC categories and explicitly labels every fixture as DEMO_FIXTURE', () => {
    for (const cat of CATEGORY_ORDER) {
      const items = DEMO_CATALOG.filter((c) => c.category === cat);
      expect(items.length).toBeGreaterThanOrEqual(3);
    }
    for (const item of DEMO_CATALOG) {
      expect(item.dataSource).toBe('DEMO_FIXTURE');
      expect(item.offer.freshness).toBe('DEMO_FIXTURE');
      expect(item.offer.seller).toBe('DEMO FIXTURE');
    }
  });

  it('derives BEGINNER_PRESETS totals dynamically to match exact DEMO_CATALOG sums', () => {
    for (const preset of BEGINNER_PRESETS) {
      const expected = formatUah(computeSlotsTotalUah(preset.slots, DEMO_CATALOG));
      expect(preset.budgetRangeUk).toContain(expected);
    }
  });

  it('enforces Ultra-only constraint and 3 distinct visual concepts in DESIGN_TOKENS.json', () => {
    const raw = readFileSync(resolve(process.cwd(), 'docs/DESIGN_TOKENS.json'), 'utf8');
    const tokens = JSON.parse(raw) as {
      meta: {
        constraints: {
          graphicsMode: string;
          qualitySelectors: boolean;
          reducedMotionSupport: boolean;
        };
      };
      concepts: Record<string, { colors: { accent: string }; radius: { panel: string } }>;
    };

    expect(tokens.meta.constraints.graphicsMode).toBe('ultra-only');
    expect(tokens.meta.constraints.qualitySelectors).toBe(false);
    expect(tokens.meta.constraints.reducedMotionSupport).toBe(true);

    const ids = Object.keys(tokens.concepts);
    expect(ids).toEqual(['obsidian', 'titanium', 'kinetic']);
    const accents = new Set(ids.map((id) => tokens.concepts[id].colors.accent));
    const radii = new Set(ids.map((id) => tokens.concepts[id].radius.panel));
    expect(accents.size).toBe(3);
    expect(radii.size).toBe(3);
  });
});

describe('Build JSON v1.0 Roundtrip & Corruption Safety (FR04)', () => {
  it('roundtrips valid build preserving ID, name and all 8 component slots', () => {
    const json = serializeBuildJson(DEFAULT_DEMO_BUILD);
    const parsed = parseBuildJson(json, DEMO_CATALOG);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.build.schemaVersion).toBe('1.0');
      expect(parsed.build.id).toBe(DEFAULT_DEMO_BUILD.id);
      expect(parsed.build.name).toBe(DEFAULT_DEMO_BUILD.name);
      expect(parsed.build.slots).toEqual(DEFAULT_DEMO_BUILD.slots);
    }
  });

  it('rejects malformed JSON, array slots, wrong schemaVersion, unknown IDs, and cross-category mismatches', () => {
    expect(parseBuildJson('{invalid json', DEMO_CATALOG).ok).toBe(false);
    expect(parseBuildJson('[]', DEMO_CATALOG).ok).toBe(false);
    expect(parseBuildJson(JSON.stringify({ schemaVersion: '1.0', slots: [] }), DEMO_CATALOG).ok).toBe(
      false,
    );
    expect(parseBuildJson(JSON.stringify({ schemaVersion: '2.0', slots: {} }), DEMO_CATALOG).ok).toBe(
      false,
    );
    expect(
      parseBuildJson(
        JSON.stringify({ schemaVersion: '1.0', slots: { CPU: 'non-existent-id' } }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);
    expect(
      parseBuildJson(
        JSON.stringify({ schemaVersion: '1.0', slots: { CPU: 'gpu-4070s-dual' } }),
        DEMO_CATALOG,
      ).ok,
    ).toBe(false);
  });
});

describe('Demo Preview Diagnostics & Candidate Severity Coverage (FR05)', () => {
  it('passes default reference build cleanly and labels preview authority', () => {
    const res = evaluateDemoFixturePreview(DEFAULT_DEMO_BUILD.slots, DEMO_CATALOG);
    expect(res.overallStatus).toBe('PASS');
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

    // Candidate severity for Workspace table MUST return UNKNOWN, NEVER PASS
    const cpu9900x = DEMO_CATALOG.find((c) => c.id === 'cpu-r9-9900x')!;
    expect(evaluateCandidateSeverityInPreview(cpu9900x, DEFAULT_DEMO_BUILD.slots, DEMO_CATALOG)).toBe(
      'UNKNOWN',
    );

    // Missing socket/bios data on synthetic component MUST yield UNKNOWN, never PASS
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
      { ...DEFAULT_DEMO_BUILD.slots, RAM: 'ram-ddr4-32-3600' },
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

describe('Multi-Criterion & Range Catalog Search across Categories (FR03)', () => {
  it('filters GPU by text, price range, length, VRAM, and handles empty results', () => {
    const gpus = filterAndSortCatalog(
      DEMO_CATALOG,
      {
        ...DEFAULT_FILTERS,
        category: 'GPU',
        query: 'RTX',
        minPriceUah: 20000,
        maxPriceUah: 50000,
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

  it('filters CPU, PSU, RAM, STORAGE, CASE, and COOLER with zero cross-category leakage', () => {
    const lowTdpAm5 = filterAndSortCatalog(
      DEMO_CATALOG,
      { ...DEFAULT_FILTERS, category: 'CPU', socketFilter: 'AM5', maxTdpW: 110 },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(lowTdpAm5.map((c) => c.id)).toEqual(['cpu-r5-7600x']);

    // CPU maxTdpW MUST NOT leak into GPU category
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

    // STORAGE capacity filter MUST NOT leak into RAM category
    const ddr5_64 = filterAndSortCatalog(
      DEMO_CATALOG,
      {
        ...DEFAULT_FILTERS,
        category: 'RAM',
        memoryTypeFilter: 'DDR5',
        minRamCapacityGb: 64,
        minStorageCapacityGb: 4000,
      },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(ddr5_64.map((r) => r.id)).toEqual(['ram-ddr5-64-6000']);

    // STORAGE 2 category-specific filters (minStorageCapacityGb + minReadSpeedMb)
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

    // CASE 2 category-specific filters (minGpuClearanceMm + minRadiatorMm)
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
