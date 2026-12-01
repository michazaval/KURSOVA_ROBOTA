import type {
  BuildSlots,
  BuildValidationDto,
  ComponentDto,
  ServiceHealthDto,
} from '../types/domain';
import { DEMO_CATALOG, evaluateDemoFixturePreview } from './demoFixtures';

const HEALTH_TIMEOUT_MS = 3000;
const INITIAL_RETRY_MS = 4000;
const MAX_RETRY_MS = 60000;

declare global {
  interface Window {
    forgeBridge?: {
      getApiBaseUrl: () => Promise<string>;
      openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
      platform: string;
    };
  }
}

export async function resolveApiBaseUrl(): Promise<string> {
  if (typeof window !== 'undefined' && window.forgeBridge) {
    try {
      return await window.forgeBridge.getApiBaseUrl();
    } catch {
      // Fallback to env/default
    }
  }
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_FORGE_API_URL;
  return envUrl ?? 'http://127.0.0.1:18742/api/v1';
}

export async function probeServiceHealth(baseUrl: string): Promise<ServiceHealthDto> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const payload = (await res.json()) as {
      remoteStatus?: 'ONLINE' | 'OFFLINE';
      services?: { market?: 'UP' | 'UNAVAILABLE'; copilot?: 'UP' | 'UNAVAILABLE' };
    };
    const isOnline = payload.remoteStatus === 'ONLINE';
    return {
      networkMode: isOnline ? 'ONLINE' : 'OFFLINE',
      localJavaAvailable: true,
      marketService: payload.services?.market === 'UP' ? 'UP' : 'UNAVAILABLE',
      copilotService: payload.services?.copilot === 'UP' ? 'UP' : 'UNAVAILABLE',
      lastCheckedAt: new Date().toISOString(),
      retryInSeconds: null,
      detailUk: isOnline
        ? 'Підключено до локального Java Core та віддаленого сервера через Cloudflare Tunnel.'
        : 'Локальний Java Core активний; віддалений сервер недоступний — автономний режим OFFLINE.',
    };
  } catch {
    return {
      networkMode: 'OFFLINE',
      localJavaAvailable: false,
      marketService: 'UNAVAILABLE',
      copilotService: 'UNAVAILABLE',
      lastCheckedAt: new Date().toISOString(),
      retryInSeconds: null,
      detailUk:
        'Автономний режим OFFLINE: Java API (#1) ще не запущено локально. Редагування збірки та 3D працюють на явно маркованих демо-фікстурах.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function startNonBlockingHealthMonitor(
  onUpdate: (health: ServiceHealthDto) => void,
): () => void {
  let stopped = false;
  let retryDelayMs = INITIAL_RETRY_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const tick = async () => {
    if (stopped) return;
    const baseUrl = await resolveApiBaseUrl();
    const health = await probeServiceHealth(baseUrl);
    if (stopped) return;

    if (health.networkMode === 'ONLINE') {
      retryDelayMs = INITIAL_RETRY_MS;
      onUpdate({ ...health, retryInSeconds: 30 });
      timer = setTimeout(() => void tick(), 30000);
    } else {
      const nextSeconds = Math.round(retryDelayMs / 1000);
      onUpdate({ ...health, retryInSeconds: nextSeconds });
      timer = setTimeout(() => void tick(), retryDelayMs);
      retryDelayMs = Math.min(retryDelayMs * 2, MAX_RETRY_MS);
    }
  };

  void tick();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

export async function loadCatalog(localJavaAvailable: boolean): Promise<ComponentDto[]> {
  if (localJavaAvailable) {
    try {
      const baseUrl = await resolveApiBaseUrl();
      const res = await fetch(`${baseUrl}/catalog/components`, {
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      if (res.ok) {
        return (await res.json()) as ComponentDto[];
      }
    } catch {
      // Non-blocking fallback to labeled demo fixtures
    }
  }
  return DEMO_CATALOG;
}

export async function validateBuildWithFallback(
  slots: BuildSlots,
  catalog: ComponentDto[],
  localJavaAvailable: boolean,
): Promise<BuildValidationDto> {
  if (localJavaAvailable) {
    try {
      const baseUrl = await resolveApiBaseUrl();
      const res = await fetch(`${baseUrl}/builds/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schemaVersion: '1.0', slots }),
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      if (res.ok) {
        return (await res.json()) as BuildValidationDto;
      }
    } catch {
      // Fallback without blocking user editing (FR12)
    }
  }
  return evaluateDemoFixturePreview(slots, catalog);
}
