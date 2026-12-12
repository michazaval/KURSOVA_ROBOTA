import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../App';
import { resetJavaSyncCacheForTests } from '../data/apiClient';
import { describeNoUpgradeState } from '../data/emptyStateMessages';
import { createMockJavaBridge } from './testFixtures';

vi.mock('../scene/ForgeViewport3D', () => ({
  default: ({ compact }: { compact?: boolean }) => (
    <div data-testid={compact ? 'mock-3d-compact' : 'mock-3d-studio'}>Mock 3D Viewport</div>
  ),
}));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('forge.reducedMotion.v1', 'true');
  resetJavaSyncCacheForTests();
});

afterEach(() => {
  cleanup();
  delete window.forgeBridge;
  resetJavaSyncCacheForTests();
});

describe('Ukrainian Error & Empty States (#67)', () => {
  it('shows actionable Ukrainian checklist when Java fails to start and recovers on retry', async () => {
    const mock = createMockJavaBridge({ available: false });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Локальний сервіс FORGE недоступний/i)).toBeTruthy();
    });
    expect(screen.getByText(/Що перевірити:/i)).toBeTruthy();
    expect(screen.getByText(/jre\/ та файл api\/forge-desktop-api\.jar/i)).toBeTruthy();
    expect(screen.getByText(/Windows SmartScreen/i)).toBeTruthy();
    expect(screen.queryByText(/AMD Ryzen 7 7800X3D/i)).toBeNull();

    mock.setAvailable(true);
    fireEvent.click(screen.getByRole('button', { name: /Спробувати ще раз/i }));

    await waitFor(() => {
      expect(screen.getByText(/Каталог і порівняння/i)).toBeTruthy();
    });
  });

  it('shows empty-build Diagnostics CTA for untouched empty startup draft and synced empty build', async () => {
    const mock = createMockJavaBridge();
    // Simulate startup recommendation failure so app boots with an untouched empty build (0/8)
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        if (req.method === 'POST' && req.path === '/api/v1/recommendations') {
          return { status: 503, contentType: 'application/json', body: '{"code":"rec-failed"}' };
        }
        return mock.bridge.apiRequest(req);
      },
    };

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Каталог і порівняння/i)).toBeTruthy();
    });

    // Untouched empty build: DiagnosticsPanel shows ПОРОЖНЯ + CTA instead of stuck ОЧІКУВАННЯ
    expect(screen.getByText(/^ПОРОЖНЯ$/i)).toBeTruthy();
    expect(screen.getByText(/Збірка поки що порожня/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Відкрити «Гід»/i })).toBeTruthy();

    // Switch to Workspace, add a GPU, then clear it -> synced empty build also shows empty CTA
    fireEvent.click(screen.getByRole('button', { name: /Робоча область/i }));
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /У збірку/i }).length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getAllByRole('button', { name: /У збірку/i })[0]);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Очистити слот Відеокарта/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Очистити слот Відеокарта/i }));

    await waitFor(() => {
      expect(screen.getByText(/Збірка поки що порожня/i)).toBeTruthy();
    });
  });

  it('shows persistent alert with next actions on corrupted build JSON and unknown component ID without modifying current build', async () => {
    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Каталог і порівняння/i)).toBeTruthy();
    });

    const nameInput = screen.getByLabelText('Назва збірки') as HTMLInputElement;
    const initialBuildName = nameInput.value;
    expect(screen.getByText('8/8')).toBeTruthy();

    const jsonInput = screen.getByLabelText('Вибір JSON-файлу збірки') as HTMLInputElement;

    // 1. Corrupted JSON syntax
    const brokenFile = new File(['{not-valid-json'], 'broken.json', { type: 'application/json' });
    fireEvent.change(jsonInput, { target: { files: [brokenFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Не вдалося імпортувати збірку JSON/i)).toBeTruthy();
    });
    expect(screen.getAllByText(/Пошкоджений JSON-файл/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Поточну збірку не змінено/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Обрати інший JSON/i })).toBeTruthy();
    // Current build remains untouched
    expect((screen.getByLabelText('Назва збірки') as HTMLInputElement).value).toBe(initialBuildName);
    expect(screen.getByText('8/8')).toBeTruthy();

    // 2. Unknown componentId in schemaVersion 1 build
    const unknownCompJson = JSON.stringify({
      schemaVersion: 1,
      build: {
        id: 'build-unknown-comp',
        name: 'Unknown Parts Build',
        revision: 0,
        entries: [{ componentId: 'cpu-does-not-exist', category: 'CPU', quantity: 1 }],
        manualPrices: {},
      },
    });
    const unknownFile = new File([unknownCompJson], 'unknown.json', { type: 'application/json' });
    fireEvent.change(jsonInput, { target: { files: [unknownFile] } });

    await waitFor(() => {
      expect(
        screen.getAllByText(/відсутній у поточному каталозі — додайте його в каталог/i).length,
      ).toBeGreaterThanOrEqual(1);
    });
    expect((screen.getByLabelText('Назва збірки') as HTMLInputElement).value).toBe(initialBuildName);
    expect(screen.getByText('8/8')).toBeTruthy();

    // Dismiss alert cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Закрити помилку імпорту збірки' }));
    expect(screen.queryByText(/Не вдалося імпортувати збірку JSON/i)).toBeNull();
  });

  it('shows persistent CSV error guidance in Studio and Workspace without damaging prior prices', async () => {
    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Каталог і порівняння/i)).toBeTruthy();
    });

    // First import a valid CSV price for 1 component so we can verify atomic preservation + partial-price guidance
    const topCsvInput = screen.getByLabelText('Вибір CSV-файлу цін') as HTMLInputElement;
    const validCsv = new File(
      [
        'componentId;priceUah;seller;url;observedAt\ncpu-ryzen-7-7800x3d;18499;Rozetka;https://rozetka.com.ua/p1;2026-12-01',
      ],
      'valid.csv',
      { type: 'text/csv' },
    );
    fireEvent.change(topCsvInput, { target: { files: [validCsv] } });
    await waitFor(() => {
      expect(screen.getByText(/18\s?499 ₴/)).toBeTruthy();
    });

    // Trigger broken CSV from TopBar while in Studio mode
    const badCsv = new File(['wrong;header\na;1'], 'bad.csv', { type: 'text/csv' });
    fireEvent.change(topCsvInput, { target: { files: [badCsv] } });

    await waitFor(() => {
      expect(screen.getByText(/Помилка імпорту CSV-файлу цін/i)).toBeTruthy();
    });
    expect(screen.getByText(/Попередні ціни збережено/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Спробувати інший CSV/i })).toBeTruthy();
    // Prior price stays intact
    expect(screen.getByText(/18\s?499 ₴/)).toBeTruthy();

    // Switch to Workspace: inline CSV error banner replaces Studio banner (no duplicate banners)
    fireEvent.click(screen.getByRole('button', { name: /Робоча область/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Спробувати інший CSV/i })).toBeTruthy();
    });
    expect(screen.queryByText(/Помилка імпорту CSV-файлу цін/i)).toBeNull();
    expect(screen.getByText(/Локальних цін: 1/i)).toBeTruthy();

    // Set a budget higher than the single priced part -> partial-price UNKNOWN guidance appears
    const budgetInput = screen.getByLabelText(/Бюджет \(₴\)/i) as HTMLInputElement;
    fireEvent.change(budgetInput, { target: { value: '90000' } });
    await waitFor(() => {
      expect(
        screen.getByText(/Додайте ручну ціну для позицій без ціни або імпортуйте оновлений CSV/i),
      ).toBeTruthy();
    });

    // Clear CSV error
    fireEvent.click(screen.getByRole('button', { name: 'Закрити помилку імпорту CSV' }));
    expect(screen.queryByRole('button', { name: /Спробувати інший CSV/i })).toBeNull();
  });

  it('shows honest no-prices guidance (never 0 ₴) and contextual empty search actions in Workspace', async () => {
    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Каталог і порівняння/i)).toBeTruthy();
    });

    // Switch to Workspace -> zero prices initially
    fireEvent.click(screen.getByRole('button', { name: /Робоча область/i }));
    await waitFor(() => {
      expect(screen.getByText(/^бюджет не перевірено — немає цін$/i)).toBeTruthy();
    });
    expect(
      screen.getByText(/Невідома ціна ніколи не прирівнюється до 0 ₴ — імпортуйте CSV/i),
    ).toBeTruthy();

    // Empty search with query
    const searchInput = screen.getByLabelText('Текстовий пошук по каталогу') as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: 'НеіснуючаМодель999' } });

    await waitFor(() => {
      expect(screen.getByText(/За запитом «НеіснуючаМодель999» нічого не знайдено/i)).toBeTruthy();
    });

    // Also enable compatibleOnly filter -> shows explanation and "Показати всі моделі" CTA
    const compatLabel = screen.getByText(/Приховати несумісні/i).closest('label');
    const compatCb = compatLabel?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(compatCb);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Показати всі моделі/i })).toBeTruthy();
    });

    // Reset filters restores rows (default Workspace category is GPU)
    fireEvent.click(screen.getByRole('button', { name: /Скинути фільтри/i }));
    await waitFor(() => {
      expect(screen.getByText(/NVIDIA GeForce RTX 4070 SUPER FE/i)).toBeTruthy();
    });

    // Switch back to Studio -> shows no-prices next-action hint under "Ціна невідома"
    fireEvent.click(screen.getAllByRole('button', { name: /^Студія$/i })[0]);
    await waitFor(() => {
      expect(
        screen.getByText(/Ціни не задано — імпортуйте CSV у верхній панелі або введіть ручну ціну/i),
      ).toBeTruthy();
    });
  });

  it('does not blame incompatibility when nothing shows that models were hidden for it', async () => {
    window.forgeBridge = createMockJavaBridge().bridge;
    render(<App />);
    await waitFor(() => expect(screen.getByText(/Каталог і порівняння/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Робоча область/i }));
    fireEvent.click((await screen.findByText(/Приховати несумісні/i)).closest('label')!.querySelector('input')!);
    fireEvent.change(screen.getByPlaceholderText(/Пошук/i), { target: { value: 'zzzz-no-such-model' } });
    expect(await screen.findByText(/За запитом «zzzz-no-such-model» нічого не знайдено/i)).toBeTruthy();
    expect(screen.queryByText(/приховано через несумісність/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Показати всі моделі/i })).toBeTruthy();
  });

  it('shows empty-category CTA when a catalog category has zero components', async () => {
    const noCoolers = (await import('./testFixtures')).RAW_JAVA_CATALOG_ITEMS.filter(
      (i) => i.category !== 'COOLER',
    );
    const mock = createMockJavaBridge({ catalogItems: noCoolers });
    window.forgeBridge = mock.bridge;

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Каталог і порівняння/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Робоча область/i }));
    await waitFor(() => {
      expect(screen.getByText(/Технічні фільтри/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Охолодження/i }));
    await waitFor(() => {
      expect(screen.getByText(/У категорії «Охолодження» ще немає компонентів/i)).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /Імпорт каталогу JSON/i })).toBeTruthy();
  });

  it('provides clear Ukrainian reasons and next actions for all FR14 no-upgrade states', () => {
    const empty = describeNoUpgradeState({ isEmptyBuild: true });
    expect(empty.titleUk).toMatch(/Немає компонентів/i);
    expect(empty.nextActionUk).toMatch(/Робочій області|Гідом/i);

    const conflict = describeNoUpgradeState({ hasConflict: true });
    expect(conflict.titleUk).toMatch(/конфлікти/i);
    expect(conflict.nextActionUk).toMatch(/Діагностика/i);

    const unpricedNoLimit = describeNoUpgradeState({ unpricedSkipped: 4 });
    expect(unpricedNoLimit.detailUk).toContain('4');
    expect(unpricedNoLimit.nextActionUk).toMatch(/CSV/i);
    expect(unpricedNoLimit.nextActionUk).not.toMatch(/ліміт бюджету/i);

    const unpricedWithLimit = describeNoUpgradeState({ unpricedSkipped: 2, extraBudgetUah: 5000 });
    expect(unpricedWithLimit.nextActionUk).toMatch(/ліміт бюджету/i);

    const overBudget = describeNoUpgradeState({ extraBudgetUah: 1500, overBudgetCount: 2 });
    expect(overBudget.titleUk).toMatch(/ліміт/i);
    expect(overBudget.nextActionUk).toMatch(/Збільште ліміт/i);

    const optimal = describeNoUpgradeState({});
    expect(optimal.titleUk).toMatch(/не знайдено/i);
    expect(optimal.nextActionUk).toMatch(/каталогу/i);
  });

  it('displays logPath on API error screen and times out cleanly instead of hanging (#124)', async () => {
    window.forgeBridge = {
      platform: 'linux',
      openExternalUrl: async () => ({ ok: true }),
      apiRequest: async () => ({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'java-unavailable',
          detail: 'Failed to launch bundled JRE',
          logPath: '/tmp/forge-test/logs/desktop-api.log',
        }),
      }),
    };

    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('forge-api-unavailable')).toBeTruthy();
    });
    expect(screen.getByText(/Локальний сервіс FORGE недоступний/i)).toBeTruthy();
    expect(screen.getByText(/Чому немає каталогу/i)).toBeTruthy();
    expect(screen.getByText('/tmp/forge-test/logs/desktop-api.log')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Спробувати ще раз/i })).toBeTruthy();

    // Verify "Копіювати шлях" button copies logPath to clipboard (#126 P2-4)
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    fireEvent.click(screen.getByRole('button', { name: /Копіювати шлях/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('/tmp/forge-test/logs/desktop-api.log');
      expect(screen.getByText(/Скопійовано/i)).toBeTruthy();
    });

    // Verify renderer boot timeout >= START_TIMEOUT_MS (30 s) and respects explicit timeoutMs (#126 P2-1)
    const { JAVA_BOOT_TIMEOUT_MS, probeLocalJavaCoreDetailed } = await import('../data/apiClient');
    const { START_TIMEOUT_MS } = await import('../../electron/javaApi');
    expect(JAVA_BOOT_TIMEOUT_MS).toBeGreaterThanOrEqual(START_TIMEOUT_MS);

    window.forgeBridge = {
      platform: 'linux',
      openExternalUrl: async () => ({ ok: true }),
      apiRequest: () => new Promise(() => {}),
    };
    const timedOut = await probeLocalJavaCoreDetailed(undefined, 40);
    expect(timedOut.ok).toBe(false);
    expect(timedOut.timedOut).toBe(true);
    expect(timedOut.detailUk).toMatch(/не відповів протягом/i);
  });
});
