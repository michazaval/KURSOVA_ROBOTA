import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LOCAL_PRICE_HEADER } from '../data/localPrices';
import { resetJavaSyncCacheForTests } from '../data/apiClient';
import { createMockJavaBridge } from './testFixtures';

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

describe('FORGE Desktop UI Integration (PRD v1.2 Offline Release)', () => {
  it('shows honest Java Core unavailable error state (ZERO fake components or prices) and recovers on retry', async () => {
    const mock = createMockJavaBridge({ available: false });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.getByText(/Локальний сервіс Java Core недоступний/i)).toBeTruthy();
    });

    // Must never display demo components or fake prices
    expect(screen.queryByText(/RTX 4070/i)).toBeNull();
    expect(screen.queryByText(/DEMO_FIXTURE/i)).toBeNull();

    // Bring Java Core online and click Retry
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

    // Removed elements per Owner Directives & PRD v1.2 / Issue #2
    expect(screen.queryByLabelText(/Вибір візуальної концепції/i)).toBeNull();
    expect(screen.queryByText(/02 Titanium/i)).toBeNull();
    expect(screen.queryByText(/03 Kinetic/i)).toBeNull();
    expect(screen.queryByText(/ULTRA 3D/i)).toBeNull();
    expect(screen.queryByText(/4× MSAA/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Copilot/i })).toBeNull();
    expect(screen.queryByText(/^ONLINE$/i)).toBeNull();
    expect(screen.queryByText(/^OFFLINE$/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /потоки повітря/i })).toBeNull();

    // Quiet FR07 approximate-geometry note inside inspector footer
    expect(screen.getByText(/3D-геометрія орієнтовна/i)).toBeTruthy();
  });

  it('supports FR10 CSV price import, 30-day age warning, atomic bad CSV rejection, and FR09 manual override across Studio & Workspace', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });

    // Switch to Workspace via Alt+2
    fireEvent.keyDown(window, { key: '2', altKey: true });

    await waitFor(() => {
      // Zero price records -> FR10/FR09 explicit zero-price state
      expect(screen.getByText(/бюджет не перевірено — немає цін/i)).toBeTruthy();
    });

    // Import valid CSV with one fresh LOCAL price and one >30d LOCAL price
    const validCsv = [
      LOCAL_PRICE_HEADER,
      'gpu-rtx-4070-super;28000;Telemart;https://telemart.ua/gpu;2026-11-30',
      'cpu-ryzen-7-7800x3d;18000;Rozetka;https://rozetka.com.ua/cpu;2026-10-01',
    ].join('\n');

    const csvInput = screen.getByLabelText('Вибір CSV-файлу цін') as HTMLInputElement;
    const validFile = new File([validCsv], 'prices.csv', { type: 'text/csv' });
    Object.defineProperty(validFile, 'text', { value: async () => validCsv });
    fireEvent.change(csvInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(screen.getAllByText(/ціна станом на 30\.11\.2026/i).length).toBeGreaterThan(0);
      // Aged CPU price triggers >30d warning
      expect(screen.getAllByText(/може бути неактуальною/i).length).toBeGreaterThan(0);
    });

    // FR10: LOCAL prices NEVER display availability labels
    expect(screen.queryByText(/В наявності/i)).toBeNull();

    // Case (g): Import malformed CSV -> rejected atomically, prior valid prices stay intact!
    const badCsv = `${LOCAL_PRICE_HEADER}\nunknown-part;9999;BadShop;;2026-12-01`;
    const badFile = new File([badCsv], 'bad.csv', { type: 'text/csv' });
    Object.defineProperty(badFile, 'text', { value: async () => badCsv });
    fireEvent.change(csvInput, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getByText(/невідомий componentId/i)).toBeTruthy();
    });
    // Prior price still intact
    expect(screen.getAllByText(/ціна станом на 30\.11\.2026/i).length).toBeGreaterThan(0);

    // Enter budget & manual price override for GPU, then verify shared state in Studio (Alt+1)
    fireEvent.change(screen.getByLabelText(/Бюджет/i), { target: { value: '40000' } });
    fireEvent.change(screen.getByLabelText(/Ручна ціна для Відеокарта/i), {
      target: { value: '30000' },
    });

    await waitFor(() => {
      // 30000 manual GPU + 18000 local CPU = 48000 > 40000 -> OVER!
      expect(screen.getByText(/OVER/i)).toBeTruthy();
    });

    fireEvent.keyDown(window, { key: '1', altKey: true });
    await waitFor(() => {
      expect(screen.getByText(/OVER/i)).toBeTruthy();
    });
  });

  it('filters AM4 CPUs in Workspace and allows clearing a dangling unknown slot ID', async () => {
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

    // Clear dangling GPU slot cleanly
    fireEvent.click(screen.getByRole('button', { name: /Очистити слот Відеокарта/i }));

    await waitFor(() => {
      expect(screen.getByText(/Слот «Відеокарта» порожній/i)).toBeTruthy();
    });

    // Switch to Workspace -> CPU -> AM4 filter
    fireEvent.keyDown(window, { key: '2', altKey: true });
    fireEvent.click(screen.getByRole('button', { name: /Процесор/i }));
    fireEvent.click(screen.getByRole('button', { name: /^AM4$/ }));

    await waitFor(() => {
      expect(screen.getByText(/AMD Ryzen 5 5600/i)).toBeTruthy();
      expect(screen.queryByText(/Intel Core i7-14700K/i)).toBeNull();
    });
  });
});
