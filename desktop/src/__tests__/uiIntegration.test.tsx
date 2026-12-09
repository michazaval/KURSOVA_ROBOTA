import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { LOCAL_PRICE_HEADER } from '../data/localPrices';
import { resetJavaSyncCacheForTests } from '../data/apiClient';
import { createMockJavaBridge } from './testFixtures';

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

describe('FORGE Desktop UI Integration (PRD v1.2 Offline Release)', () => {
  it('moves keyboard focus into the beginner guide and returns it on Escape', async () => {
    window.forgeBridge = createMockJavaBridge({ available: true }).bridge;
    render(<App />);
    await screen.findByTestId('mock-viewport-3d');
    const trigger = screen.getByRole('button', { name: /Відкрити офлайн-гід та глосарій/i });
    trigger.focus();
    fireEvent.click(trigger);
    const close = screen.getByRole('button', { name: 'Закрити гід' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Закрити гід' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('shows honest Java Core unavailable error state (ZERO fake components or prices) and recovers on retry', async () => {
    const mock = createMockJavaBridge({ available: false });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/Локальний сервіс Java Core недоступний/i)).toBeTruthy();
    });

    expect(screen.queryByText(/RTX 4070/i)).toBeNull();
    expect(screen.queryByText(/DEMO_FIXTURE/i)).toBeNull();

    mock.setAvailable(true);
    fireEvent.click(screen.getByRole('button', { name: /Повторити підключення/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
      expect(screen.getAllByText(/AMD Ryzen 7 7800X3D/i).length).toBeGreaterThan(0);
    });
  });

  it('enforces locked 01 Obsidian PRD v1.2 UI (no 02/03, no ULTRA 3D badge, no Copilot, no ONLINE/OFFLINE, no airflow)', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });

    expect(screen.queryByLabelText(/Вибір візуальної концепції/i)).toBeNull();
    expect(screen.queryByText(/02 Titanium/i)).toBeNull();
    expect(screen.queryByText(/03 Kinetic/i)).toBeNull();
    expect(screen.queryByText(/ULTRA 3D/i)).toBeNull();
    expect(screen.queryByText(/4× MSAA/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Copilot/i })).toBeNull();
    expect(screen.queryByText(/^ONLINE$/i)).toBeNull();
    expect(screen.queryByText(/^OFFLINE$/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /потоки повітря/i })).toBeNull();

    expect(screen.getByText(/3D-геометрія орієнтовна/i)).toBeTruthy();
  });

  it('hides the previous component’s sellers while the next selection loads', async () => {
    const mock = createMockJavaBridge({ available: true });
    const cpuId = 'cpu-ryzen-7-7800x3d';
    const gpuId = 'gpu-rtx-4070-super';
    const offers = (componentId: string, seller: string) => ({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ componentId, rows: [
        { componentId, seller, priceUah: 10000, observedAt: '2026-12-02', url: null },
      ] }),
    });
    let finishCpu!: (result: ReturnType<typeof offers>) => void;
    const pendingCpu = new Promise<ReturnType<typeof offers>>((resolve) => { finishCpu = resolve; });
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        if (req.path === `/api/v1/prices/${gpuId}`) return offers(gpuId, 'GPU Store');
        if (req.path === `/api/v1/prices/${cpuId}`) return pendingCpu;
        return mock.bridge.apiRequest(req);
      },
    };
    const { result } = renderHook(useForge, { wrapper: ForgeProvider });
    await waitFor(() => expect(result.current.selectedComponentPrices[0]?.seller).toBe('GPU Store'));

    act(() => result.current.setSelectedSlot('CPU'));
    expect(result.current.selectedComponentPrices).toEqual([]);

    await act(async () => { finishCpu(offers(cpuId, 'CPU Store')); });
    await waitFor(() => expect(result.current.selectedComponentPrices[0]?.seller).toBe('CPU Store'));
  });

  it('wires FR09 Java POST /api/v1/recommendations inside BeginnerGuide and applies recommended build', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Відкрити офлайн-гід та глосарій/i }));

    await waitFor(() => {
      expect(screen.getByText(/Робоча станція \/ 3D та Монтаж/i)).toBeTruthy();
    });

    const pickButtons = screen.getAllByRole('button', { name: /Підібрати в 3D/i });
    fireEvent.click(pickButtons[1]); // WORKSTATION

    await waitFor(() => {
      expect(screen.getByText(/Підібрано · Робоча станція/i)).toBeTruthy();
      expect(screen.getByText(/^бюджет не перевірено — немає цін$/i)).toBeTruthy();
      expect(screen.getAllByText(/AMD Ryzen 9 7950X/i).length).toBeGreaterThan(0);
    });
  });

  it('recovers cleanly in UI when Java Core crashes post-ready (503 -> error screen -> Retry)', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });

    // Simulate post-ready Java crash -> user mutates build -> 503 transitions to JavaCoreUnavailableView
    mock.setAvailable(false);
    fireEvent.click(screen.getByRole('button', { name: /ASUS ROG Strix GeForce RTX 4090/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/Локальний сервіс Java Core недоступний/i)).toBeTruthy();
    });

    // Bring Java back and click Retry
    mock.setAvailable(true);
    fireEvent.click(screen.getByRole('button', { name: /Повторити підключення/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });
  });

  it('supports FR10 CSV price import, 30-day age warning, atomic bad CSV rejection, FR09 manual override, and non-PASS compatibleWith badge', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });

    fireEvent.keyDown(window, { key: '2', altKey: true });

    await waitFor(() => {
      expect(screen.getByText(/бюджет не перевірено — немає цін/i)).toBeTruthy();
      // compatibleWith badge is labeled "Сумісно" (distinct non-PASS sky-blue What-If badge)
      expect(screen.getAllByText(/^Сумісно$/i).length).toBeGreaterThan(0);
    });

    const validCsv = [
      LOCAL_PRICE_HEADER,
      'gpu-rtx-4070-super;28000;Telemart;https://telemart.ua/gpu;2026-11-30',
      'gpu-rtx-4070-super;29500;Rozetka;https://rozetka.com.ua/gpu;2026-12-01',
      'cpu-ryzen-7-7800x3d;18000;Rozetka;https://rozetka.com.ua/cpu;2026-10-01',
    ].join('\n');

    const csvInput = screen.getByLabelText('Вибір CSV-файлу цін') as HTMLInputElement;
    const validFile = new File([validCsv], 'prices.csv', { type: 'text/csv' });
    Object.defineProperty(validFile, 'text', { value: async () => validCsv });
    fireEvent.change(csvInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(screen.getAllByText(/ціна станом на 30\.11\.2026/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/може бути неактуальною/i).length).toBeGreaterThan(0);
    });

    expect(screen.queryByText(/В наявності/i)).toBeNull();

    // Atomic bad CSV rejection preserves prior prices AND shows persistent per-line error banner with dismiss (#26)
    const badCsv = `${LOCAL_PRICE_HEADER}\nunknown-part;9999;BadShop;;2026-12-01`;
    const badFile = new File([badCsv], 'bad.csv', { type: 'text/csv' });
    Object.defineProperty(badFile, 'text', { value: async () => badCsv });
    fireEvent.change(csvInput, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getAllByText(/невідомий componentId/i).length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/ціна станом на 30\.11\.2026/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Закрити помилку імпорту CSV/i }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });

    fireEvent.change(screen.getByLabelText(/Бюджет/i), { target: { value: '40000' } });
    fireEvent.change(screen.getByLabelText(/Ручна ціна для Відеокарта/i), {
      target: { value: '30000.50' },
    });

    await waitFor(() => {
      expect(screen.getByText(/OVER/i)).toBeTruthy();
      expect(document.querySelector('[data-budget-authority="JAVA_API"]')).toBeTruthy();
    });

    // Switch to StudioView: verify authoritative OVER verdict, inline manual price editor, and multi-seller /prices/{componentId} breakdown (#26)
    fireEvent.keyDown(window, { key: '1', altKey: true });
    await waitFor(() => {
      expect(screen.getByText(/OVER/i)).toBeTruthy();
      expect(screen.getByText(/Продавці \(локальний файл\)/i)).toBeTruthy();
      expect(screen.getByText(/^Telemart$/)).toBeTruthy();
      expect(screen.getByText(/^Rozetka$/)).toBeTruthy();
    });

    // Clear manual price via inline Studio button and confirm manual draft clears cleanly
    fireEvent.click(screen.getByRole('button', { name: /Скинути ручну ціну/i }));
    await waitFor(() => {
      const studioManualInput = screen.getByLabelText(
        /Ручна ціна для NVIDIA GeForce RTX 4070 SUPER FE/i,
      ) as HTMLInputElement;
      expect(studioManualInput.value).toBe('');
    });
  });

  it('provides >=2 STORAGE filters (capacity + storageInterface), AM4 filter, and clears dangling slot ID cleanly', async () => {
    window.localStorage.setItem(
      'forge.build.v1',
      JSON.stringify({
        schemaVersion: 1,
        id: 'build-dangling-test',
        name: 'Dangling Slot Test',
        revision: 1,
        entries: [{ componentId: 'gpu-removed-from-catalog', category: 'GPU', quantity: 1 }],
      }),
    );

    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Незнайдений у каталозі компонент/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Очистити слот Відеокарта/i }));

    await waitFor(() => {
      expect(screen.getByText(/Слот «Відеокарта» порожній/i)).toBeTruthy();
    });

    fireEvent.keyDown(window, { key: '2', altKey: true });

    // STORAGE has 2 working filters against real Java schema (capacity + storageInterface)
    fireEvent.click(screen.getByRole('button', { name: /Накопичувач/i }));
    fireEvent.click(screen.getByRole('button', { name: /^SATA 3\.5"$/ }));
    await waitFor(() => {
      expect(screen.getByText(/WD Blue 4TB/i)).toBeTruthy();
      expect(screen.queryByText(/Samsung 990 PRO/i)).toBeNull();
    });

    // CPU AM4 filter
    fireEvent.click(screen.getByRole('button', { name: /Процесор/i }));
    fireEvent.click(screen.getByRole('button', { name: /^AM4$/ }));
    await waitFor(() => {
      expect(screen.getByText(/AMD Ryzen 5 5600/i)).toBeTruthy();
      expect(screen.queryByText(/Intel Core i7-14700K/i)).toBeNull();
    });
  });
});
