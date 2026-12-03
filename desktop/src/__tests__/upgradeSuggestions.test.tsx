import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import {
  parseJavaUpgradeSuggestions,
  requestJavaUpgradeSuggestions,
  resetJavaSyncCacheForTests,
} from '../data/apiClient';
import { buildContractPreviewUpgrades } from '../data/upgradesPreview';
import {
  createEmptyBuild,
  pickStarterSlotsFromCatalog,
  slotsToEntries,
} from '../data/buildSchema';
import type { LocalPriceRecord, PCBuildDto } from '../types/domain';
import { createMockJavaBridge, RAW_JAVA_CATALOG_ITEMS, TEST_CATALOG } from './testFixtures';

vi.mock('../scene/ForgeViewport3D', () => ({
  default: () => <div data-testid="mock-viewport-3d">3D Viewport</div>,
}));

import { App } from '../App';
import { ForgeProvider, useForge } from '../store/useForgeStore';

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('forge.reducedMotion.v1', 'true');
  resetJavaSyncCacheForTests();
  delete window.forgeBridge;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.forgeBridge;
});

describe('FR14 Upgrade Suggestions API Client & Contract Preview (#54 + Claude #52)', () => {
  it('parses exact Claude #52 UpgradeResult (replacementComponentId, costUah, price, gains, unpricedSkipped) without fabricating missing numbers', async () => {
    const parsed = parseJavaUpgradeSuggestions(
      {
        buildId: 'b-1',
        buildRevision: 4,
        extraBudgetUah: 30000,
        unpricedSkipped: 2,
        proposals: [
          {
            currentComponentId: 'cpu-ryzen-7-7800x3d',
            replacementComponentId: 'cpu-ryzen-9-7950x',
            category: 'CPU',
            quantity: 1,
            price: {
              unitPriceUah: 24999.5,
              source: 'LOCAL',
              asOf: '2026-10-01T00:00:00Z',
              availability: null,
              merchant: 'Rozetka',
              productUrl: 'https://rozetka.com.ua/cpu',
              possiblyOutdated: true,
            },
            costUah: 24999.5,
            gains: [
              { attribute: 'cores', labelUk: 'Ядра', from: 8, to: 16, percent: 100.0 },
              { attribute: 'boostClockGhz', labelUk: 'Частота (ГГц)', from: 5.0, to: 5.7, percent: 14.0 },
            ],
            gainPercent: 57.0,
            gainPerThousandUah: 2.28,
            compatibility: { overall: 'PASS', complete: true, results: [] },
            explanationUk: 'Подвоєння кількості ядер на поточному сокеті AM5.',
          },
          {
            currentComponentId: 'ram-gskill-32-ddr5',
            replacementComponentId: 'ram-corsair-64-ddr5',
            category: 'MEMORY',
            quantity: 1,
            price: null,
            costUah: '',
            priceDeltaUah: false,
            gains: [],
            compatibility: { overall: 'WARNING', complete: true, results: [] },
            explanationUk: 'Збільшення ОЗП до 64 ГБ.',
          },
        ],
        notes: ['Усі пропозиції повторно перевірені рушієм сумісності.'],
      },
      30000,
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.authority).toBe('JAVA_API');
    expect(parsed?.buildId).toBe('b-1');
    expect(parsed?.buildRevision).toBe(4);
    expect(parsed?.unpricedSkipped).toBe(2);
    expect(parsed?.proposals).toHaveLength(2);
    expect(parsed?.proposals[0].toComponentId).toBe('cpu-ryzen-9-7950x');
    expect(parsed?.proposals[0].costUah).toBe(24999.5);
    expect(parsed?.proposals[0].possiblyOutdated).toBe(true);
    expect(parsed?.proposals[0].gains).toHaveLength(2);
    expect(parsed?.proposals[0].gainPerThousandUah).toBe(2.28);
    // Empty string / boolean must NEVER coerce to 0 UAH (P2-1)
    expect(parsed?.proposals[1].costUah).toBeNull();
    expect(parsed?.proposals[1].priceDeltaUah).toBeNull();
    expect(parsed?.proposals[1].priceSource).toBe('UNKNOWN');

    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;
    const res404 = await requestJavaUpgradeSuggestions('b-mock-1', 10000);
    expect(res404.ok).toBe(false);
    if (!res404.ok) {
      expect(res404.endpointNotReady).toBe(true);
    }
  });

  it('builds deterministic contract-preview proposals respecting Java compatibleWith, extraBudgetUah, and unpricedSkipped reporting', () => {
    const slots = pickStarterSlotsFromCatalog(TEST_CATALOG, 'balanced');
    const build: PCBuildDto = {
      ...createEmptyBuild('Balanced Preview'),
      slots,
      entries: slotsToEntries(slots),
    };
    const compat = {
      CPU: new Set(['cpu-ryzen-7-7800x3d', 'cpu-ryzen-9-7950x']),
      MEMORY: new Set(['ram-gskill-32-ddr5', 'ram-corsair-64-ddr5']),
      GPU: new Set(['gpu-rtx-4070-super']),
      STORAGE: new Set(['ssd-samsung-990-pro-2tb']),
    };

    const unpricedNoBudget = buildContractPreviewUpgrades({
      build,
      catalog: TEST_CATALOG,
      localPrices: [],
      compatibleByCategory: compat,
      extraBudgetUah: null,
    });
    expect(unpricedNoBudget.authority).toBe('CONTRACT_PREVIEW');
    expect(unpricedNoBudget.proposals.length).toBeGreaterThan(0);
    expect(unpricedNoBudget.proposals.every((p) => p.costUah === null && p.priceSource === 'UNKNOWN')).toBe(true);

    const unpricedWithBudget = buildContractPreviewUpgrades({
      build,
      catalog: TEST_CATALOG,
      localPrices: [],
      compatibleByCategory: compat,
      extraBudgetUah: 25000,
    });
    expect(unpricedWithBudget.proposals).toHaveLength(0);
    expect(unpricedWithBudget.unpricedSkipped).toBeGreaterThan(0);

    // Partial pricing with budget: emits both fitting proposal AND unpricedSkipped note
    const partialPrices: LocalPriceRecord[] = [
      { componentId: 'cpu-ryzen-7-7800x3d', priceUah: 18000, seller: 'Rozetka', url: null, observedAt: '2026-12-01' },
      { componentId: 'cpu-ryzen-9-7950x', priceUah: 24500, seller: 'Rozetka', url: null, observedAt: '2026-12-01' },
    ];
    const partialFit = buildContractPreviewUpgrades({
      build,
      catalog: TEST_CATALOG,
      localPrices: partialPrices,
      compatibleByCategory: compat,
      extraBudgetUah: 25000,
      nowMs: Date.parse('2026-12-03T00:00:00Z'),
    });
    expect(partialFit.proposals).toHaveLength(1);
    expect(partialFit.proposals[0].toComponentId).toBe('cpu-ryzen-9-7950x');
    expect(partialFit.unpricedSkipped).toBeGreaterThan(0);
    expect(partialFit.notes.some((n) => n.includes('Пропущено сумісних кандидатів без ціни'))).toBe(true);
  });

  it('prices every unit of a preview replacement and skips empty categories', () => {
    const current = 'ram-gskill-32-ddr5';
    const candidate = 'ram-corsair-64-ddr5';
    const build = {
      ...createEmptyBuild('Memory preview'),
      slots: { ...createEmptyBuild().slots, MEMORY: current },
      entries: [{ componentId: current, category: 'MEMORY' as const, quantity: 2 }],
    };
    const props = {
      build,
      catalog: TEST_CATALOG,
      localPrices: [
        { componentId: current, priceUah: 3000, seller: 'Test', url: null, observedAt: '2026-12-01' },
        { componentId: candidate, priceUah: 4000, seller: 'Test', url: null, observedAt: '2026-12-01' },
      ],
      compatibleByCategory: { MEMORY: new Set([candidate]), GPU: new Set(['gpu-rtx-4070-super']) },
    };
    expect(buildContractPreviewUpgrades({ ...props, extraBudgetUah: 7999 }).proposals).toEqual([]);
    expect(buildContractPreviewUpgrades({ ...props, extraBudgetUah: 8000 }).proposals)
      .toEqual([expect.objectContaining({ fromComponentId: current, quantity: 2, costUah: 8000, priceDeltaUah: 2000 })]);
  });

  it('rejects a stale Java proposal before mutation and preserves the exact storage entry through undo', async () => {
    const primary = { componentId: 'ssd-primary', category: 'STORAGE', quantity: 1 } as const;
    const secondary = { componentId: 'ssd-secondary', category: 'STORAGE', quantity: 2 } as const;
    const replacement = { ...secondary, componentId: 'ssd-upgrade' };
    const storage = RAW_JAVA_CATALOG_ITEMS.find((item) => item.category === 'STORAGE');
    const mock = createMockJavaBridge({
      catalogItems: [primary, secondary, replacement].map((e) => ({ ...storage, id: e.componentId })),
    });
    let remotePath = '';
    let staleResponse = false;
    let staleOnApply = false;
    let applyWrites = 0;
    let upgradeRequests = 0;
    let delayManualPrice = false;
    let releaseManualPrice: (() => void) | undefined;
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        if (delayManualPrice && req.method === 'PUT' && req.path.includes('/manual-prices/')) {
          await new Promise<void>((resolve) => { releaseManualPrice = resolve; });
        }
        if (req.method === 'POST' && req.path.endsWith('/upgrades')) {
          upgradeRequests += 1;
          remotePath = req.path.slice(0, -'/upgrades'.length);
          const remote = await mock.bridge.apiRequest({ method: 'GET', path: remotePath });
          const { build } = JSON.parse(remote.body);
          return {
            status: 200, contentType: 'application/json',
            body: JSON.stringify({
              buildId: build.id, buildRevision: build.revision + (staleResponse ? 1 : 0),
              proposals: [{
                currentComponentId: secondary.componentId, replacementComponentId: replacement.componentId,
                category: 'STORAGE', quantity: 2,
              }],
            }),
          };
        }
        if (staleOnApply && req.method === 'GET' && req.path === remotePath) {
          const remote = await mock.bridge.apiRequest(req);
          const view = JSON.parse(remote.body);
          view.build.revision += 1;
          return { ...remote, body: JSON.stringify(view) };
        }
        if (staleOnApply && req.path.startsWith(remotePath + '/items')) applyWrites += 1;
        return mock.bridge.apiRequest(req);
      },
    };
    const { result } = renderHook(() => useForge(), { wrapper: ForgeProvider });
    await waitFor(() => expect(result.current.javaApiState).toBe('ready'));
    act(() => result.current.applyRecommendedEntries('Storage test', [primary, secondary]));
    await waitFor(() => expect(result.current.validation).not.toBeNull());

    delayManualPrice = true;
    act(() => result.current.setManualPrice(secondary.componentId, 3000));
    await waitFor(() => expect(releaseManualPrice).toBeDefined());
    await act(async () => { expect((await result.current.requestUpgradeSuggestions()).ok).toBe(false); });
    expect(upgradeRequests).toBe(0);
    delayManualPrice = false;
    await act(async () => releaseManualPrice?.());

    staleResponse = true;
    await act(async () => { expect((await result.current.requestUpgradeSuggestions()).ok).toBe(false); });
    expect(result.current.upgradeResult).toBeNull();

    staleResponse = false;
    await act(async () => { expect((await result.current.requestUpgradeSuggestions()).ok).toBe(true); });
    staleOnApply = true;
    await act(async () => result.current.applyUpgradeProposal(result.current.upgradeResult!.proposals[0]));
    expect(result.current.build.entries).toEqual([primary, secondary]);
    expect(result.current.upgradeErrorUk).toMatch(/Збірка Java змінилася/);
    expect(applyWrites).toBe(0);

    staleOnApply = false;
    await act(async () => { expect((await result.current.requestUpgradeSuggestions()).ok).toBe(true); });
    await act(async () => result.current.applyUpgradeProposal(result.current.upgradeResult!.proposals[0]));
    expect(result.current.build.entries).toEqual([primary, replacement]);
    expect(result.current.build.slots.STORAGE).toBe(primary.componentId);
    expect(result.current.build.manualPrices[secondary.componentId]).toBeUndefined();
    act(() => result.current.undoLastUpgrade());
    expect(result.current.build.entries).toEqual([primary, secondary]);
    expect(result.current.build.manualPrices[secondary.componentId].priceUah).toBe(3000);
  });

  it('persists Undo across tab switches, aborts in-flight Cancel cleanly, and surfaces Java What-If errors instead of 0 proposals', async () => {
    const mock = createMockJavaBridge({ available: true });
    let resolveDelayedUpgrades: ((val: { status: number; contentType: string; body: string }) => void) | null = null;
    let mode: 'delay' | 'ready' | 'compat-fail' = 'delay';

    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        if (req.method === 'POST' && /\/api\/v1\/builds\/[^/]+\/upgrades$/.test(req.path)) {
          if (mode === 'delay') {
            return new Promise((resolve) => {
              resolveDelayedUpgrades = resolve;
            });
          }
          if (mode === 'compat-fail') {
            return { status: 404, contentType: 'application/json', body: '{}' };
          }
          const remote = await mock.bridge.apiRequest({
            method: 'GET', path: req.path.slice(0, -'/upgrades'.length),
          });
          const { build } = JSON.parse(remote.body);
          return {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              buildId: build.id,
              buildRevision: build.revision,
              extraBudgetUah: null,
              unpricedSkipped: 0,
              proposals: [
                {
                  currentComponentId: 'cpu-ryzen-7-7800x3d',
                  replacementComponentId: 'cpu-ryzen-9-7950x',
                  category: 'CPU',
                  quantity: 1,
                  price: {
                    unitPriceUah: 24500,
                    source: 'LOCAL',
                    asOf: '2026-12-01T00:00:00Z',
                    possiblyOutdated: false,
                  },
                  costUah: 24500,
                  gains: [{ attribute: 'cores', labelUk: 'Ядра', from: 8, to: 16, percent: 100.0 }],
                  gainPercent: 100.0,
                  gainPerThousandUah: 4.08,
                  compatibility: { overall: 'PASS', complete: true, results: [] },
                  explanationUk: 'Апгрейд на 16-ядерний Ryzen 9 7950X.',
                },
              ],
              notes: ['Перевірено Java Compatibility Engine.'],
            }),
          };
        }
        if (mode === 'compat-fail' && req.method === 'GET' && req.path.includes('compatibleWith=')) {
          return { status: 500, contentType: 'application/json', body: '{}' };
        }
        return mock.bridge.apiRequest(req);
      },
    };

    render(<App />);
    await waitFor(() => expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy());

    // 1. In-flight Cancel prevents late response resurrection (P1-1)
    fireEvent.click(screen.getByRole('button', { name: /^Апгрейд$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Знайти апгрейди/i }));
    await waitFor(() => expect(resolveDelayedUpgrades).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /Скасувати перегляд апгрейдів/i }));
    resolveDelayedUpgrades!({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ proposals: [], notes: ['Late ghost'] }),
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/Late ghost/i)).toBeNull();

    // 2. Preview fallback surfaces Java compatibleWith failure as alert instead of fake 0 proposals (P1-3)
    mode = 'compat-fail';
    fireEvent.click(screen.getByRole('button', { name: /Знайти апгрейди/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/Не вдалося перевірити сумісність кандидатів у Java Core/i)).toBeTruthy();
    });

    // 3. Apply proposal, switch to Diagnostics tab & back -> Undo persists cleanly (P1-2)
    mode = 'ready';
    fireEvent.click(screen.getByRole('button', { name: /Знайти апгрейди/i }));
    await waitFor(() => {
      expect(screen.getByText(/Java FR14/i)).toBeTruthy();
      expect(screen.getByText(/Ядра: 8 → 16 \(\+100%\)/i)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Застосувати/i }));
    await waitFor(() => expect(screen.getByText(/Застосовано: AMD Ryzen 9 7950X/i)).toBeTruthy());

    // Switch Studio tab to Diagnostics and back to Upgrades: Undo button MUST survive!
    fireEvent.click(screen.getByRole('button', { name: /Діагностика/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Апгрейд$/ }));
    expect(screen.getByText(/Застосовано: AMD Ryzen 9 7950X/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Повернути/i }));
    await waitFor(() => expect(screen.queryByText(/Застосовано: AMD Ryzen 9 7950X/i)).toBeNull());
  });
});
