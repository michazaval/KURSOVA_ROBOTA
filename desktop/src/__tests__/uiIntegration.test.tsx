import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../App';

// Stub lazy 3D WebGL canvas in jsdom so real <App /> layout transitions run deterministically
vi.mock('../scene/ForgeViewport3D', () => ({
  default: () => React.createElement('div', { 'data-testid': 'mock-viewport-3d' }, 'ULTRA 3D MOCK'),
  ForgeViewport3D: () =>
    React.createElement('div', { 'data-testid': 'mock-viewport-3d' }, 'ULTRA 3D MOCK'),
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

describe('FORGE Full App UI & Shared State Integration (FR04, FR06, FR08, FR11, NFR05)', () => {
  it('recovers cleanly from corrupted localStorage build JSON and dismisses IntroCurtain on Space', () => {
    window.localStorage.setItem('forge.build.v1', '{corrupted-json');
    renderApp();

    const dialog = screen.getByRole('dialog', { name: 'Вступна заставка FORGE' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.queryByRole('dialog', { name: 'Вступна заставка FORGE' })).toBeNull();
    expect(screen.getByDisplayValue('FORGE Studio Reference AM5')).toBeInTheDocument();
  });

  it('switches real Studio <-> Workspace via Alt+2 / Alt+1 while preserving build edits, spaces while typing, and clearing', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    renderApp();

    // Starts in Studio (B)
    const studioInput = screen.getByLabelText('Назва збірки');
    // Clearing field completely must be allowed during editing
    fireEvent.change(studioInput, { target: { value: '' } });
    expect(studioInput).toHaveValue('');
    // Trailing space while typing sequentially must NOT be eaten
    fireEvent.change(studioInput, { target: { value: 'FORGE ' } });
    expect(studioInput).toHaveValue('FORGE ');
    fireEvent.change(studioInput, { target: { value: 'FORGE Ultra Build' } });
    fireEvent.blur(studioInput);

    // Switch to Workspace C via Alt+2
    fireEvent.keyDown(window, { key: '2', altKey: true });
    const workspaceInput = screen.getByLabelText('Назва поточної збірки');
    expect(workspaceInput).toHaveValue('FORGE Ultra Build');

    // Clear GPU slot in Workspace and verify Studio preserves cleared state on Alt+1
    fireEvent.click(screen.getByRole('button', { name: 'Очистити слот Відеокарта' }));
    fireEvent.keyDown(window, { key: '1', altKey: true });
    expect(screen.getByLabelText('Назва збірки')).toHaveValue('FORGE Ultra Build');
    expect(screen.getByText('Не обрано')).toBeInTheDocument();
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

    // Decline proposal -> build MUST remain on GIGABYTE Z790
    fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }));
    expect(z790Row.textContent).toContain('Обрано');

    // Confirm proposal -> resolves conflict to AM5 board
    fireEvent.click(screen.getByRole('button', { name: /Перевірити UX підтвердження/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Підтвердити' }));
    expect(z790Row.textContent).not.toContain('Обрано');
  });
});
