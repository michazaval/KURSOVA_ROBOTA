import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ChatReply, HealthState } from '../../electron/copilot';
import { CopilotPanel } from '../components/CopilotPanel';
import { createMockJavaBridge } from './testFixtures';

const mocks = vi.hoisted(() => ({
  apply: vi.fn(),
  name: 'Поточна збірка',
  cpu: { id: 'amd-ryzen-5-7600-box', category: 'CPU', name: 'Ryzen 5 7600' },
  alternateCpu: { id: 'amd-ryzen-7-7700-tray', category: 'CPU', name: 'Ryzen 7 7700' },
}));

vi.mock('../store/useForgeStore', () => ({
  useForge: () => ({
    build: { id: 'draft', name: mocks.name, revision: 1, entries: [], manualPrices: {} },
    catalog: [mocks.cpu, mocks.alternateCpu],
    javaApiState: 'ready',
    applyRecommendedEntries: mocks.apply,
  }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.apply.mockClear();
  mocks.name = 'Поточна збірка';
  window.localStorage.clear();
  delete window.forgeBridge;
});

it('stays quiet on a fresh startup and reconnects after loss without touching the offline build', async () => {
  vi.useFakeTimers();
  const online: HealthState = { state: 'ONLINE', services: { market: 'down', assistant: 'ok' }, clockSkew: false };
  const lost: HealthState = { state: 'OFFLINE', reason: 'unreachable' };
  const remote = {
    setEnabled: vi.fn(async (_enabled: boolean) => true),
    health: vi.fn<() => Promise<HealthState>>().mockResolvedValue(lost),
    onProgress: vi.fn(() => () => undefined),
    chat: vi.fn(),
    cancel: vi.fn(),
  };
  remote.health.mockResolvedValueOnce(online).mockResolvedValueOnce(lost)
    .mockResolvedValueOnce(lost).mockResolvedValueOnce(online);
  window.forgeBridge = { ...createMockJavaBridge().bridge, copilot: remote };

  const view = render(<CopilotPanel />);
  fireEvent.click(screen.getByRole('button', { name: 'Онлайн-помічник' }));
  const consent = screen.getByRole('checkbox', { name: 'Онлайн-помічник' });
  expect((consent as HTMLInputElement).checked).toBe(false);
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(remote.setEnabled).not.toHaveBeenCalled();
  expect(remote.health).not.toHaveBeenCalled();
  expect(remote.chat).not.toHaveBeenCalled();

  await act(async () => { fireEvent.click(consent); });
  expect(screen.getByText('ONLINE')).toBeTruthy();
  expect(screen.getByText(/Онлайн-ціни недоступні/)).toBeTruthy();
  await act(async () => vi.advanceTimersByTimeAsync(10_000));
  expect(screen.getByText('OFFLINE')).toBeTruthy();

  mocks.name = 'Локальне редагування';
  view.rerender(<CopilotPanel />);
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(remote.health).toHaveBeenCalledTimes(3);
  await act(async () => vi.advanceTimersByTimeAsync(1_999));
  expect(remote.health).toHaveBeenCalledTimes(3);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(screen.getByText('ONLINE')).toBeTruthy();
  expect(mocks.apply).not.toHaveBeenCalled();

  await act(async () => { fireEvent.click(consent); });
  await act(async () => vi.advanceTimersByTimeAsync(60_000));
  expect(remote.setEnabled.mock.calls).toEqual([[true], [false]]);
  expect(remote.health).toHaveBeenCalledTimes(4);
});

it('waits for confirmation and a local Java PASS before applying a remote proposal', async () => {
  const component = { componentId: mocks.cpu.id, category: 'CPU', quantity: 1 } as const;
  const reply: ChatReply = { ok: true, result: {
    tool: 'recommend', javaResult: {},
    proposals: [{ kind: 'RECOMMEND', replaceComponentId: null, entries: [component] }],
  } };
  const duplicateSlot: ChatReply = { ok: true, result: { ...reply.result, proposals: [{
    ...reply.result.proposals[0],
    entries: [...reply.result.proposals[0].entries, { ...component, componentId: mocks.alternateCpu.id }],
  }] } };
  const remote = {
    setEnabled: vi.fn(async () => true),
    health: vi.fn<() => Promise<HealthState>>().mockResolvedValue(
      { state: 'ONLINE', services: { market: 'down', assistant: 'ok' }, clockSkew: false },
    ),
    onProgress: vi.fn(() => () => undefined),
    chat: vi.fn().mockResolvedValueOnce(duplicateSlot).mockResolvedValue(reply),
    cancel: vi.fn(),
  };
  const apiRequest = vi.fn()
    .mockResolvedValueOnce({ status: 200, body: '{"complete":true,"overall":"FAIL"}', contentType: 'application/json' })
    .mockResolvedValueOnce({ status: 200, body: '{"complete":true,"overall":"PASS"}', contentType: 'application/json' });
  window.forgeBridge = { ...createMockJavaBridge().bridge, copilot: remote, apiRequest };
  render(<CopilotPanel />);
  fireEvent.click(screen.getByRole('button', { name: 'Онлайн-помічник' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Онлайн-помічник' }));
  await screen.findByText('ONLINE');
  fireEvent.change(screen.getByLabelText('Токен від власника'), { target: { value: 'header.payload.signature' } });
  fireEvent.change(screen.getByLabelText('Запит'), { target: { value: 'Підбери компоненти' } });
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
  const malformed = await screen.findByRole('button', { name: 'Підтвердити й перевірити в Java' });
  fireEvent.click(malformed);
  await screen.findByText(/Локальна перевірка не підтвердила/);
  expect(apiRequest).not.toHaveBeenCalled();
  expect(mocks.apply).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
  const confirm = await screen.findByRole('button', { name: 'Підтвердити й перевірити в Java' });
  expect(apiRequest).not.toHaveBeenCalled();
  expect(mocks.apply).not.toHaveBeenCalled();

  fireEvent.click(confirm);
  await screen.findByText(/Локальна перевірка не підтвердила/);
  expect(apiRequest).toHaveBeenLastCalledWith({
    method: 'POST', path: '/api/v1/compatibility/check', contentType: 'application/json',
    body: JSON.stringify({ entries: [{ componentId: component.componentId, quantity: component.quantity }] }),
  });
  expect(mocks.apply).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await screen.findByText(/Зміни застосовано після перевірки Java/);
  expect(mocks.apply).toHaveBeenCalledExactlyOnceWith(mocks.name, [component]);
});

it('labels budget evidence as server prices and identifies unpriced parts', async () => {
  const reply: ChatReply = { ok: true, result: {
    tool: 'budget', proposals: [], javaResult: {
      status: 'UNKNOWN', knownTotalUah: 800, budgetUah: 2000, unpricedLineCount: 2,
      provenance: { oldestLocalObservedAt: '2026-10-12T00:00:00Z', anyPossiblyOutdated: true },
    },
  } };
  const remote = {
    setEnabled: vi.fn(async () => true),
    health: vi.fn<() => Promise<HealthState>>().mockResolvedValue(
      { state: 'ONLINE', services: { market: 'down', assistant: 'ok' }, clockSkew: false },
    ),
    onProgress: vi.fn(() => () => undefined),
    chat: vi.fn().mockResolvedValue(reply),
    cancel: vi.fn(),
  };
  window.forgeBridge = { ...createMockJavaBridge().bridge, copilot: remote };
  render(<CopilotPanel />);
  fireEvent.click(screen.getByRole('button', { name: 'Онлайн-помічник' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Онлайн-помічник' }));
  await screen.findByText('ONLINE');
  fireEvent.change(screen.getByLabelText('Токен від власника'), { target: { value: 'header.payload.signature' } });
  fireEvent.change(screen.getByLabelText('Запит'), { target: { value: 'Перевір бюджет 2000 грн' } });
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
  expect(await screen.findByText(/Ціни сервера станом на 12.10.2026/)).toBeTruthy();
  expect(screen.getByText('Позицій без ціни: 2')).toBeTruthy();
  expect(screen.getByText('Ціни сервера можуть бути неактуальними.')).toBeTruthy();
});
