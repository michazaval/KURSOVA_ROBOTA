import { describe, expect, it } from 'vitest';
import {
  createEmptyBuild,
  parseBuildJson,
  pickStarterSlotsFromCatalog,
  serializeBuildJson,
  slotsToEntries,
} from '../data/buildSchema';
import {
  isPriceOlderThan30Days,
  LOCAL_PRICE_HEADER,
  mergeLocalPriceRecords,
  parsePriceCsv,
  selectBestLocalPrice,
} from '../data/localPrices';
import { evaluateOfflineBudget, resolveEffectiveComponentPrice } from '../data/budget';
import { DEFAULT_FILTERS, filterAndSortCatalog } from '../store/useForgeStore';
import type { LocalPriceRecord, PCBuildDto } from '../types/domain';
import { TEST_CATALOG } from './testFixtures';

const VALID_IDS = new Set(TEST_CATALOG.map((c) => c.id));

describe('buildSchema & Strict PR #6 BuildDocument JSON Persistence (FR04 + P0-1)', () => {
  it('picks deterministic starter builds across balanced and flagship profiles', () => {
    const balanced = pickStarterSlotsFromCatalog(TEST_CATALOG, 'balanced');
    const flagship = pickStarterSlotsFromCatalog(TEST_CATALOG, 'flagship');

    expect(balanced.CPU).toBe('cpu-ryzen-7-7800x3d');
    expect(balanced.MOTHERBOARD).toBe('mb-asus-b650e-f');
    expect(balanced.GPU).toBe('gpu-rtx-4070-super');
    expect(balanced.COOLER).toBe('cooler-noctua-d15');

    expect(flagship.CPU).toBe('cpu-ryzen-9-7950x');
    expect(flagship.GPU).toBe('gpu-rtx-4090-strix');
    expect(flagship.CASE).toBe('case-lianli-o11-evo');
    expect(flagship.COOLER).toBe('cooler-arctic-lf3-360');
  });

  it('exports strict PR #6 BuildDocument (NO budgetUah in doc.build, prunes orphan manualPrices, preserves 2 decimals)', () => {
    const slots = pickStarterSlotsFromCatalog(TEST_CATALOG, 'balanced');
    const build: PCBuildDto = {
      ...createEmptyBuild('FORGE Roundtrip'),
      id: 'build-forge-roundtrip-1',
      revision: 3,
      slots,
      entries: slotsToEntries(slots),
      budgetUah: 95000,
      manualPrices: {
        'gpu-rtx-4070-super': { priceUah: 28500.75, enteredAt: '2026-12-01T10:00:00.000Z' },
        // Orphan key not present in entries must be pruned on export (PCBuild.java contract)
        'gpu-rtx-4090-strix': { priceUah: 99999.99, enteredAt: '2026-12-01T10:00:00.000Z' },
      },
    };
    const raw = serializeBuildJson(build);
    const rawDoc = JSON.parse(raw) as { schemaVersion: number; build: Record<string, unknown> };

    // Strict JsonCodec FAIL_ON_UNKNOWN_PROPERTIES compliance: exact PCBuild keys only!
    expect(Object.keys(rawDoc.build).sort()).toEqual([
      'createdAt',
      'entries',
      'id',
      'manualPrices',
      'name',
      'revision',
      'updatedAt',
    ]);
    expect('budgetUah' in rawDoc.build).toBe(false);
    expect('gpu-rtx-4090-strix' in (rawDoc.build.manualPrices as Record<string, unknown>)).toBe(false);

    const parsed = parseBuildJson(raw, TEST_CATALOG);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.build.schemaVersion).toBe(1);
      expect(parsed.build.id).toBe('build-forge-roundtrip-1');
      expect(parsed.build.manualPrices['gpu-rtx-4070-super']?.priceUah).toBe(28500.75);
      expect(parsed.build.entries).toHaveLength(8);
    }
  });

  it('rejects imported JSON whose manualPrices key does not belong to entries (PCBuild.java contract)', () => {
    const orphanManual = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        build: {
          id: 'build-orphan-manual',
          name: 'Orphan Manual',
          revision: 1,
          entries: [{ componentId: 'cpu-ryzen-7-7800x3d', category: 'CPU', quantity: 1 }],
          manualPrices: {
            'gpu-rtx-4070-super': { priceUah: 28000, enteredAt: '2026-12-01T10:00:00Z' },
          },
        },
      }),
      TEST_CATALOG,
    );
    expect(orphanManual.ok).toBe(false);
  });

  it('preserves multi-unit quantities and multiple entries per multi-slot category', () => {
    const json = JSON.stringify({
      schemaVersion: 1,
      id: 'build-multi-01',
      name: 'Multi Storage & RAM',
      revision: 2,
      entries: [
        { componentId: 'ram-gskill-32-ddr5', category: 'MEMORY', quantity: 2 },
        { componentId: 'ssd-samsung-990-pro-2tb', category: 'STORAGE', quantity: 2 },
        { componentId: 'hdd-wd-blue-4tb', category: 'STORAGE', quantity: 1 },
      ],
    });
    const parsed = parseBuildJson(json, TEST_CATALOG);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.build.entries).toHaveLength(3);
      expect(parsed.build.entries[0].quantity).toBe(2);
      expect(parsed.build.slots.STORAGE).toBe('ssd-samsung-990-pro-2tb');
    }
  });

  it('rejects duplicate componentId, cumulative category overflow, invalid id, and unknown catalog IDs', () => {
    const dupId = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        id: 'build-dup',
        name: 'Dup',
        entries: [
          { componentId: 'ssd-samsung-990-pro-2tb', category: 'STORAGE', quantity: 1 },
          { componentId: 'ssd-samsung-990-pro-2tb', category: 'STORAGE', quantity: 1 },
        ],
      }),
      TEST_CATALOG,
    );
    expect(dupId.ok).toBe(false);

    const ramOverflow = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        id: 'build-ram-over',
        name: 'Over',
        entries: [
          { componentId: 'ram-gskill-32-ddr5', category: 'MEMORY', quantity: 5 },
          { componentId: 'ram-corsair-64-ddr5', category: 'MEMORY', quantity: 4 },
        ],
      }),
      TEST_CATALOG,
    );
    expect(ramOverflow.ok).toBe(false);

    const badBuildId = parseBuildJson(
      JSON.stringify({ schemaVersion: 1, id: 'INVALID_UPPER', name: 'Bad', entries: [] }),
      TEST_CATALOG,
    );
    expect(badBuildId.ok).toBe(false);

    const unknownComp = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        id: 'build-unknown',
        name: 'Unknown',
        entries: [{ componentId: 'cpu-nonexistent', category: 'CPU', quantity: 1 }],
      }),
      TEST_CATALOG,
    );
    expect(unknownComp.ok).toBe(false);

    const coldStart = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        id: 'build-cold-start',
        name: 'Cold',
        entries: [{ componentId: 'cpu-nonexistent', category: 'CPU', quantity: 1 }],
      }),
      [],
      { allowUnknownCatalogIds: true },
    );
    expect(coldStart.ok).toBe(true);

    // Reject manualPrices exceeding 10_000_000 UAH or >2 decimal places (Money.java bounds)
    const overMaxManual = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        id: 'build-max-manual',
        name: 'Over Max',
        entries: [{ componentId: 'cpu-ryzen-7-7800x3d', category: 'CPU', quantity: 1 }],
        manualPrices: {
          'cpu-ryzen-7-7800x3d': { priceUah: 10_000_001, enteredAt: '2026-12-01T10:00:00Z' },
        },
      }),
      TEST_CATALOG,
    );
    expect(overMaxManual.ok).toBe(false);

    const threeDecimalsManual = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        id: 'build-3dec-manual',
        name: 'Three Decimals',
        entries: [{ componentId: 'cpu-ryzen-7-7800x3d', category: 'CPU', quantity: 1 }],
        manualPrices: {
          'cpu-ryzen-7-7800x3d': { priceUah: 18499.125, enteredAt: '2026-12-01T10:00:00Z' },
        },
      }),
      TEST_CATALOG,
    );
    expect(threeDecimalsManual.ok).toBe(false);

    const overMaxBudget = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        id: 'build-over-budget',
        name: 'Over Max Budget',
        budgetUah: 15_000_000,
        entries: [],
      }),
      TEST_CATALOG,
    );
    expect(overMaxBudget.ok).toBe(false);

    // Non-ISO createdAt is normalized cleanly to a valid ISO instant
    const nonIsoCreated = parseBuildJson(
      JSON.stringify({
        schemaVersion: 1,
        id: 'build-non-iso',
        name: 'Non ISO Date',
        createdAt: 'not-a-date',
        entries: [],
      }),
      TEST_CATALOG,
    );
    expect(nonIsoCreated.ok).toBe(true);
    if (nonIsoCreated.ok) {
      expect(Number.isNaN(Date.parse(nonIsoCreated.build.createdAt))).toBe(false);
    }
  });
});

describe('FR10 Local Price CSV Parser, Merge Rules & 30-Day Age Flag', () => {
  it('parses valid UTF-8 BOM CSV with ; separator, . and , decimals, and optional user URL', () => {
    const csv = [
      `\uFEFF${LOCAL_PRICE_HEADER}`,
      'cpu-ryzen-7-7800x3d;18499,50;Rozetka;https://rozetka.com.ua/p1;2026-12-01',
      'gpu-rtx-4070-super;27999.00;Telemart;;2026-11-28',
    ].join('\r\n');

    const res = parsePriceCsv(csv, VALID_IDS, { requireUrl: false });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.records).toHaveLength(2);
      expect(res.records[0].priceUah).toBe(18499.5);
      expect(res.records[0].url).toBe('https://rozetka.com.ua/p1');
      expect(res.records[1].url).toBeNull();
    }

    const shippedStrict = parsePriceCsv(csv, VALID_IDS, { requireUrl: true });
    expect(shippedStrict.ok).toBe(false);
  });

  it('atomically rejects malformed CSV (bad separator, unknown ID, negative price, datetime/future date, unsafe URL)', () => {
    const fixedNow = Date.parse('2026-12-02T12:00:00Z');
    expect(parsePriceCsv('componentId,priceUah,seller,url,observedAt\na,1,b,,2026-12-01', VALID_IDS, { nowMs: fixedNow }).ok).toBe(
      false,
    );
    expect(
      parsePriceCsv(`${LOCAL_PRICE_HEADER}\nunknown-id;5000;Shop;;2026-12-01`, VALID_IDS, { nowMs: fixedNow }).ok,
    ).toBe(false);
    expect(
      parsePriceCsv(`${LOCAL_PRICE_HEADER}\ncpu-ryzen-7-7800x3d;-500;Shop;;2026-12-01`, VALID_IDS, { nowMs: fixedNow })
        .ok,
    ).toBe(false);
    expect(
      parsePriceCsv(`${LOCAL_PRICE_HEADER}\ncpu-ryzen-7-7800x3d;15000;Shop;;2026-02-30`, VALID_IDS, { nowMs: fixedNow })
        .ok,
    ).toBe(false);
    // Rejects ISO datetime (PriceCsv.java uses strict LocalDate YYYY-MM-DD) & future dates (> today + 1 day)
    expect(
      parsePriceCsv(`${LOCAL_PRICE_HEADER}\ncpu-ryzen-7-7800x3d;15000;Shop;;2026-12-01T10:00:00Z`, VALID_IDS, { nowMs: fixedNow })
        .ok,
    ).toBe(false);
    expect(
      parsePriceCsv(`${LOCAL_PRICE_HEADER}\ncpu-ryzen-7-7800x3d;15000;Shop;;2026-12-10`, VALID_IDS, { nowMs: fixedNow })
        .ok,
    ).toBe(false);
    expect(
      parsePriceCsv(
        `${LOCAL_PRICE_HEADER}\ncpu-ryzen-7-7800x3d;15000;Shop;javascript:alert(1);2026-12-01`,
        VALID_IDS,
        { nowMs: fixedNow },
      ).ok,
    ).toBe(false);
    expect(
      parsePriceCsv(
        `${LOCAL_PRICE_HEADER}\ncpu-ryzen-7-7800x3d;15000;Shop;https://user:pass@shop.ua/p;2026-12-01`,
        VALID_IDS,
        { nowMs: fixedNow },
      ).ok,
    ).toBe(false);
  });

  it('merges same (componentId, seller) case-sensitively by latest observedAt and picks lowest price across sellers', () => {
    const existing: LocalPriceRecord[] = [
      {
        componentId: 'cpu-ryzen-7-7800x3d',
        priceUah: 17000,
        seller: 'Rozetka',
        url: 'https://rozetka.com.ua/old',
        observedAt: '2026-11-01',
      },
      {
        componentId: 'cpu-ryzen-7-7800x3d',
        priceUah: 18200,
        seller: 'Telemart',
        url: 'https://telemart.ua/item',
        observedAt: '2026-11-25',
      },
    ];
    const incoming: LocalPriceRecord[] = [
      // Exact case-sensitive seller match replaces older Rozetka row (LocalPriceStore.java contract)
      {
        componentId: 'cpu-ryzen-7-7800x3d',
        priceUah: 19500,
        seller: 'Rozetka',
        url: 'https://rozetka.com.ua/new',
        observedAt: '2026-12-01',
      },
    ];

    const merged = mergeLocalPriceRecords(existing, incoming);
    expect(merged).toHaveLength(2);
    const best = selectBestLocalPrice(merged, 'cpu-ryzen-7-7800x3d');
    expect(best?.seller).toBe('Telemart');
    expect(best?.priceUah).toBe(18200);
  });

  it('flags prices older than 30 UTC calendar days accurately (ResolvedPrice.java)', () => {
    const now = Date.parse('2026-12-02T23:59:59Z');
    // 2026-11-02 is exactly 30 days before 2026-12-02 -> NOT outdated
    expect(isPriceOlderThan30Days('2026-11-02', now)).toBe(false);
    // 2026-11-01 is 31 days before 2026-12-02 -> outdated
    expect(isPriceOlderThan30Days('2026-11-01', now)).toBe(true);
  });
});

describe('FR09 Offline Budget Flow (PRD v1.2 Acceptance Cases a–g)', () => {
  const nowMs = Date.parse('2026-12-02T12:00:00Z');
  const entries = [
    { componentId: 'cpu-ryzen-7-7800x3d', category: 'CPU' as const, quantity: 1 },
    { componentId: 'gpu-rtx-4070-super', category: 'GPU' as const, quantity: 1 },
  ];

  it('case (a): zero price records returns UNKNOWN with "бюджет не перевірено — немає цін"', () => {
    const evalRes = evaluateOfflineBudget(entries, TEST_CATALOG, {}, 60000, [], nowMs);
    expect(evalRes.knownTotalUah).toBe(0);
    expect(evalRes.unpricedLineCount).toBe(2);
    expect(evalRes.fitStatus).toBe('UNKNOWN');
    expect(evalRes.qualifierUk).toBe('бюджет не перевірено — немає цін');
  });

  it('case (b): all LOCAL prices within budget returns FITS with date qualifier and NO availability label', () => {
    const localPrices: LocalPriceRecord[] = [
      {
        componentId: 'cpu-ryzen-7-7800x3d',
        priceUah: 18000,
        seller: 'Rozetka',
        url: 'https://rozetka.com.ua/cpu',
        observedAt: '2026-11-28',
      },
      {
        componentId: 'gpu-rtx-4070-super',
        priceUah: 28000,
        seller: 'Telemart',
        url: null,
        observedAt: '2026-10-15',
      },
    ];
    const effCpu = resolveEffectiveComponentPrice(TEST_CATALOG[0], {}, localPrices, nowMs);
    expect(effCpu.source).toBe('LOCAL');
    expect(effCpu.availabilityNoteUk).toBeUndefined();

    const evalRes = evaluateOfflineBudget(entries, TEST_CATALOG, {}, 50000, localPrices, nowMs);
    expect(evalRes.knownTotalUah).toBe(46000);
    expect(evalRes.fitStatus).toBe('FITS');
    expect(evalRes.weakestSource).toBe('LOCAL');
    expect(evalRes.qualifierUk).toContain('ціни станом на');
    expect(evalRes.hasAgedLocalPrices).toBe(true);
  });

  it('case (c): partial pricing returns UNKNOWN when known <= budget, and OVER when known > budget', () => {
    const onePrice: LocalPriceRecord[] = [
      {
        componentId: 'cpu-ryzen-7-7800x3d',
        priceUah: 18000,
        seller: 'Rozetka',
        url: null,
        observedAt: '2026-12-01',
      },
    ];
    const under = evaluateOfflineBudget(entries, TEST_CATALOG, {}, 40000, onePrice, nowMs);
    expect(under.fitStatus).toBe('UNKNOWN');
    expect(under.unpricedLineCount).toBe(1);

    const over = evaluateOfflineBudget(entries, TEST_CATALOG, {}, 15000, onePrice, nowMs);
    expect(over.fitStatus).toBe('OVER');
  });

  it('case (d/e/f): MANUAL beats LOCAL, tracks earliestManualEnteredAt (BudgetEvaluator.java), quantity multiplies total', () => {
    const localPrices: LocalPriceRecord[] = [
      {
        componentId: 'cpu-ryzen-7-7800x3d',
        priceUah: 18000,
        seller: 'Rozetka',
        url: null,
        observedAt: '2026-12-01',
      },
      {
        componentId: 'gpu-rtx-4070-super',
        priceUah: 28000,
        seller: 'Telemart',
        url: null,
        observedAt: '2026-12-01',
      },
    ];
    const multiEntries = [
      { componentId: 'cpu-ryzen-7-7800x3d', category: 'CPU' as const, quantity: 1 },
      { componentId: 'ram-gskill-32-ddr5', category: 'MEMORY' as const, quantity: 2 },
    ];
    const manualPrices = {
      'cpu-ryzen-7-7800x3d': { priceUah: 16500.5, enteredAt: '2026-11-20T10:00:00Z' },
      'ram-gskill-32-ddr5': { priceUah: 5200.25, enteredAt: '2026-12-02T10:00:00Z' },
    };
    const allManual = evaluateOfflineBudget(multiEntries, TEST_CATALOG, manualPrices, 30000, localPrices, nowMs);
    expect(allManual.knownTotalUah).toBe(16500.5 + 5200.25 * 2);
    expect(allManual.weakestSource).toBe('MANUAL');
    expect(allManual.earliestManualEnteredAt).toBe('2026-11-20T10:00:00Z');
    expect(allManual.fitStatus).toBe('FITS');
    expect(allManual.qualifierUk).toContain('20.11.2026');

    const mixed = evaluateOfflineBudget(
      entries,
      TEST_CATALOG,
      { 'cpu-ryzen-7-7800x3d': { priceUah: 16500, enteredAt: '2026-12-02T10:00:00Z' } },
      50000,
      localPrices,
      nowMs,
    );
    expect(mixed.knownTotalUah).toBe(16500 + 28000);
    expect(mixed.weakestSource).toBe('LOCAL');
  });
});

describe('Workspace Filtering & Sorting (FR03 incl. STORAGE storageInterface + Java compatibleWith)', () => {
  it('filters AM4 CPUs, STORAGE storageInterface, ATX 3.1 PSUs, AIO coolers, and compatibleOnly via javaCompatibleIds', () => {
    const am4Cpus = filterAndSortCatalog(TEST_CATALOG, {
      ...DEFAULT_FILTERS,
      category: 'CPU',
      socketFilter: 'AM4',
    });
    expect(am4Cpus.map((c) => c.id)).toEqual(['cpu-ryzen-5-5600']);

    const nvmeStorage = filterAndSortCatalog(TEST_CATALOG, {
      ...DEFAULT_FILTERS,
      category: 'STORAGE',
      storageInterfaceFilter: 'NVME_M2',
    });
    expect(nvmeStorage.map((c) => c.id)).toEqual(['ssd-samsung-990-pro-2tb']);

    const sataStorage = filterAndSortCatalog(TEST_CATALOG, {
      ...DEFAULT_FILTERS,
      category: 'STORAGE',
      storageInterfaceFilter: 'SATA_35',
    });
    expect(sataStorage.map((c) => c.id)).toEqual(['hdd-wd-blue-4tb']);

    const atx31Psus = filterAndSortCatalog(TEST_CATALOG, {
      ...DEFAULT_FILTERS,
      category: 'PSU',
      atx31Only: true,
    });
    expect(atx31Psus.map((c) => c.id)).toEqual(['psu-seasonic-1000-atx31']);

    const aioCoolers = filterAndSortCatalog(TEST_CATALOG, {
      ...DEFAULT_FILTERS,
      category: 'COOLER',
      coolerTypeFilter: 'AIO_360',
    });
    expect(aioCoolers.map((c) => c.id)).toEqual(['cooler-arctic-lf3-360']);

    const compatCpus = filterAndSortCatalog(
      TEST_CATALOG,
      { ...DEFAULT_FILTERS, category: 'CPU', compatibleOnly: true },
      { javaCompatibleIds: new Set(['cpu-ryzen-7-7800x3d', 'cpu-ryzen-9-7950x']) },
    );
    expect(compatCpus.map((c) => c.id)).toEqual(['cpu-ryzen-7-7800x3d', 'cpu-ryzen-9-7950x']);
  });
});
