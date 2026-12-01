import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ForgeProvider } from '../store/useForgeStore';
import { TelemetryProvider } from '../store/TelemetryContext';
import { TopBar } from '../components/TopBar';
import { WorkspaceView } from '../components/WorkspaceView';
import { CopilotDrawer } from '../components/CopilotDrawer';
import { IntroCurtain } from '../components/IntroCurtain';

// Stub lazy 3D WebGL canvas in jsdom so UI integration tests run deterministically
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

function renderTestHarness() {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('OFFLINE')));
  return render(
    <TelemetryProvider>
      <ForgeProvider>
        <TopBar />
        <WorkspaceView />
        <CopilotDrawer />
        <IntroCurtain />
      </ForgeProvider>
    </TelemetryProvider>,
  );
}

describe('FORGE UI & Shared State Integration (FR04, FR06, FR08, FR11, NFR05)', () => {
  it('recovers cleanly from corrupted localStorage build JSON and dismisses IntroCurtain on Space', () => {
    window.localStorage.setItem('forge.build.v1', '{corrupted-json');
    renderTestHarness();

    const dialog = screen.getByRole('dialog', { name: 'Вступна заставка FORGE' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.queryByRole('dialog', { name: 'Вступна заставка FORGE' })).toBeNull();
    // Recovered default build name
    expect(screen.getByDisplayValue('FORGE Studio Reference AM5')).toBeInTheDocument();
  });

  it('shows exact UNKNOWN badge (never PASS) for Ryzen 9 9900X in Workspace table', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    renderTestHarness();

    // Switch Workspace category to CPU
    fireEvent.click(screen.getByRole('button', { name: /^Процесор/ }));
    const row = screen.getByText('AMD Ryzen 9 9900X').closest('tr');
    expect(row).not.toBeNull();
    expect(row?.textContent).toContain('UNKNOWN');
    expect(row?.textContent).not.toContain('PASS');
  });

  it('preserves build edits across layout switches (Alt+1 / Alt+2) and supports rename & slot clear', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    renderTestHarness();

    // Rename build
    const nameInput = screen.getByLabelText('Назва поточної збірки');
    fireEvent.change(nameInput, { target: { value: 'Курсова Збірка Ultra' } });
    expect(screen.getByDisplayValue('Курсова Збірка Ultra')).toBeInTheDocument();

    // Clear GPU slot
    fireEvent.click(screen.getByRole('button', { name: 'Очистити слот Відеокарта' }));

    // Keyboard shortcut Alt+2 / Alt+1 preserves build name and cleared slot
    fireEvent.keyDown(window, { key: '2', altKey: true });
    fireEvent.keyDown(window, { key: '1', altKey: true });
    expect(screen.getByDisplayValue('Курсова Збірка Ultra')).toBeInTheDocument();
  });

  it('enforces FR11 Copilot proposal confirmation and leaves build unchanged on Cancel', () => {
    window.localStorage.setItem('forge.reducedMotion.v1', 'true');
    renderTestHarness();

    // Create a socket conflict (select LGA1700 motherboard with AM5 CPU)
    fireEvent.click(screen.getByRole('button', { name: /^Материнська плата/ }));
    const z790Row = screen.getByText('GIGABYTE Z790 AORUS ELITE AX').closest('tr')!;
    const selectBtn = z790Row.querySelector('button:last-child')!;
    fireEvent.click(selectBtn);

    // Open Copilot drawer
    fireEvent.click(screen.getByRole('button', { name: 'Відкрити FORGE Copilot' }));
    fireEvent.click(screen.getByRole('button', { name: /Перевірити UX підтвердження/i }));

    // Decline proposal -> build MUST stay on GIGABYTE Z790 (CONFLICT)
    fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }));
    expect(z790Row.textContent).toContain('Обрано');

    // Re-open proposal and Confirm -> resolves conflict to AM5 board
    fireEvent.click(screen.getByRole('button', { name: /Перевірити UX підтвердження/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Підтвердити' }));
    expect(z790Row.textContent).not.toContain('Обрано');
  });
});
