import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
import { createMockJavaBridge, TEST_CATALOG } from './testFixtures';

vi.mock('../scene/ForgeViewport3D', () => ({
  default: () => <div data-testid="mock-viewport-3d">3D Viewport</div>,
}));

import { App } from '../App';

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

describe('FR14 Upgrade Suggestions API Client & Contract Preview (#54)', () => {
  it('parses authoritative Java POST /builds/{id}/upgrades responses without fabricating missing prices', async () => {
    const parsed = parseJavaUpgradeSuggestions(
      {
        proposals: [
          {
            rank: 1,
            category: 'CPU',
            fromComponentId: 'cpu-ryzen-7-7800x3d',
            toComponentId: 'cpu-ryzen-9-7950x',
            priceDeltaUah: 6500.5,
            priceSource: 'LOCAL',
            priceAsOf: '2026-10-01',
            possiblyOutdated: true,
            compatibilityStatus: 'PASS',
            valueRuleUk: '+8 ядер / 6 500,50 ₴',
            explanationUk: 'Подвоєння кількості ядер для рендерингу на поточному сокеті AM5.',
          },
          {
            rank: 2,
            category: 'MEMORY',
            fromComponentId: 'ram-gskill-32-ddr5',
            toComponentId: 'ram-corsair-64-ddr5',
            priceDeltaUah: null,
            priceSource: 'UNKNOWN',
            compatibilityStatus: 'WARNING',
            explanationUk: 'Збільшення ОЗП до 64 ГБ (ціна невідома — доплата не припускається).',
          },
        ],
        notes: ['Усі пропозиції повторно перевірені рушієм сумісності.'],
      },
      15000,
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.authority).toBe('JAVA_API');
    expect(parsed?.proposals).toHaveLength(2);
    expect(parsed?.proposals[0].priceDeltaUah).toBe(6500.5);
    expect(parsed?.proposals[0].possiblyOutdated).toBe(true);
    expect(parsed?.proposals[1].priceDeltaUah).toBeNull();
    expect(parsed?.proposals[1].priceSource).toBe('UNKNOWN');

    // HTTP 404 returns endpointNotReady: true cleanly
    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;
    const res404 = await requestJavaUpgradeSuggestions('b-mock-1', 10000);
    expect(res404.ok).toBe(false);
    if (!res404.ok) {
      expect(res404.endpointNotReady).toBe(true);
    }
  });

  it('builds deterministic contract-preview proposals respecting Java compatibleWith, extraBudgetUah, and unpriced honesty', () => {
    const slots = pickStarterSlotsFromCatalog(TEST_CATALOG, 'balanced');
    const build: PCBuildDto = {
      ...createEmptyBuild('Balanced Preview'),
      slots,
      entries: slotsToEntries(slots),
    };
    const compat = {
      CPU: new Set(['cpu-ryzen-7-7800x3d', 'cpu-ryzen-9-7950x']),
      MEMORY: new Set(['ram-gskill-32-ddr5', 'ram-corsair-64-ddr5']),
      GPU: new Set(['gpu-rtx-4070-super']), // 4090 excluded by Fractal North clearance conflict
      STORAGE: new Set(['ssd-samsung-990-pro-2tb']),
    };

    // Unpriced with NO extraBudget: lists compatible upgrades honestly with priceDeltaUah: null
    const unpricedNoBudget = buildContractPreviewUpgrades({
      build,
      catalog: TEST_CATALOG,
      localPrices: [],
      compatibleByCategory: compat,
      extraBudgetUah: null,
    });
    expect(unpricedNoBudget.authority).toBe('CONTRACT_PREVIEW');
    expect(unpricedNoBudget.proposals.length).toBeGreaterThan(0);
    expect(unpricedNoBudget.proposals.every((p) => p.priceDeltaUah === null && p.priceSource === 'UNKNOWN')).toBe(true);
    expect(unpricedNoBudget.proposals.some((p) => p.toComponentId === 'gpu-rtx-4090-strix')).toBe(false);

    // Unpriced WITH extraBudget: never assumes unknown price is 0 UAH
    const unpricedWithBudget = buildContractPreviewUpgrades({
      build,
      catalog: TEST_CATALOG,
      localPrices: [],
      compatibleByCategory: compat,
      extraBudgetUah: 10000,
    });
    expect(unpricedWithBudget.proposals).toHaveLength(0);
    expect(unpricedWithBudget.notes.some((n) => n.includes('невідома ціна не вважається 0 ₴'))).toBe(true);

    // Priced with extraBudget: ranks & filters cleanly by known LOCAL price delta
    const prices: LocalPriceRecord[] = [
      { componentId: 'cpu-ryzen-7-7800x3d', priceUah: 18000, seller: 'Rozetka', url: null, observedAt: '2026-12-01' },
      { componentId: 'cpu-ryzen-9-7950x', priceUah: 24500, seller: 'Rozetka', url: null, observedAt: '2026-12-01' },
      { componentId: 'ram-gskill-32-ddr5', priceUah: 5200, seller: 'Telemart', url: null, observedAt: '2026-12-01' },
      { componentId: 'ram-corsair-64-ddr5', priceUah: 12000, seller: 'Telemart', url: null, observedAt: '2026-10-01' },
    ];
    const pricedFit = buildContractPreviewUpgrades({
      build,
      catalog: TEST_CATALOG,
      localPrices: prices,
      compatibleByCategory: compat,
      extraBudgetUah: 7000,
      nowMs: Date.parse('2026-12-03T00:00:00Z'),
    });
    expect(pricedFit.proposals).toHaveLength(2);
    expect(pricedFit.proposals.every((p) => (p.priceDeltaUah ?? 999999) <= 7000)).toBe(true);
    expect(pricedFit.proposals.some((p) => p.toComponentId === 'ram-corsair-64-ddr5' && p.possiblyOutdated)).toBe(true);
  });

  it('supports UpgradePanel in Studio & Workspace: cancel leaves build unchanged, apply updates build + undo restores', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        if (req.method === 'POST' && /\/api\/v1\/builds\/[^/]+\/upgrades$/.test(req.path)) {
          return {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              proposals: [
                {
                  rank: 1,
                  category: 'CPU',
                  fromComponentId: 'cpu-ryzen-7-7800x3d',
                  toComponentId: 'cpu-ryzen-9-7950x',
                  priceDeltaUah: 6500,
                  priceSource: 'LOCAL',
                  priceAsOf: '2026-12-01',
                  possiblyOutdated: false,
                  compatibilityStatus: 'PASS',
                  explanationUk: 'Апгрейд на 16-ядерний Ryzen 9 7950X без заміни материнської плати.',
                },
              ],
              notes: ['Перевірено Java Compatibility Engine.'],
            }),
          };
        }
        return mock.bridge.apiRequest(req);
      },
    };

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });

    // Open Upgrades tab in StudioView
    fireEvent.click(screen.getByRole('button', { name: /^Апгрейд$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Знайти апгрейди/i }));

    await waitFor(() => {
      expect(screen.getByText(/Java FR14/i)).toBeTruthy();
      expect(screen.getByText(/Апгрейд на 16-ядерний Ryzen 9 7950X/i)).toBeTruthy();
    });

    // Cancel leaves build completely unchanged (still Ryzen 7 7800X3D)
    fireEvent.click(screen.getByRole('button', { name: /Скасувати перегляд апгрейдів/i }));
    expect(screen.queryByText(/Апгрейд на 16-ядерний Ryzen 9 7950X/i)).toBeNull();
    expect(screen.getAllByText(/AMD Ryzen 7 7800X3D/i).length).toBeGreaterThan(0);

    // Switch to Workspace, open Upgrade tab, fetch and APPLY proposal
    fireEvent.keyDown(window, { key: '2', altKey: true });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Апгрейд \(FR14\)/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Апгрейд \(FR14\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Знайти апгрейди/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Застосувати/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Застосувати/i }));

    await waitFor(() => {
      expect(screen.getByText(/Застосовано: AMD Ryzen 9 7950X/i)).toBeTruthy();
    });

    // Undo restores original Ryzen 7 7800X3D cleanly
    fireEvent.click(screen.getByRole('button', { name: /Повернути/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Застосовано: AMD Ryzen 9 7950X/i)).toBeNull();
    });
  });
});
