import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetJavaSyncCacheForTests } from '../data/apiClient';
import { createMockJavaBridge, RAW_JAVA_CATALOG_ITEMS } from './testFixtures';
import { ForgeProvider, useForge } from '../store/useForgeStore';

vi.mock('../scene/ForgeViewport3D', () => ({
  default: () => <div data-testid="mock-viewport-3d" />,
}));

import { App } from '../App';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('forge.reducedMotion.v1', 'true');
  resetJavaSyncCacheForTests();
  // JSDOM supplies the element but does not implement modal open and close.
  HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close ??= function () { this.removeAttribute('open'); };
});

afterEach(() => {
  cleanup();
  delete window.forgeBridge;
});

describe('saved build library (FR04)', () => {
  it('duplicates a persisted build, confirms deletion of an inactive row, then removes the active build in the other layout', async () => {
    const mock = createMockJavaBridge();
    const apiRequest = vi.fn(mock.bridge.apiRequest);
    window.forgeBridge = { ...mock.bridge, apiRequest };
    const { unmount } = render(<App />);
    await screen.findByTestId('mock-viewport-3d');

    const apiList = async () => {
      const response = await mock.bridge.apiRequest({ method: 'GET', path: '/api/v1/builds' });
      return JSON.parse(response.body) as { id: string; name: string; itemCount: number }[];
    };
    await waitFor(async () => expect((await apiList())[0]?.itemCount).toBe(8));
    const [original] = await apiList();

    fireEvent.click(screen.getByRole('button', { name: 'Збережені збірки' }));
    let dialog = await screen.findByRole('dialog', { name: 'Збережені збірки' });
    await within(dialog).findByText(original.name);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Дублювати' }));
    const copiedName = await within(dialog).findByText(original.name + ' (копія)');
    const copiedRow = within(copiedName.closest('li')!);
    const copy = (await apiList()).find((row) => row.id !== original.id)!;
    expect(copy.itemCount).toBe(8);
    const readJava = async (id: string) => {
      const response = await mock.bridge.apiRequest({ method: 'GET', path: '/api/v1/builds/' + id });
      return JSON.parse(response.body).build;
    };
    expect((await readJava(copy.id)).entries).toEqual((await readJava(original.id)).entries);

    fireEvent.click(copiedRow.getByRole('button', { name: 'Видалити' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }));
    expect(await apiList()).toHaveLength(2);
    expect(apiRequest.mock.calls.some(([request]) => request.method === 'DELETE')).toBe(false);
    const restoredCopyRow = within(within(dialog).getByText(copy.name).closest('li')!);
    fireEvent.click(restoredCopyRow.getByRole('button', { name: 'Видалити' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Підтвердити видалення' }));
    await within(dialog).findByText('Збірку видалено.');
    expect(await apiList()).toEqual([original]);
    expect(within(dialog).getByText(/Активна/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрити' }));
    fireEvent.click(screen.getByRole('button', { name: 'Робоча область' }));
    fireEvent.click(screen.getByRole('button', { name: 'Збережені збірки' }));
    dialog = await screen.findByRole('dialog', { name: 'Збережені збірки' });
    await within(dialog).findByText(original.name);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Видалити' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Підтвердити видалення' }));
    await within(dialog).findByText('Збережених збірок ще немає.');
    await waitFor(() => {
      const draft = JSON.parse(localStorage.getItem('forge.build.v1')!);
      expect(draft.build.entries).toEqual([]);
      expect(draft.build.id).not.toBe('build-forge-local-01');
    });
    unmount();
    render(<App />);
    await screen.findByTestId('mock-viewport-3d');
    expect(await apiList()).toEqual([]);
  });

  it('opens a duplicate and retains the original when deleting the now-active copy', async () => {
    const mock = createMockJavaBridge();
    window.forgeBridge = mock.bridge;
    render(<App />);
    await screen.findByTestId('mock-viewport-3d');
    await waitFor(async () => {
      const response = await mock.bridge.apiRequest({ method: 'GET', path: '/api/v1/builds' });
      expect(JSON.parse(response.body)[0]?.itemCount).toBe(8);
    });
    const opener = screen.getByRole('button', { name: 'Збережені збірки' });
    fireEvent.click(opener);
    let dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Дублювати' }));
    const copy = await within(dialog).findByText(/\(копія\)$/);
    fireEvent.click(within(copy.closest('li')!).getByRole('button', { name: 'Відкрити' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((screen.getByLabelText('Назва збірки') as HTMLInputElement).value).toMatch(/\(копія\)$/);
    fireEvent.click(opener);
    dialog = await screen.findByRole('dialog');
    const activeCopy = await within(dialog).findByText(/\(копія\)$/);
    fireEvent.click(within(activeCopy.closest('li')!).getByRole('button', { name: 'Видалити' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Підтвердити видалення' }));
    await within(dialog).findByText('Збірку видалено.');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    expect(within(dialog).queryByText(/Активна/)).toBeNull();
  });

  it('finishes saving an in-flight replacement before opening another build', async () => {
    const currentStorage = 'ssd-samsung-990-pro-2tb';
    const replacement = 'ssd-race-test';
    const storage = RAW_JAVA_CATALOG_ITEMS.find((item) => item.id === currentStorage)!;
    const mock = createMockJavaBridge({ catalogItems: [...RAW_JAVA_CATALOG_ITEMS, { ...storage, id: replacement }] });
    let releaseDelete: (() => void) | undefined;
    window.forgeBridge = {
      ...mock.bridge,
      apiRequest: async (req) => {
        const response = await mock.bridge.apiRequest(req);
        if (req.method === 'DELETE' && req.path.includes('/items/' + currentStorage)) {
          await new Promise<void>((resolve) => { releaseDelete = resolve; });
        }
        return response;
      },
    };
    const { result } = renderHook(() => useForge(), { wrapper: ForgeProvider });
    const readJava = async (path: string) => {
      const response = await mock.bridge.apiRequest({ method: 'GET', path });
      return JSON.parse(response.body);
    };
    await waitFor(async () => expect((await readJava('/api/v1/builds'))[0]?.itemCount).toBe(8));
    const [original] = await readJava('/api/v1/builds');
    const copyResponse = await mock.bridge.apiRequest({
      method: 'POST', path: `/api/v1/builds/${original.id}/duplicate`,
    });
    const copy = JSON.parse(copyResponse.body).build;

    act(() => result.current.selectComponent('STORAGE', replacement));
    await waitFor(() => expect(releaseDelete).toBeDefined());
    let opening!: ReturnType<typeof result.current.openBuildFromLibrary>;
    await act(async () => {
      opening = result.current.openBuildFromLibrary(copy.id);
    });
    expect(result.current.build.id).not.toBe(copy.id);

    await act(async () => {
      releaseDelete?.();
      expect(await opening).toMatchObject({ ok: true });
    });
    expect(result.current.build.id).toBe(copy.id);
    const final = await readJava(`/api/v1/builds/${original.id}`);
    expect(final.build.entries.filter((entry: { category: string }) => entry.category === 'STORAGE'))
      .toEqual([{ category: 'STORAGE', componentId: replacement, quantity: 1 }]);
  });

});
