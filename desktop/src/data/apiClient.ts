import type {
  BuildSlots,
  BuildValidationDto,
  ComponentDto,
  ServiceHealthDto,
} from '../types/domain';
import { CATEGORY_ORDER } from '../types/domain';
import { DEMO_CATALOG, evaluateDemoFixturePreview } from './demoFixtures';

export const HEALTH_TIMEOUT_MS = 3000;
export const INITIAL_RETRY_MS = 4000;
export const MAX_RETRY_MS = 60000;

const VALID_CATEGORIES = new Set<string>(CATEGORY_ORDER);
const VALID_SEVERITIES = new Set<string>(['PASS', 'CONFLICT', 'WARNING', 'UNKNOWN', 'NA']);

declare global {
  interface Window {
    forgeBridge?: {
      getApiBaseUrl: () => Promise<string>;
      openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
      platform: string;
    };
  }
}

export function normalizeApiBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export function isValidComponentDto(item: unknown): item is ComponentDto {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const obj = item as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.name === 'string' &&
    typeof obj.category === 'string' &&
    VALID_CATEGORIES.has(obj.category) &&
    typeof obj.specs === 'object' &&
    obj.specs !== null &&
    !Array.isArray(obj.specs) &&
    typeof obj.offer === 'object' &&
    obj.offer !== null &&
    !Array.isArray(obj.offer)
  );
}

function isValidDiagnosticIssue(issue: unknown): boolean {
  if (!issue || typeof issue !== 'object' || Array.isArray(issue)) return false;
  const obj = issue as Record<string, unknown>;
  return (
    typeof obj.ruleId === 'string' &&
    typeof obj.severity === 'string' &&
    VALID_SEVERITIES.has(obj.severity) &&
    Array.isArray(obj.affectedSlots) &&
    obj.affectedSlots.every((s) => typeof s === 'string' && VALID_CATEGORIES.has(s)) &&
    typeof obj.titleUk === 'string' &&
    typeof obj.explanationUk === 'string'
  );
}

export function isValidBuildValidationDto(payload: unknown): payload is BuildValidationDto {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const obj = payload as Record<string, unknown>;
  return (
    typeof obj.overallStatus === 'string' &&
    VALID_SEVERITIES.has(obj.overallStatus) &&
    typeof obj.estimatedPowerW === 'number' &&
    typeof obj.recommendedPsuW === 'number' &&
    typeof obj.totalPriceUah === 'number' &&
    Array.isArray(obj.issues) &&
    obj.issues.every(isValidDiagnosticIssue)
  );
}

export async function resolveApiBaseUrl(): Promise<string> {
  if (typeof window !== 'undefined' && window.forgeBridge) {
    try {
      const fromBridge = await window.forgeBridge.getApiBaseUrl();
      if (fromBridge) return normalizeApiBaseUrl(fromBridge);
    } catch {
      // Fallback to env/default
    }
  }
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_FORGE_API_URL;
  return normalizeApiBaseUrl(envUrl ?? 'http://127.0.0.1:18742/api/v1');
}

export async function openSafeExternalUrl(
  rawUrl: string,
): Promise<{ ok: boolean; reason?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'INVALID_URL' };
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { ok: false, reason: 'UNSAFE_URL' };
  }

  if (typeof window !== 'undefined' && window.forgeBridge) {
    return window.forgeBridge.openExternalUrl(rawUrl);
  }
  if (typeof window !== 'undefined') {
    window.open(rawUrl, '_blank', 'noopener,noreferrer');
    return { ok: true };
  }
  return { ok: false, reason: 'NO_WINDOW' };
}

export async function probeServiceHealth(baseUrl: string): Promise<ServiceHealthDto> {
  const normalized = normalizeApiBaseUrl(baseUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

  try {
    const res = await fetch(`${normalized}/health`, {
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

function combineSignalWithTimeout(externalSignal?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onAbort);
    },
  };
}

export async function loadCatalog(
  localJavaAvailable: boolean,
  externalSignal?: AbortSignal,
): Promise<ComponentDto[]> {
  if (localJavaAvailable) {
    const { signal, cleanup } = combineSignalWithTimeout(externalSignal);
    try {
      const baseUrl = await resolveApiBaseUrl();
      const res = await fetch(`${baseUrl}/catalog/components`, {
        signal,
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const raw: unknown = await res.json();
        if (Array.isArray(raw) && raw.length > 0 && raw.every(isValidComponentDto)) {
          return raw;
        }
      }
    } catch {
      // Non-blocking fallback to labeled demo fixtures
    } finally {
      cleanup();
    }
  }
  return DEMO_CATALOG;
}

export async function validateBuildWithFallback(
  slots: BuildSlots,
  catalog: ComponentDto[],
  localJavaAvailable: boolean,
  externalSignal?: AbortSignal,
): Promise<BuildValidationDto> {
  if (localJavaAvailable) {
    const { signal, cleanup } = combineSignalWithTimeout(externalSignal);
    try {
      const baseUrl = await resolveApiBaseUrl();
      const res = await fetch(`${baseUrl}/builds/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ schemaVersion: '1.0', slots }),
        signal,
      });
      if (res.ok) {
        const raw: unknown = await res.json();
        if (isValidBuildValidationDto(raw)) {
          return raw;
        }
      }
    } catch {
      // Non-blocking fallback (FR12)
    } finally {
      cleanup();
    }
  }
  return evaluateDemoFixturePreview(slots, catalog);
}

export async function requestCopilotReply(
  prompt: string,
  slots: BuildSlots,
  signal: AbortSignal,
): Promise<{ ok: true; replyUk: string } | { ok: false; errorUk: string }> {
  try {
    const baseUrl = await resolveApiBaseUrl();
    const res = await fetch(`${baseUrl}/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ prompt, slots }),
      signal,
    });
    if (!res.ok) {
      return { ok: false, errorUk: `Сервер Copilot повернув помилку HTTP ${res.status}.` };
    }
    const payload = (await res.json()) as { replyUk?: unknown; reply?: unknown };
    const text =
      typeof payload.replyUk === 'string'
        ? payload.replyUk
        : typeof payload.reply === 'string'
          ? payload.reply
          : null;
    if (!text) {
      return { ok: false, errorUk: 'Отримано некоректну відповідь від сервера Copilot.' };
    }
    return { ok: true, replyUk: text };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, errorUk: 'Запит до Copilot скасовано користувачем.' };
    }
    return { ok: false, errorUk: 'Не вдалося з’єднатися із серверним Copilot.' };
  }
}
