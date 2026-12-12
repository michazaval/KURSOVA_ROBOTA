import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import {
  parseJavaUpgradeSuggestions,
  requestJavaUpgradeSuggestions,
  resetJavaSyncCacheForTests,
} from '../data/apiClient';
import { createMockJavaBridge, RAW_JAVA_CATALOG_ITEMS } from './testFixtures';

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

describe('FR14 Upgrade Suggestions API client and UI (#54 + Claude #52)', () => {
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
      expect(res404.errorUk).toMatch(/HTTP 404/);
    }
  });

  it.each(['before-search', 'before-search-with-draft', 'before-read', 'during-write'])('preserves a concurrent Java change %s and replaces storage at capacity', async (timing) => {
    const primary = { componentId: 'ssd-primary', category: 'STORAGE', quantity: 14 } as const;
    const secondary = { componentId: 'ssd-secondary', category: 'STORAGE', quantity: 2 } as const;
    const replacement = { ...secondary, componentId: 'ssd-upgrade' };
    const storage = RAW_JAVA_CATALOG_ITEMS.find((item) => item.category === 'STORAGE');
    const mock = createMockJavaBridge({
      catalogItems: [primary, secondary, replacement].map((e) => ({ ...storage, id: e.componentId })),
    });
    let remotePath = '';
    let staleResponse = false;
    let staleOnApply = false;
    let resumeRefresh: (() => void) | undefined;
    let moved: Awaited<ReturnType<typeof mock.bridge.apiRequest>> | undefined;
    const renameExternally = () => mock.bridge.apiRequest({
      method: 'PATCH', path: remotePath, body: JSON.stringify({ name: 'Changed elsewhere' }),
    });
    let rejectUndo = false;
    let applyWrites = 0;
    let upgradeRequests = 0;
    let buildReads = 0;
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
        if (req.method === 'GET' && req.path === remotePath) buildReads += 1;
        if (timing === 'before-search-with-draft' && staleOnApply && !resumeRefresh
          && req.method === 'GET' && req.path === remotePath) {
          await new Promise<void>((resolve) => { resumeRefresh = resolve; });
        }
        if (rejectUndo && req.method === 'POST' && req.path === remotePath + '/items') {
          return { status: 500, contentType: 'application/json', body: '{"code":"storage"}' };
        }
        if (staleOnApply && timing === 'during-write' && !moved
          && req.method === 'POST' && req.path === remotePath + '/items') {
          moved = await renameExternally();
        }
        if (staleOnApply && req.path.startsWith(remotePath) && req.method !== 'GET') applyWrites += 1;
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
    if (timing.startsWith('before-search')) {
      moved = await renameExternally();
      staleOnApply = true;
      if (timing === 'before-search-with-draft') {
        let search!: ReturnType<typeof result.current.requestUpgradeSuggestions>;
        act(() => { search = result.current.requestUpgradeSuggestions(); });
        await waitFor(() => expect(resumeRefresh).toBeDefined());
        act(() => result.current.renameBuild('Typing a new name'));
        await act(async () => {
          resumeRefresh?.();
          expect((await search).ok).toBe(false);
        });
      } else {
        await act(async () => { expect((await result.current.requestUpgradeSuggestions()).ok).toBe(false); });
      }
    } else {
      await act(async () => { expect((await result.current.requestUpgradeSuggestions()).ok).toBe(true); });
      if (timing === 'before-read') moved = await renameExternally();
      staleOnApply = true;
      await act(async () => result.current.applyUpgradeProposal(result.current.upgradeResult!.proposals[0]));
    }
    expect(result.current.build.entries).toEqual([primary, secondary]);
    expect(result.current.toast).toMatch(/Збірка Java змінилася/);
    expect(moved?.status).toBe(200);
    const expectedName = timing === 'before-search-with-draft' ? 'Typing a new name' : 'Changed elsewhere';
    await waitFor(() => expect(result.current.build.name).toBe(expectedName));
    const afterRefusal = JSON.parse((await mock.bridge.apiRequest({ method: 'GET', path: remotePath })).body).build;
    expect(afterRefusal).toEqual(JSON.parse(moved!.body).build);
    expect(applyWrites).toBe(timing === 'during-write' ? 1 : 0);

    // A later catalog change must be re-checked by Java, not answered from the adopted view.
    const readsBeforeReload = buildReads;
    await act(async () => { await result.current.reloadCatalog(); });
    await waitFor(() => expect(buildReads).toBeGreaterThan(readsBeforeReload));

    staleOnApply = false;
    // The renderer adopts the latest Java revision without writing over it.
    await waitFor(async () => { expect((await result.current.requestUpgradeSuggestions()).ok).toBe(true); });
    // waitFor can resolve before React has rendered the new result
    await waitFor(() => expect(result.current.upgradeResult).not.toBeNull());
    const readJava = async () => JSON.parse((await mock.bridge.apiRequest({ method: 'GET', path: remotePath })).body).build;
    const originalPrice = (await readJava()).manualPrices[secondary.componentId];
    await act(async () => result.current.applyUpgradeProposal(result.current.upgradeResult!.proposals[0]));
    expect(result.current.build.entries).toEqual([primary, replacement]);
    expect(result.current.build.slots.STORAGE).toBe(primary.componentId);
    expect(result.current.build.manualPrices[secondary.componentId]).toBeUndefined();
    await waitFor(async () => expect((await readJava()).entries).toEqual([primary, replacement]));
    rejectUndo = true;
    await act(async () => { await result.current.undoLastUpgrade(); });
    expect(result.current.upgradeErrorUk).toMatch(/HTTP 500/);
    expect(result.current.lastAppliedUpgrade).not.toBeNull();
    expect(result.current.build.entries).toEqual([primary, replacement]);
    expect((await readJava()).entries).toEqual([primary, replacement]);
    rejectUndo = false;
    await waitFor(async () => {
      await act(async () => { await result.current.undoLastUpgrade(); });
      expect(result.current.build.entries).toEqual([primary, secondary]);
    });
    expect(result.current.build.entries).toEqual([primary, secondary]);
    expect(result.current.build.manualPrices[secondary.componentId]).toEqual(originalPrice);
    expect((await readJava()).manualPrices[secondary.componentId]).toEqual(originalPrice);
  });

  it('never builds its own proposals when the Java upgrade endpoint answers 404', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => req.method === 'POST' && req.path.endsWith('/upgrades')
        ? { status: 404, contentType: 'application/json', body: '{"code":"not-found"}' }
        : mock.bridge.apiRequest(req),
    };
    const { result } = renderHook(() => useForge(), { wrapper: ForgeProvider });
    await waitFor(() => expect(result.current.javaApiState).toBe('ready'));
    act(() => result.current.applyRecommendedEntries('404 test', [
      { componentId: 'cpu-ryzen-7-7800x3d', category: 'CPU', quantity: 1 },
    ]));
    await waitFor(() => expect(result.current.validation).not.toBeNull());
    await waitFor(async () => {
      expect((await result.current.requestUpgradeSuggestions()).ok).toBe(false);
      expect(result.current.upgradeErrorUk).toMatch(/HTTP 404/);
    });
    expect(result.current.upgradeResult).toBeNull();
  });

  it.each([400, 500])('keeps the replaced part in Java when the atomic write returns HTTP %s', async (status) => {
    const primary = { componentId: 'ssd-primary', category: 'STORAGE', quantity: 1 } as const;
    const secondary = { componentId: 'ssd-secondary', category: 'STORAGE', quantity: 2 } as const;
    const storage = RAW_JAVA_CATALOG_ITEMS.find((item) => item.category === 'STORAGE');
    const mock = createMockJavaBridge({
      catalogItems: ['ssd-primary', 'ssd-secondary', 'ssd-upgrade'].map((id) => ({ ...storage, id })),
    });
    let buildPath = '';
    let armed = false;
    let failed = false;
    const javaItemsAfterWrite: string[][] = [];
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        if (req.method === 'POST' && req.path.endsWith('/upgrades')) {
          buildPath = req.path.slice(0, -'/upgrades'.length);
          const { build } = JSON.parse((await mock.bridge.apiRequest({ method: 'GET', path: buildPath })).body);
          return {
            status: 200, contentType: 'application/json',
            body: JSON.stringify({
              buildId: build.id, buildRevision: build.revision,
              proposals: [{ currentComponentId: 'ssd-secondary', replacementComponentId: 'ssd-upgrade', category: 'STORAGE', quantity: 2 }],
            }),
          };
        }
        const isItemWrite = req.method !== 'GET' && req.path.startsWith(`${buildPath}/items`);
        if (armed && isItemWrite && !failed && req.method === 'POST') {
          failed = true;
          return { status, contentType: 'application/json', body: '{}' };
        }
        const res = await mock.bridge.apiRequest(req);
        if (armed && isItemWrite) {
          javaItemsAfterWrite.push(JSON.parse(res.body).build.entries.map((e: { componentId: string }) => e.componentId));
        }
        return res;
      },
    };
    const javaItems = async () => JSON.parse((await mock.bridge.apiRequest({ method: 'GET', path: buildPath })).body)
      .build.entries.map((e: { componentId: string }) => e.componentId).sort();
    const { result } = renderHook(() => useForge(), { wrapper: ForgeProvider });
    await waitFor(() => expect(result.current.javaApiState).toBe('ready'));
    act(() => result.current.applyRecommendedEntries('Failure test', [primary, secondary]));
    await waitFor(() => expect(result.current.validation).not.toBeNull());
    await act(async () => { expect((await result.current.requestUpgradeSuggestions()).ok).toBe(true); });

    armed = true;
    await act(async () => result.current.applyUpgradeProposal(result.current.upgradeResult!.proposals[0]));
    expect(failed).toBe(true);
    expect(result.current.build.entries).toEqual([primary, secondary]);
    expect(javaItemsAfterWrite.every((items) => items.includes('ssd-secondary'))).toBe(true);
    // The failed atomic write left Java unchanged.
    await waitFor(async () => expect(await javaItems()).toEqual(['ssd-primary', 'ssd-secondary']));
    expect(result.current.upgradeErrorUk).toContain(`HTTP ${status}`);
  });

  it('persists Undo across tab switches, aborts in-flight Cancel cleanly, and surfaces Java errors instead of 0 proposals', async () => {
    const mock = createMockJavaBridge({ available: true });
    let resolveDelayedUpgrades: ((val: { status: number; contentType: string; body: string }) => void) | null = null;
    let mode: 'delay' | 'ready' | 'java-fail' = 'delay';

    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        if (req.method === 'POST' && /\/api\/v1\/builds\/[^/]+\/upgrades$/.test(req.path)) {
          if (mode === 'delay') {
            return new Promise((resolve) => {
              resolveDelayedUpgrades = resolve;
            });
          }
          if (mode === 'java-fail') {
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
        return mock.bridge.apiRequest(req);
      },
    };

    render(<App />);
    await waitFor(() => expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy());

    // 1. In-flight Cancel prevents late response resurrection (P1-1)
    fireEvent.click(screen.getByRole('tab', { name: /^Апгрейд$/ }));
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

    // 2. A Java failure is an alert, never an empty or locally invented list (P1-3)
    mode = 'java-fail';
    fireEvent.click(screen.getByRole('button', { name: /Знайти апгрейди/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/Помилка пошуку апгрейдів у Java API \(HTTP 404\)/i)).toBeTruthy();
    });

    // 3. Apply proposal, switch to Diagnostics tab & back -> Undo persists cleanly (P1-2)
    mode = 'ready';
    fireEvent.click(screen.getByRole('button', { name: /Знайти апгрейди/i }));
    await waitFor(() => {
      expect(screen.getByText(/^Перевірено$/)).toBeTruthy();
      expect(screen.getByText(/Ядра: 8 → 16 \(\+100%\)/i)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Застосувати/i }));
    await waitFor(() => expect(screen.getByText(/Застосовано: AMD Ryzen 9 7950X/i)).toBeTruthy());

    // Switch Studio tab to Diagnostics and back to Upgrades: Undo button MUST survive!
    fireEvent.click(screen.getByRole('tab', { name: /Діагностика/i }));
    fireEvent.click(screen.getByRole('tab', { name: /^Апгрейд$/ }));
    expect(screen.getByText(/Застосовано: AMD Ryzen 9 7950X/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Повернути/i }));
    // The undo round-trip can exceed waitFor's 1 s default when the heavy 3D collision suite runs in parallel.
    await waitFor(() => expect(screen.queryByText(/Застосовано: AMD Ryzen 9 7950X/i)).toBeNull(), { timeout: 5000 });
    // The whole round-trip needs more than the 5 s default test budget under the same load.
  }, 15000);
});
