import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { resetJavaSyncCacheForTests } from '../data/apiClient';
import { createMockJavaBridge } from './testFixtures';

vi.mock('../scene/ForgeViewport3D', () => ({
  default: () => <div data-testid="mock-viewport-3d">3D Viewport</div>,
}));

import { App } from '../App';
import { BeginnerGuide } from '../components/BeginnerGuide';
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

describe('FR08 / FR09 Guided Beginner Flow, Guides API & Searchable Glossary (#27)', () => {
  it('completes a guided beginner build end-to-end: purpose + budget -> /recommendations -> step-by-step /guides + /progress -> glossary jump -> JSON save', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const createObjUrl = vi.fn().mockReturnValue('blob:mock-build');
    const revokeObjUrl = vi.fn();
    URL.createObjectURL = createObjUrl;
    URL.revokeObjectURL = revokeObjUrl;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      render(<App />);

      await waitFor(() => {
        expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
      });

      // Expert mode is default and BeginnerGuide is closed by default
      expect(screen.queryByLabelText(/Офлайн-гід для новачків та глосарій/i)).toBeNull();

      // Switch to Beginner mode via TopBar -> opens BeginnerGuide automatically
      fireEvent.click(screen.getByRole('button', { name: /Перемкнути режим Новачок \/ Експерт/i }));

      await waitFor(() => {
        expect(screen.getByLabelText(/Офлайн-гід для новачків та глосарій/i)).toBeTruthy();
        expect(screen.getByLabelText(/Цільовий бюджет для підбору/i)).toBeTruthy();
      });

      // Enter optional budget and request GAMING recommendation
      const guide = screen.getByLabelText(/Офлайн-гід для новачків та глосарій/i);
      fireEvent.change(within(guide).getByLabelText(/Цільовий бюджет для підбору/i), {
        target: { value: '75000' },
      });
      const pickButtons = within(guide).getAllByRole('button', { name: /Підібрати в 3D/i });
      fireEvent.click(pickButtons[2]); // GAMING

      await waitFor(() => {
        expect(within(guide).getByText(/Звіт Java Recommendation \(GAMING\)/i)).toBeTruthy();
        expect(within(guide).getByText(/^бюджет не перевірено — немає цін$/i)).toBeTruthy();
      });

      // Proceed to step-by-step guide fetched from /api/v1/guides
      fireEvent.click(within(guide).getByRole('button', { name: /Пройти кроки з поясненнями/i }));

      await waitFor(() => {
        expect(within(guide).getAllByText(/Перша збірка ПК: крок за кроком/i).length).toBeGreaterThan(0);
        expect(within(guide).getByText(/8 \/ 8 категорій/i)).toBeTruthy();
      });

      // Advance to CPU step -> verify why, whatToCheck, live rule status, and candidate swapping
      fireEvent.click(within(guide).getByRole('button', { name: /^Далі$/i }));
      await waitFor(() => {
        expect(within(guide).getByText(/Процесор визначає платформу/i)).toBeTruthy();
        expect(within(guide).getByText(/Запамʼятайте сокет процесора/i)).toBeTruthy();
        expect(within(guide).getByText(/Сокети CPU/i)).toBeTruthy();
      });

      // Select a different ranked CPU candidate inside the step
      fireEvent.click(within(guide).getByRole('button', { name: /AMD Ryzen 7 7800X3D/i }));
      await waitFor(() => {
        expect(within(guide).getByRole('button', { name: /AMD Ryzen 7 7800X3D/i }).textContent).toContain('Обрано');
      });

      // Click linked glossary term chip ("Сокет") -> jumps to Glossary tab with term highlighted
      fireEvent.click(within(guide).getByRole('button', { name: /^Сокет$/i }));
      await waitFor(() => {
        expect(within(guide).getByLabelText(/Пошук у глосарії термінів/i)).toBeTruthy();
        expect(
          within(guide).getAllByText(/Розʼєм на материнській платі, у який встановлюється процесор/i).length,
        ).toBeGreaterThan(0);
      });

      // Search glossary via GET /api/v1/glossary?q=UEFI (matches alias)
      fireEvent.change(within(guide).getByLabelText(/Пошук у глосарії термінів/i), {
        target: { value: 'UEFI' },
      });
      await waitFor(() => {
        expect(within(guide).getByText('BIOS / UEFI')).toBeTruthy();
        expect(within(guide).queryByText('NVMe M.2')).toBeNull();
      });

      // Return to Steps tab -> jump to final Review step -> save complete build JSON
      fireEvent.click(within(guide).getByRole('tab', { name: /Крок за кроком/i }));
      const reviewTab = await within(guide).findByRole('tab', { name: /Перевірка/i });
      fireEvent.click(reviewTab);

      await waitFor(() => {
        expect(within(guide).getByText(/Готовність збірки/i)).toBeTruthy();
        expect(within(guide).getByText(/8\/8 слотів/i)).toBeTruthy();
      });

      fireEvent.click(within(guide).getByRole('button', { name: /Зберегти готову збірку \(JSON\)/i }));
      expect(createObjUrl).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(revokeObjUrl).toHaveBeenCalledWith('blob:mock-build'), { timeout: 2000 });
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('discards a recommendation that finishes after the guide was closed', async () => {
    const mock = createMockJavaBridge({ available: true });
    let finishRecommendation!: () => void;
    const pending = new Promise<void>((resolve) => { finishRecommendation = resolve; });
    const apiRequest = vi.fn(async (req: Parameters<typeof mock.bridge.apiRequest>[0]) => {
      if (req.path === '/api/v1/recommendations'
        && JSON.parse(req.body ?? '{}').purpose === 'GAMING') await pending;
      return mock.bridge.apiRequest(req);
    });
    window.forgeBridge = { ...mock.bridge, apiRequest };
    render(<App />);
    await screen.findByTestId('mock-viewport-3d');
    const open = () => fireEvent.click(screen.getByRole('button', { name: /Відкрити офлайн-гід та глосарій/i }));
    open();
    const guide = screen.getByLabelText(/Офлайн-гід для новачків та глосарій/i);
    fireEvent.click(within(guide).getAllByRole('button', { name: /Підібрати в 3D/i })[2]);
    await waitFor(() => expect(apiRequest.mock.calls.some(([req]) =>
      req.path === '/api/v1/recommendations' && JSON.parse(req.body ?? '{}').purpose === 'GAMING')).toBe(true));
    fireEvent.click(within(guide).getByRole('button', { name: /Закрити гід/i }));
    await act(async () => { finishRecommendation(); });
    open();
    expect(screen.queryByText(/Звіт Java Recommendation \(GAMING\)/i)).toBeNull();
  });

  it('does not keep previous completion when the next synced build progress request fails', async () => {
    const mock = createMockJavaBridge({ available: true });
    let failProgress = false;
    const requestedProgress = vi.fn();
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        if (req.path.includes('/progress?')) {
          requestedProgress(failProgress);
          if (failProgress) return { status: 503, body: '', contentType: null };
        }
        return mock.bridge.apiRequest(req);
      },
    };
    function Controls() {
      const { javaApiState, selectComponent, setGuideOpen } = useForge();
      return <>
        <button disabled={javaApiState !== 'ready'} onClick={() => setGuideOpen(true)}>Open test guide</button>
        <button onClick={() => selectComponent('CPU', null)}>Remove test CPU</button>
        <BeginnerGuide />
      </>;
    }
    render(<ForgeProvider><Controls /></ForgeProvider>);
    const open = screen.getByRole('button', { name: 'Open test guide' });
    await waitFor(() => expect(open).not.toHaveProperty('disabled', true));
    fireEvent.click(open);
    fireEvent.click(screen.getByRole('tab', { name: /Крок за кроком/i }));
    await screen.findByText(/8 \/ 8 категорій/i);
    await waitFor(() => expect(requestedProgress).toHaveBeenCalledWith(false));

    failProgress = true;
    fireEvent.click(screen.getByRole('button', { name: 'Remove test CPU' }));
    await waitFor(() => expect(requestedProgress).toHaveBeenCalledWith(true));
    expect(await screen.findByText(/7 \/ 8 категорій/i)).toBeTruthy();
    expect(await screen.findByText(/Java Core не оновила прогрес/i)).toBeTruthy();
  });

  it('offers a beginner only candidates Java reports as conflict-free with the current build', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;
    render(<App />);
    await screen.findByTestId('mock-viewport-3d');
    fireEvent.click(screen.getByRole('button', { name: /Відкрити офлайн-гід та глосарій/i }));
    const guide = screen.getByLabelText(/Офлайн-гід для новачків та глосарій/i);
    fireEvent.click(within(guide).getByRole('tab', { name: /Крок за кроком/i }));
    await within(guide).findByText(/8 \/ 8 категорій/i);
    fireEvent.click(within(guide).getByRole('tab', { name: /Плата/i }));
    // The starter build has an AM5 CPU: the LGA1700 board must not be offered as a candidate
    await waitFor(() => {
      expect(within(guide).queryByRole('button', { name: /Z790/i })).toBeNull();
      expect(within(guide).getByText(/Приховано з конфліктом: 1/i)).toBeTruthy();
    });
    expect(within(guide).getByRole('button', { name: /B650E-F/i })).toBeTruthy();
  });

  it('qualifies a FITS verdict with the Java price date and drops it once the budget changes', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        const res = await mock.bridge.apiRequest(req);
        if (req.path !== '/api/v1/recommendations') return res;
        const body = JSON.parse(res.body);
        body.recommendation.budgetVerified = true;
        body.recommendation.budget = {
          budgetUah: 190000, status: 'FITS', knownTotalUah: 150000, unpricedLineCount: 0, pricesAvailable: true,
          provenance: { includesLocal: true, oldestLocalObservedAt: '2026-10-01', anyPossiblyOutdated: true },
          lines: [],
        };
        return { ...res, body: JSON.stringify(body) };
      },
    };
    render(<App />);
    await screen.findByTestId('mock-viewport-3d');
    fireEvent.click(screen.getByRole('button', { name: /Відкрити офлайн-гід та глосарій/i }));
    const guide = screen.getByLabelText(/Офлайн-гід для новачків та глосарій/i);
    const budget = within(guide).getByLabelText(/Цільовий бюджет для підбору/i);
    fireEvent.change(budget, { target: { value: '190000' } });
    fireEvent.click(within(guide).getAllByRole('button', { name: /Підібрати в 3D/i })[1]);
    expect(await within(guide).findByText(/^бюджет перевірено$/i)).toBeTruthy();
    expect(within(guide).getByText(/FITS \(ціни станом на .*2026.*може бути неактуальною/i)).toBeTruthy();

    fireEvent.click(within(guide).getByRole('button', { name: 'Закрити гід' }));
    const csv = 'componentId;priceUah;seller;url;observedAt\ncpu-ryzen-9-7950x;200000;Test Shop;;2026-12-04';
    const file = new File([csv], 'updated-prices.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', { value: async () => csv });
    fireEvent.change(screen.getByLabelText('Вибір CSV-файлу цін'), { target: { files: [file] } });
    await screen.findByText(/Імпортовано цін/i);
    fireEvent.click(screen.getByRole('button', { name: /Відкрити офлайн-гід та глосарій/i }));
    const reopened = screen.getByLabelText(/Офлайн-гід для новачків та глосарій/i);
    expect(within(reopened).getByText(/звіт застарів/i)).toBeTruthy();
    expect(within(reopened).queryByText(/^бюджет перевірено$/i)).toBeNull();

    fireEvent.click(within(reopened).getAllByRole('button', { name: /Підібрати в 3D/i })[1]);
    expect(await within(reopened).findByText(/^бюджет перевірено$/i)).toBeTruthy();
    const reopenedBudget = within(reopened).getByLabelText(/Цільовий бюджет для підбору/i);
    fireEvent.change(reopenedBudget, { target: { value: '1000' } });
    await waitFor(() => expect(within(reopened).queryByText(/^бюджет перевірено$/i)).toBeNull());
    expect(within(reopened).queryByText(/FITS/)).toBeNull();
    expect(within(reopened).getByText(/запустіть підбір ще раз/i)).toBeTruthy();
  });

  it('keeps Expert mode unchanged and surfaces honest error + retry when /guides or /glossary fails', async () => {
    const mock = createMockJavaBridge({ available: true, guidesAvailable: false });
    window.forgeBridge = mock.bridge;

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });

    // Expert mode works normally without opening BeginnerGuide
    expect(screen.getByRole('button', { name: /Перемкнути режим Новачок \/ Експерт/i }).textContent).toContain(
      'Експерт',
    );
    expect(screen.queryByLabelText(/Офлайн-гід для новачків та глосарій/i)).toBeNull();

    // Open guide explicitly -> Steps tab shows honest error instead of fake fallback
    fireEvent.click(screen.getByRole('button', { name: /Відкрити офлайн-гід та глосарій/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Крок за кроком/i }));

    await waitFor(() => {
      expect(screen.getByText(/Покроковий гід недоступний/i)).toBeTruthy();
    });

    // Restore guides API and click Retry
    mock.setGuidesAvailable(true);
    fireEvent.click(screen.getByRole('button', { name: /Повторити завантаження/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Перша збірка ПК: крок за кроком/i).length).toBeGreaterThan(0);
    });
  });
});
