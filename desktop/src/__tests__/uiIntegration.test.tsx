import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../App';

// Stub lazy 3D WebGL canvas in jsdom so real <App /> layout transitions run deterministically
vi.mock('../scene/ForgeViewport3D', () => ({
  default: () => React.createElement('div', { 'data-testid': 'mock-viewport-3d' }, '3D STAGE MOCK'),
  ForgeViewport3D: () =>
    React.createElement('div', { 'data-testid': 'mock-viewport-3d' }, '3D STAGE MOCK'),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

function renderApp() {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('OFFLINE')));
  return render(<App />);
}

describe('FORGE Obsidian UI, Shared State, FR07, FR09 & FR11 Integration', () => {
  it('enforces locked 01 Obsidian (no concept switcher, no ULTRA 3D stage badge) and places FR07 approximate-geometry note in inspector', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    renderApp();

    // Concepts 02/03 & concept switcher must NOT exist anywhere in the UI
    expect(screen.queryByRole('group', { name: 'Візуальний концепт M1' })).toBeNull();
    expect(screen.queryByRole('button', { name: /02\s*Titanium/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /03\s*Kinetic/i })).toBeNull();
    expect(screen.queryByText(/Atelier/i)).toBeNull();
    expect(screen.queryByText(/Реєстр · CAD/i)).toBeNull();

    // No tech-spec ULTRA 3D / 4x MSAA badge anywhere on stage or header
    expect(screen.queryByText(/ULTRA 3D/i)).toBeNull();
    expect(screen.queryByText(/4× MSAA/i)).toBeNull();

    // Quiet approximate-geometry disclosure lives inside the inspector footer
    expect(screen.getByText(/3D-геометрія орієнтовна/i)).toBeInTheDocument();
  });

  it('recovers cleanly from corrupted localStorage build JSON and dismisses IntroCurtain on Space', () => {
    window.localStorage.setItem('forge.build.v1', '{corrupted-json');
    renderApp();

    const dialog = screen.getByRole('dialog', { name: 'Вступна заставка FORGE' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.queryByRole('dialog', { name: 'Вступна заставка FORGE' })).toBeNull();
    expect(screen.getByDisplayValue('FORGE Studio Reference AM5')).toBeInTheDocument();
  });

  it('switches Studio <-> Workspace via Alt+2 / Alt+1 while preserving build edits, spaces while typing, and clearing', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    renderApp();

    const studioInput = screen.getByLabelText('Назва збірки');
    fireEvent.change(studioInput, { target: { value: '' } });
    expect(studioInput).toHaveValue('');
    fireEvent.change(studioInput, { target: { value: 'FORGE ' } });
    expect(studioInput).toHaveValue('FORGE ');
    fireEvent.change(studioInput, { target: { value: 'FORGE Obsidian Build' } });
    fireEvent.blur(studioInput);

    // Switch to Workspace via Alt+2
    fireEvent.keyDown(window, { key: '2', altKey: true });
    const workspaceInput = screen.getByLabelText('Назва поточної збірки');
    expect(workspaceInput).toHaveValue('FORGE Obsidian Build');

    // Clear GPU slot in Workspace and verify Studio preserves cleared state on Alt+1
    fireEvent.click(screen.getByRole('button', { name: 'Очистити слот Відеокарта' }));
    fireEvent.keyDown(window, { key: '1', altKey: true });
    expect(screen.getByLabelText('Назва збірки')).toHaveValue('FORGE Obsidian Build');
    expect(screen.getByText('Не обрано')).toBeInTheDocument();
  });

  it('supports FR09 offline budget + manual price across BOTH Workspace and Studio (FR06) without invented cold-start totals', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    renderApp();

    // Cold start offline MUST show "Ціна невідома" in Studio (never invented fixture sums)
    expect(screen.getByText('Ціна невідома')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '2', altKey: true });
    const budgetInput = screen.getByLabelText(/Бюджет/i);
    fireEvent.change(budgetInput, { target: { value: '50000' } });

    // All 8 slots have no real cached/manual prices -> UNKNOWN
    expect(screen.getByText(/UNKNOWN: 8 поз\. без ціни/i)).toBeInTheDocument();

    // Entering a manual GPU price above 50000 -> OVER immediately even with 7 unpriced lines (case c)
    const manualInput = screen.getByLabelText('Ручна ціна для Відеокарта');
    fireEvent.change(manualInput, { target: { value: '60000' } });
    expect(screen.getByText(/OVER \(включає ручні ціни/i)).toBeInTheDocument();

    // Switching back to Studio (Alt+1) MUST reflect the same MANUAL 60 000 ₴ price & MANUAL source badge
    fireEvent.keyDown(window, { key: '1', altKey: true });
    expect(screen.getAllByText(/60\s000\s₴/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/MANUAL/).length).toBeGreaterThanOrEqual(1);
  });

  it('preserves Java-catalog builds and multi-unit quantities in localStorage across offline cold start & slot edits (FR04/FR12a)', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    window.localStorage.setItem(
      'forge.build.v1',
      JSON.stringify({
        schemaVersion: 1,
        build: {
          id: 'java-saved-build',
          name: 'Saved Java Rig',
          revision: 3,
          entries: [
            { componentId: 'demo-cpu-am5-8c', category: 'CPU', quantity: 1 },
            { componentId: 'ram-ddr5-32-6000', category: 'MEMORY', quantity: 2 },
            { componentId: 'gpu-4080s-proart', category: 'GPU', quantity: 1 },
          ],
          budgetUah: null,
          manualPrices: {},
        },
      }),
    );
    renderApp();

    // Persisted Java build name & CPU ID MUST NOT be wiped on cold start
    expect(screen.getByDisplayValue('Saved Java Rig')).toBeInTheDocument();

    // Edit GPU slot -> MEMORY quantity: 2 MUST remain intact in persisted JSON
    fireEvent.click(screen.getByRole('button', { name: /ASUS Dual GeForce RTX 4070 SUPER/i }));
    const saved = JSON.parse(window.localStorage.getItem('forge.build.v1')!) as {
      build: { entries: Array<{ componentId: string; category: string; quantity: number }> };
    };
    const memEntry = saved.build.entries.find((e) => e.category === 'MEMORY');
    const cpuEntry = saved.build.entries.find((e) => e.category === 'CPU');
    expect(memEntry?.quantity).toBe(2);
    expect(cpuEntry?.componentId).toBe('demo-cpu-am5-8c');
  });

  it('selecting a secondary entry in a multi-unit category promotes it without duplicating componentId (FR04)', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    window.localStorage.setItem(
      'forge.build.v1',
      JSON.stringify({
        schemaVersion: 1,
        build: {
          id: 'multi-storage-build',
          name: 'Dual SSD Rig',
          revision: 1,
          entries: [
            { componentId: 'ssd-990pro-2tb', category: 'STORAGE', quantity: 1 },
            { componentId: 'ssd-kc3000-1tb', category: 'STORAGE', quantity: 2 },
          ],
          budgetUah: null,
          manualPrices: {},
        },
      }),
    );
    renderApp();

    // Switch to Workspace -> Storage -> click secondary ssd-kc3000-1tb
    fireEvent.keyDown(window, { key: '2', altKey: true });
    fireEvent.click(screen.getByRole('button', { name: /^Накопичувач/ }));
    const kcRow = screen.getByText(/Kingston KC3000/i).closest('tr')!;
    fireEvent.click(kcRow.querySelector('button:last-child')!);

    const rawSaved = window.localStorage.getItem('forge.build.v1')!;
    const saved = JSON.parse(rawSaved) as {
      build: { entries: Array<{ componentId: string; category: string; quantity: number }> };
    };
    const ids = saved.build.entries.map((e) => e.componentId);
    expect(new Set(ids).size).toBe(ids.length); // Zero duplicates!
    const kcEntry = saved.build.entries.find((e) => e.componentId === 'ssd-kc3000-1tb');
    expect(kcEntry?.quantity).toBe(2); // Quantity preserved!

    // Unmount and remount -> build MUST NOT be wiped on reload
    cleanup();
    renderApp();
    expect(screen.getByDisplayValue('Dual SSD Rig')).toBeInTheDocument();
  });

  it('shows exact UNKNOWN badge (never PASS) for Ryzen 9 9900X in Workspace table', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    renderApp();

    fireEvent.keyDown(window, { key: '2', altKey: true });
    fireEvent.click(screen.getByRole('button', { name: /^Процесор/ }));
    const row = screen.getByText('AMD Ryzen 9 9900X').closest('tr');
    expect(row).not.toBeNull();
    expect(row?.textContent).toContain('UNKNOWN');
    expect(row?.textContent).not.toContain('PASS');
  });

  it('enforces FR11 Copilot proposal confirmation and leaves build unchanged on Cancel', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    renderApp();

    fireEvent.keyDown(window, { key: '2', altKey: true });
    fireEvent.click(screen.getByRole('button', { name: /^Материнська плата/ }));
    const z790Row = screen.getByText('GIGABYTE Z790 AORUS ELITE AX').closest('tr')!;
    const selectBtn = z790Row.querySelector('button:last-child')!;
    fireEvent.click(selectBtn);

    fireEvent.click(screen.getByRole('button', { name: 'Відкрити FORGE Copilot' }));
    fireEvent.click(screen.getByRole('button', { name: /Перевірити UX підтвердження/i }));

    fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }));
    expect(z790Row.textContent).toContain('Обрано');

    fireEvent.click(screen.getByRole('button', { name: /Перевірити UX підтвердження/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Підтвердити' }));
    expect(z790Row.textContent).not.toContain('Обрано');
  });
});
