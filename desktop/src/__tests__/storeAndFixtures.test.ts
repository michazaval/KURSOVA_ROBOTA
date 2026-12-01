import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CATEGORY_ORDER } from '../types/domain';
import {
  DEFAULT_DEMO_BUILD,
  DEMO_CATALOG,
  evaluateDemoFixturePreview,
  parseBuildJson,
  serializeBuildJson,
} from '../data/demoFixtures';
import { filterAndSortCatalog } from '../store/useForgeStore';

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

  it('enforces Ultra-only constraint and 3 distinct visual concepts in DESIGN_TOKENS.json', () => {
    const raw = readFileSync(resolve(process.cwd(), 'docs/DESIGN_TOKENS.json'), 'utf8');
    const tokens = JSON.parse(raw) as {
      meta: { constraints: { graphicsMode: string; qualitySelectors: boolean; reducedMotionSupport: boolean } };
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

  it('safely rejects malformed JSON, wrong schemaVersion, unknown IDs, and cross-category mismatches', () => {
    expect(parseBuildJson('{invalid json', DEMO_CATALOG).ok).toBe(false);
    expect(parseBuildJson(JSON.stringify({ schemaVersion: '2.0', slots: {} }), DEMO_CATALOG).ok).toBe(false);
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

describe('Demo Preview Diagnostics Coverage (PRD Acceptance Examples)', () => {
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
    expect(res.issues.some((i) => i.ruleId === 'PREVIEW_CPU_MOBO_SOCKET' && i.severity === 'CONFLICT')).toBe(
      true,
    );
  });

  it('reports UNKNOWN (never PASS) when BIOS support for Ryzen 9000 is unverified', () => {
    const res = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, CPU: 'cpu-r9-9900x', MOTHERBOARD: 'mb-x670e-proart' },
      DEMO_CATALOG,
    );
    expect(res.overallStatus).toBe('UNKNOWN');
    expect(res.issues.some((i) => i.ruleId === 'PREVIEW_BIOS_VERSION' && i.severity === 'UNKNOWN')).toBe(
      true,
    );
  });

  it('detects DDR4 RAM on DDR5 Motherboard, GPU length clearance, and PSU power conflicts', () => {
    const ddrRes = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, RAM: 'ram-ddr4-32-3600' },
      DEMO_CATALOG,
    );
    expect(ddrRes.overallStatus).toBe('CONFLICT');

    const clearanceRes = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, GPU: 'gpu-4090-suprim', CASE: 'case-compact-315' },
      DEMO_CATALOG,
    );
    expect(clearanceRes.issues.some((i) => i.ruleId === 'PREVIEW_GPU_CLEARANCE' && i.severity === 'CONFLICT')).toBe(
      true,
    );

    const psuConflict = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, GPU: 'gpu-4090-suprim', PSU: 'psu-650-bronze' },
      DEMO_CATALOG,
    );
    expect(psuConflict.issues.some((i) => i.ruleId === 'PREVIEW_PSU_POWER' && i.severity === 'CONFLICT')).toBe(
      true,
    );

    const psuWarning = evaluateDemoFixturePreview(
      { ...DEFAULT_DEMO_BUILD.slots, GPU: 'gpu-4080s-proart', PSU: 'psu-650-bronze' },
      DEMO_CATALOG,
    );
    expect(psuWarning.issues.some((i) => i.ruleId === 'PREVIEW_PSU_POWER' && i.severity === 'WARNING')).toBe(
      true,
    );
  });
});

describe('Multi-Criterion & Range Catalog Search (FR03)', () => {
  it('filters by text, price range, length range, compatible-only, and handles empty results', () => {
    const gpusUnder310 = filterAndSortCatalog(
      DEMO_CATALOG,
      {
        category: 'GPU',
        query: 'RTX',
        minPriceUah: 20000,
        maxPriceUah: 50000,
        maxLengthMm: 310,
        socketFilter: 'ALL',
        compatibleOnly: true,
        sortBy: 'price_asc',
      },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(gpusUnder310.map((g) => g.id)).toEqual(['gpu-4070s-dual', 'gpu-4080s-proart']);

    // Compatible-only hides LGA1700 motherboard when AM5 CPU is installed
    const compatMobos = filterAndSortCatalog(
      DEMO_CATALOG,
      {
        category: 'MOTHERBOARD',
        query: '',
        minPriceUah: null,
        maxPriceUah: null,
        maxLengthMm: null,
        socketFilter: 'ALL',
        compatibleOnly: true,
        sortBy: 'price_asc',
      },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(compatMobos.every((m) => m.specs.socket === 'AM5')).toBe(true);

    // Impossible filter returns empty array cleanly
    const empty = filterAndSortCatalog(
      DEMO_CATALOG,
      {
        category: 'GPU',
        query: 'nonexistent-model',
        minPriceUah: null,
        maxPriceUah: null,
        maxLengthMm: null,
        socketFilter: 'ALL',
        compatibleOnly: false,
        sortBy: 'price_asc',
      },
      DEFAULT_DEMO_BUILD.slots,
    );
    expect(empty).toEqual([]);
  });
});
