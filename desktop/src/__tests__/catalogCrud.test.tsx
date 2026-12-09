import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { resetJavaSyncCacheForTests } from '../data/apiClient';
import {
  buildJavaComponentPayload,
  createEmptyComponentForm,
  exportJavaCatalogJson,
  rawJavaComponentToForm,
} from '../data/catalogCrudApi';
import { createMockJavaBridge } from './testFixtures';

vi.mock('../scene/ForgeViewport3D', () => ({
  default: () => <div data-testid="mock-viewport-3d">3D Viewport</div>,
}));

import { App } from '../App';
import { CatalogCrudModal } from '../components/CatalogCrudModal';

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

describe('FR02 Catalog CRUD Payload Builder', () => {
  it('omits blank optional fields (= unknown) and serializes strict integers/numbers/enums', () => {
    const form = createEmptyComponentForm('CPU');
    form.id = 'cpu-ryzen-7-9700x';
    form.name = 'AMD Ryzen 7 9700X';
    form.manufacturer = 'AMD';
    form.verification = 'VERIFIED';
    form.sourceUrl = 'https://www.amd.com/ryzen-7-9700x';
    form.cpuSocket = 'AM5';
    form.cpuCores = '8';
    form.cpuThreads = '16';
    form.cpuBoostClockGhz = '5,5';
    form.cpuTdpW = '65';
    form.cpuMemoryTypes = ['DDR5'];
    form.cpuIntegratedGraphics = 'true';

    const built = buildJavaComponentPayload(form);
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.payload).toEqual({
        category: 'CPU',
        id: 'cpu-ryzen-7-9700x',
        name: 'AMD Ryzen 7 9700X',
        manufacturer: 'AMD',
        verification: 'VERIFIED',
        sourceUrl: 'https://www.amd.com/ryzen-7-9700x',
        socket: 'AM5',
        cores: 8,
        threads: 16,
        boostClockGhz: 5.5,
        tdpW: 65,
        memoryTypes: ['DDR5'],
        integratedGraphics: true,
      });
      expect('maxPowerW' in built.payload).toBe(false);
      expect('boxCoolerIncluded' in built.payload).toBe(false);
      expect('mpn' in built.payload).toBe(false);
    }

    // Rejects non-integer input for integer fields
    form.cpuTdpW = '65.5';
    const badInt = buildJavaComponentPayload(form);
    expect(badInt.ok).toBe(false);

    // Roundtrip hydration preserves GPU powerConnectors
    const gpuForm = rawJavaComponentToForm({
      id: 'gpu-test-1',
      category: 'GPU',
      name: 'Test GPU',
      manufacturer: 'NVIDIA',
      verification: 'UNVERIFIED',
      vramGb: 16,
      lengthMm: 300,
      boardPowerW: 285,
      powerConnectors: { PCIE_12V_2X6: 1 },
    });
    const gpuBuilt = buildJavaComponentPayload(gpuForm);
    expect(gpuBuilt.ok).toBe(true);
    if (gpuBuilt.ok) {
      expect(gpuBuilt.payload.powerConnectors).toEqual({ PCIE_12V_2X6: 1 });
    }

    // Preserves known-empty ({} / []) distinctly from unknown (omitted)
    const busPoweredGpu = buildJavaComponentPayload(
      rawJavaComponentToForm({
        id: 'gpu-bus-powered',
        category: 'GPU',
        name: 'Bus GPU',
        manufacturer: 'NVIDIA',
        verification: 'UNVERIFIED',
        powerConnectors: {},
      }),
    );
    expect(busPoweredGpu.ok && busPoweredGpu.payload.powerConnectors).toEqual({});

    const noRadCase = buildJavaComponentPayload(
      rawJavaComponentToForm({
        id: 'case-no-rad',
        category: 'CASE',
        name: 'No Rad Case',
        manufacturer: 'Mini',
        verification: 'UNVERIFIED',
        radiatorSizesMm: [],
      }),
    );
    expect(noRadCase.ok && noRadCase.payload.radiatorSizesMm).toEqual([]);

    const emptyBiosMb = buildJavaComponentPayload(
      rawJavaComponentToForm({
        id: 'mb-empty-bios',
        category: 'MOTHERBOARD',
        name: 'Empty BIOS Board',
        manufacturer: 'ASUS',
        verification: 'UNVERIFIED',
        supportedCpuIds: [],
      }),
    );
    expect(emptyBiosMb.ok && emptyBiosMb.payload.supportedCpuIds).toEqual([]);

    const zeroPciePsu = buildJavaComponentPayload(
      rawJavaComponentToForm({
        id: 'psu-zero-pcie',
        category: 'PSU',
        name: 'Office PSU',
        manufacturer: 'FSP',
        verification: 'UNVERIFIED',
        connectors: {},
      }),
    );
    expect(zeroPciePsu.ok && zeroPciePsu.payload.connectors).toEqual({});
  });
});

describe('FR02 Workspace Catalog CRUD & Atomic Import/Export UI (#36)', () => {
  async function openWorkspace() {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });
    fireEvent.keyDown(window, { key: '2', altKey: true });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Додати компонент/i })).toBeTruthy();
    });
  }

  it('retries only the refresh after Java has already accepted a catalog mutation', async () => {
    const mock = createMockJavaBridge({ available: true });
    const apiRequest = vi.fn(mock.bridge.apiRequest);
    window.forgeBridge = { ...mock.bridge, apiRequest };
    const close = vi.fn();
    const refresh = vi.fn()
      .mockResolvedValueOnce({ ok: false, errorUk: 'temporary failure' })
      .mockResolvedValueOnce({ ok: true });
    render(<CatalogCrudModal modal={{ type: 'create', initialCategory: 'CPU' }}
      onClose={close} onCatalogChanged={refresh} />);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/ID компонента/i), { target: { value: 'cpu-retry' } });
    fireEvent.change(within(dialog).getByLabelText(/Назва моделі/i), { target: { value: 'Retry CPU' } });
    fireEvent.change(within(dialog).getByLabelText(/^Виробник/i), { target: { value: 'AMD' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Зберегти$/i }));
    const retry = await within(dialog).findByRole('button', { name: /Повторити оновлення каталогу/i });
    expect(within(dialog).queryByRole('button', { name: /^Зберегти$/i })).toBeNull();
    fireEvent.click(retry);
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(apiRequest.mock.calls.filter(([req]) => req.method === 'POST'
      && req.path === '/api/v1/catalog/components')).toHaveLength(1);
  });

  it('adds a new typed component, edits it with full hydration, and deletes it via Java API', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    await openWorkspace();

    // Switch to CPU category and click "Додати компонент"
    fireEvent.click(screen.getByRole('button', { name: /^Процесор/i }));
    fireEvent.click(screen.getByRole('button', { name: /Додати компонент/i }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/ID компонента/i), {
      target: { value: 'cpu-ryzen-7-9700x' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Назва моделі/i), {
      target: { value: 'AMD Ryzen 7 9700X' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Виробник/i), {
      target: { value: 'AMD' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Сокет$/i), {
      target: { value: 'AM5' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Ядра \(шт\)/i), {
      target: { value: '8' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Потоки \(шт\)/i), {
      target: { value: '16' },
    });
    fireEvent.change(within(dialog).getByLabelText(/TDP \(Вт\)/i), {
      target: { value: '65' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: /^Зберегти$/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('AMD Ryzen 7 9700X')).toBeTruthy();
    });

    // Edit the newly created component
    fireEvent.click(screen.getByRole('button', { name: /Редагувати AMD Ryzen 7 9700X/i }));
    const editDialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect((within(editDialog).getByLabelText(/Назва моделі/i) as HTMLInputElement).value).toBe(
        'AMD Ryzen 7 9700X',
      );
    });
    expect((within(editDialog).getByLabelText(/Категорія/i) as HTMLSelectElement).disabled).toBe(true);
    expect((within(editDialog).getByLabelText(/ID компонента/i) as HTMLInputElement).disabled).toBe(true);

    fireEvent.change(within(editDialog).getByLabelText(/Назва моделі/i), {
      target: { value: 'AMD Ryzen 7 9700X Tray' },
    });
    fireEvent.click(within(editDialog).getByRole('button', { name: /^Зберегти$/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('AMD Ryzen 7 9700X Tray')).toBeTruthy();
    });

    // Delete the component
    fireEvent.click(
      screen.getByRole('button', { name: /Видалити AMD Ryzen 7 9700X Tray з каталогу/i }),
    );
    const deleteDialog = await screen.findByRole('dialog');
    fireEvent.click(within(deleteDialog).getByRole('button', { name: /Підтвердити видалення/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByText('AMD Ryzen 7 9700X Tray')).toBeNull();
    });
  });

  it('displays Java RFC 9457 validation and duplicate-id errors inline without closing the form', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    await openWorkspace();

    fireEvent.click(screen.getByRole('button', { name: /^Процесор/i }));
    fireEvent.click(screen.getByRole('button', { name: /Додати компонент/i }));

    const dialog = await screen.findByRole('dialog');

    // 1. VERIFIED without sourceUrl -> Java 400 with RFC 9457 code "validation"
    fireEvent.change(within(dialog).getByLabelText(/ID компонента/i), {
      target: { value: 'cpu-invalid-verified' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Назва моделі/i), {
      target: { value: 'Invalid Verified CPU' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Виробник/i), {
      target: { value: 'AMD' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Статус верифікації/i), {
      target: { value: 'VERIFIED' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Зберегти$/i }));

    await waitFor(() => {
      expect(within(dialog).getByTestId('rfc9457-error-code').textContent).toBe('validation');
      expect(
        within(dialog)
          .getAllByRole('alert')
          .some((el) => el.textContent?.includes('requires sourceUrl')),
      ).toBe(true);
    });

    // 2. Duplicate ID -> Java 409 with RFC 9457 code "duplicate-id" + inline field error on ID
    fireEvent.change(within(dialog).getByLabelText(/Статус верифікації/i), {
      target: { value: 'UNVERIFIED' },
    });
    fireEvent.change(within(dialog).getByLabelText(/ID компонента/i), {
      target: { value: 'cpu-ryzen-7-7800x3d' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Зберегти$/i }));

    await waitFor(() => {
      expect(within(dialog).getByTestId('rfc9457-error-code').textContent).toBe('duplicate-id');
      expect(within(dialog).getByLabelText(/ID компонента/i).getAttribute('aria-invalid')).toBe(
        'true',
      );
    });
  });

  it('shows inline field validation errors on blur and submit before calling Java API', () => {
    const close = vi.fn();
    const refresh = vi.fn().mockResolvedValue({ ok: true });
    render(
      <CatalogCrudModal
        modal={{ type: 'create', initialCategory: 'GPU' }}
        onClose={close}
        onCatalogChanged={refresh}
      />,
    );
    const dialog = screen.getByRole('dialog');
    const idInput = within(dialog).getByLabelText(/ID компонента/i);
    fireEvent.change(idInput, { target: { value: 'BAD ID!' } });
    fireEvent.blur(idInput);
    expect(idInput.getAttribute('aria-invalid')).toBe('true');
    expect(within(dialog).getByText(/лише малі латинські літери/i)).toBeTruthy();

    // 1-char ID is rejected just like Java Checks.ID_PATTERN (2..64 chars)
    fireEvent.change(idInput, { target: { value: 'a' } });
    fireEvent.blur(idInput);
    expect(idInput.getAttribute('aria-invalid')).toBe('true');

    // Plain http:// URL is rejected just like Java Checks.httpsUrl
    const urlInput = within(dialog).getByLabelText(/Джерело специфікацій/i);
    fireEvent.change(urlInput, { target: { value: 'http://example.com/spec' } });
    fireEvent.blur(urlInput);
    expect(urlInput.getAttribute('aria-invalid')).toBe('true');
    expect(within(dialog).getByText(/абсолютним https:\/\//i)).toBeTruthy();

    // Valid https:// URL clears the error
    fireEvent.change(urlInput, { target: { value: 'https://example.com/spec' } });
    expect(urlInput.getAttribute('aria-invalid')).toBe('false');

    // Submit with missing required name/manufacturer shows inline errors & summary
    fireEvent.click(within(dialog).getByRole('button', { name: /^Зберегти$/i }));
    expect(within(dialog).getByText(/Перевірте заповнення полів/i)).toBeTruthy();
    expect(within(dialog).getByLabelText(/Назва моделі/i).getAttribute('aria-invalid')).toBe('true');
    expect(within(dialog).getByLabelText(/^Виробник/i).getAttribute('aria-invalid')).toBe('true');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('runs all-or-nothing JSON import (rejecting bad batches without mutating catalog) and succeeds on ADD_ONLY / UPSERT + export', async () => {
    const mock = createMockJavaBridge({ available: true });
    window.forgeBridge = mock.bridge;

    await openWorkspace();

    fireEvent.click(screen.getByRole('button', { name: /^Накопичувач/i }));
    fireEvent.click(screen.getByRole('button', { name: /Імпорт \/ Експорт каталогу/i }));

    const dialog = await screen.findByRole('dialog');
    const textarea = within(dialog).getByLabelText(/Вміст JSON-документа каталогу/i);

    // 1. Atomic failed import: 1 valid item + 1 invalid item -> ENTIRE batch rejected, valid item NOT added
    const brokenBatch = JSON.stringify({
      schemaVersion: 1,
      components: [
        {
          id: 'ssd-atomic-should-not-appear',
          category: 'STORAGE',
          name: 'Atomic Ghost SSD 1TB',
          manufacturer: 'Crucial',
          verification: 'UNVERIFIED',
          storageInterface: 'NVME_M2',
          capacityGb: 1000,
        },
        {
          id: 'ssd-broken-verified',
          category: 'STORAGE',
          name: 'Broken Verified SSD',
          manufacturer: 'Crucial',
          verification: 'VERIFIED',
        },
      ],
    });
    fireEvent.change(textarea, { target: { value: brokenBatch } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Імпортувати \(ADD_ONLY\)/i }));

    await waitFor(() => {
      expect(within(dialog).getByTestId('rfc9457-error-code').textContent).toBe('validation');
    });
    // Catalog remains untouched
    expect(screen.queryByText('Atomic Ghost SSD 1TB')).toBeNull();

    // 2. Duplicate ID in ADD_ONLY -> rejected with RFC 9457 duplicate-id
    const dupBatch = JSON.stringify({
      schemaVersion: 1,
      components: [
        {
          id: 'ssd-samsung-990-pro-2tb',
          category: 'STORAGE',
          name: 'Samsung 990 PRO 2TB Updated',
          manufacturer: 'Samsung',
          verification: 'UNVERIFIED',
          storageInterface: 'NVME_M2',
          capacityGb: 2000,
        },
      ],
    });
    fireEvent.change(textarea, { target: { value: dupBatch } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Імпортувати \(ADD_ONLY\)/i }));

    await waitFor(() => {
      expect(within(dialog).getByTestId('rfc9457-error-code').textContent).toBe('duplicate-id');
    });

    // 3. Switch to UPSERT -> succeeds and updates existing record
    fireEvent.click(within(dialog).getByRole('button', { name: /UPSERT/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Імпортувати \(UPSERT\)/i }));

    await waitFor(() => {
      expect(within(dialog).getByRole('status').textContent).toContain('Імпортовано компонентів: 1');
    });

    fireEvent.click(within(dialog).getByRole('button', { name: /^Закрити$/i }));
    await waitFor(() => {
      expect(screen.getByText('Samsung 990 PRO 2TB Updated')).toBeTruthy();
    });

    // 4. Export returns schemaVersion: 1 catalog document
    const exported = await exportJavaCatalogJson();
    expect(exported.ok).toBe(true);
    if (exported.ok) {
      expect(exported.count).toBeGreaterThan(0);
      const doc = JSON.parse(exported.json) as { schemaVersion: number; components: unknown[] };
      expect(doc.schemaVersion).toBe(1);
      expect(doc.components).toHaveLength(exported.count);
    }
  });
});
