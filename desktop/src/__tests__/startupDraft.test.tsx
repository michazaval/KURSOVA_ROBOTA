import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { createEmptyBuild, serializeBuildJson } from '../data/buildSchema';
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

describe('Startup draft recovery', () => {
  it('leaves startup selection empty when the Java recommendation is unavailable', async () => {
    const mock = createMockJavaBridge({ available: true });
    const apiRequest = vi.fn(async (req: Parameters<typeof mock.bridge.apiRequest>[0]) => {
      if (req.path === '/api/v1/recommendations') {
        return { status: 500, body: '', contentType: null };
      }
      return mock.bridge.apiRequest(req);
    });
    window.forgeBridge = { ...mock.bridge, apiRequest };

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Стартову збірку не підібрано/i)).toBeTruthy();
      expect(screen.getByTestId('mock-viewport-3d')).toBeTruthy();
    });
    expect(apiRequest.mock.calls.some(([req]) => req.method === 'POST'
      && (req.path === '/api/v1/builds' || req.path.endsWith('/items')))).toBe(false);
  });

  it('preserves a named empty draft when Java recommendations recover after restart', async () => {
    window.localStorage.setItem('forge.build.v1', serializeBuildJson(createEmptyBuild('Моя збірка')));
    const mock = createMockJavaBridge({ available: true });
    const apiRequest = vi.fn(mock.bridge.apiRequest);
    window.forgeBridge = { ...mock.bridge, apiRequest };

    render(<App />);
    await screen.findByTestId('mock-viewport-3d');
    expect(apiRequest.mock.calls.some(([req]) => req.path === '/api/v1/recommendations')).toBe(false);
    expect(screen.getByDisplayValue('Моя збірка')).toBeTruthy();
  });
});
