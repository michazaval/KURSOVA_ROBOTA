import type {
  BuildSlots,
  BuildValidationDto,
  ComponentCategory,
  ComponentDto,
  DiagnosticIssueDto,
  RuleSeverity,
  ServiceHealthDto,
} from '../types/domain';
import { CATEGORY_ORDER } from '../types/domain';
import type { CatalogFilters } from '../types/ui';
import { DEMO_CATALOG, evaluateDemoFixturePreview } from './demoFixtures';
import {
  buildCombinedHealth,
  DEFAULT_REMOTE_SERVER_URL,
  probeRemoteServerHealth,
} from './connectivity';

export const HEALTH_TIMEOUT_MS = 3000;
export const INITIAL_RETRY_MS = 4000;
export const MAX_RETRY_MS = 60000;

const VALID_CATEGORIES = new Set<string>(CATEGORY_ORDER);
const VALID_SEVERITIES = new Set<string>([
  'PASS',
  'CONFLICT',
  'WARNING',
  'UNKNOWN',
  'NOT_APPLICABLE',
]);
const VALID_FRESHNESS = new Set<string>(['LIVE', 'STALE', 'UNAVAILABLE', 'DEMO_FIXTURE']);

declare global {
  interface Window {
    forgeBridge?: {
      getApiBaseUrl: () => Promise<string>;
      getRemoteServerUrl?: () => Promise<string>;
      probeRemoteHealth?: () => Promise<{
        reachable: boolean;
        status: number;
        contentType: string | null;
        bodyText: string;
        isRedirect: boolean;
      }>;
      localApiRequest?: (req: {
        method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
        path: string;
        body?: unknown;
      }) => Promise<{ ok: boolean; status: number; bodyText: string; contentType: string | null }>;
      openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
      platform: string;
    };
  }
}

export function normalizeApiBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

/**
 * Builds query string strictly per Claude PR #6 CONTRACT.md:
 * `GET /api/v1/catalog/components?q=&category=&range=attr:min:max&eq=attr:value&sort=&desc=&compatibleWith=`
 */
export function buildCatalogSearchQuery(filters: CatalogFilters, buildId?: string): string {
  const params = new URLSearchParams();
  params.set('category', filters.category);
  if (filters.query.trim().length > 0) {
    params.set('q', filters.query.trim());
  }
  if (filters.category === 'CPU' || filters.category === 'MOTHERBOARD') {
    if (filters.socketFilter !== 'ALL') params.append('eq', `socket:${filters.socketFilter}`);
  }
  if (filters.category === 'CPU' && filters.maxTdpW !== null) {
    params.append('range', `tdpW::${filters.maxTdpW}`);
  }
  if (filters.category === 'MOTHERBOARD' && filters.minM2Slots !== null) {
    params.append('range', `m2Slots:${filters.minM2Slots}:`);
  }
  if (filters.category === 'GPU') {
    if (filters.maxLengthMm !== null) params.append('range', `lengthMm::${filters.maxLengthMm}`);
    if (filters.minVramGb !== null) params.append('range', `vramGb:${filters.minVramGb}:`);
  }
  if (filters.category === 'MEMORY') {
    if (filters.memoryTypeFilter !== 'ALL') params.append('eq', `memoryType:${filters.memoryTypeFilter}`);
    if (filters.minRamCapacityGb !== null) params.append('range', `capacityGb:${filters.minRamCapacityGb}:`);
  }
  if (filters.category === 'STORAGE') {
    if (filters.minStorageCapacityGb !== null) {
      params.append('range', `capacityGb:${filters.minStorageCapacityGb}:`);
    }
    if (filters.minReadSpeedMb !== null) {
      params.append('range', `readSpeedMb:${filters.minReadSpeedMb}:`);
    }
  }
  if (filters.category === 'PSU') {
    if (filters.minWattageW !== null) params.append('range', `wattageW:${filters.minWattageW}:`);
    if (filters.atx31Only) params.append('eq', 'atx31:true');
  }
  if (filters.category === 'CASE') {
    if (filters.minGpuClearanceMm !== null) {
      params.append('range', `maxGpuLengthMm:${filters.minGpuClearanceMm}:`);
    }
    if (filters.minRadiatorMm !== null) {
      params.append('range', `maxRadiatorMm:${filters.minRadiatorMm}:`);
    }
  }
  if (filters.category === 'COOLER') {
    if (filters.coolerTypeFilter !== 'ALL') params.append('eq', `coolerType:${filters.coolerTypeFilter}`);
    if (filters.maxCoolerHeightMm !== null) {
      params.append('range', `coolerHeightMm::${filters.maxCoolerHeightMm}`);
    }
  }
  if (filters.compatibleOnly && buildId) {
    params.set('compatibleWith', buildId);
  }
  if (filters.sortBy === 'name_asc') {
    params.set('sort', 'name');
  } else if (filters.sortBy === 'power_desc') {
    params.set('sort', 'tdpW');
    params.set('desc', 'true');
  }
  return params.toString();
}

export function isValidComponentDto(item: unknown): item is ComponentDto {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const obj = item as Record<string, unknown>;
  if (
    typeof obj.id !== 'string' ||
    typeof obj.name !== 'string' ||
    typeof obj.category !== 'string' ||
    !VALID_CATEGORIES.has(obj.category) ||
    typeof obj.specs !== 'object' ||
    obj.specs === null ||
    Array.isArray(obj.specs) ||
    typeof obj.offer !== 'object' ||
    obj.offer === null ||
    Array.isArray(obj.offer)
  ) {
    return false;
  }

  const offer = obj.offer as Record<string, unknown>;
  const validPrice =
    offer.priceUah === null ||
    (typeof offer.priceUah === 'number' && Number.isFinite(offer.priceUah) && offer.priceUah >= 0);
  const validFreshness = typeof offer.freshness === 'string' && VALID_FRESHNESS.has(offer.freshness);
  return validPrice && validFreshness;
}

/**
 * Validates Claude PR #6 `CompatibilityReport`:
 * `{ overall, complete, missingCategories, results[{ruleId, status, message, affectedIds, evidence}], unverifiedComponentIds, verifiedCompatible }`
 */
export function parseClaudeCompatibilityReport(
  payload: unknown,
  slots: BuildSlots,
  catalog: ComponentDto[],
): BuildValidationDto | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const obj = payload as Record<string, unknown>;
  if (
    typeof obj.overall !== 'string' ||
    !VALID_SEVERITIES.has(obj.overall) ||
    typeof obj.complete !== 'boolean' ||
    typeof obj.verifiedCompatible !== 'boolean' ||
    !Array.isArray(obj.missingCategories) ||
    !Array.isArray(obj.results) ||
    !Array.isArray(obj.unverifiedComponentIds)
  ) {
    return null;
  }

  const missingCategories: ComponentCategory[] = [];
  for (const cat of obj.missingCategories) {
    if (typeof cat !== 'string' || !VALID_CATEGORIES.has(cat)) return null;
    missingCategories.push(cat as ComponentCategory);
  }

  const unverifiedComponentIds: string[] = [];
  for (const id of obj.unverifiedComponentIds) {
    if (typeof id !== 'string') return null;
    unverifiedComponentIds.push(id);
  }

  const idToSlot = new Map<string, ComponentCategory>();
  for (const cat of CATEGORY_ORDER) {
    const id = slots[cat];
    if (id) idToSlot.set(id, cat);
  }

  const issues: DiagnosticIssueDto[] = [];
  for (const rawRule of obj.results) {
    if (!rawRule || typeof rawRule !== 'object' || Array.isArray(rawRule)) return null;
    const r = rawRule as Record<string, unknown>;
    if (
      typeof r.ruleId !== 'string' ||
      typeof r.status !== 'string' ||
      !VALID_SEVERITIES.has(r.status) ||
      typeof r.message !== 'string' ||
      !Array.isArray(r.affectedIds)
    ) {
      return null;
    }
    const affectedIds = r.affectedIds.filter((x): x is string => typeof x === 'string');
    const affectedSlots = Array.from(
      new Set(
        affectedIds
          .map((id) => idToSlot.get(id))
          .filter((c): c is ComponentCategory => c !== undefined),
      ),
    );
    issues.push({
      ruleId: r.ruleId,
      severity: r.status as RuleSeverity,
      affectedSlots,
      affectedIds,
      titleUk: r.message,
      explanationUk: r.message,
      source: 'JAVA_API',
    });
  }

  const previewMeta = evaluateDemoFixturePreview(slots, catalog);
  return {
    overallStatus: obj.overall as RuleSeverity,
    complete: obj.complete,
    missingCategories,
    verifiedCompatible: obj.verifiedCompatible,
    unverifiedComponentIds,
    estimatedPowerW: previewMeta.estimatedPowerW,
    recommendedPsuW: previewMeta.recommendedPsuW,
    totalPriceUah: previewMeta.totalPriceUah,
    missingPriceCount: previewMeta.missingPriceCount,
    issues,
    authority: 'JAVA_API',
    evaluatedAt: new Date().toISOString(),
  };
}

export async function resolveApiBaseUrl(): Promise<string> {
  if (typeof window !== 'undefined' && window.forgeBridge) {
    try {
      const fromBridge = await window.forgeBridge.getApiBaseUrl();
      if (fromBridge) return normalizeApiBaseUrl(fromBridge);
    } catch {
      // Fallback
    }
  }
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_FORGE_API_URL;
  return normalizeApiBaseUrl(envUrl ?? 'http://127.0.0.1:18742/api/v1');
}

export async function resolveRemoteServerUrl(): Promise<string> {
  if (typeof window !== 'undefined' && window.forgeBridge?.getRemoteServerUrl) {
    try {
      const url = await window.forgeBridge.getRemoteServerUrl();
      if (url) return normalizeApiBaseUrl(url);
    } catch {
      // Fallback
    }
  }
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_FORGE_REMOTE_URL;
  return normalizeApiBaseUrl(envUrl ?? DEFAULT_REMOTE_SERVER_URL);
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

/**
 * Probes Claude's local desktop-api health (`GET /api/v1/health`) via Electron IPC proxy
 * (loopback + per-launch X-Forge-Token, no CORS).
 */
export async function probeLocalJavaCore(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.forgeBridge?.localApiRequest) {
    try {
      const res = await window.forgeBridge.localApiRequest({
        method: 'GET',
        path: '/api/v1/health',
      });
      if (!res.ok) return false;
      const data = JSON.parse(res.bodyText) as { status?: string; apiVersion?: unknown };
      return typeof data.status === 'string' && typeof data.apiVersion === 'number';
    } catch {
      return false;
    }
  }
  return false;
}

export async function probeServiceHealth(remoteOrigin?: string): Promise<ServiceHealthDto> {
  const targetRemote = remoteOrigin
    ? normalizeApiBaseUrl(remoteOrigin)
    : await resolveRemoteServerUrl();
  const [localOk, remote] = await Promise.all([
    probeLocalJavaCore(),
    probeRemoteServerHealth(targetRemote),
  ]);
  return buildCombinedHealth(localOk, remote, null);
}

export function startNonBlockingHealthMonitor(
  onUpdate: (health: ServiceHealthDto) => void,
): () => void {
  let stopped = false;
  let retryDelayMs = INITIAL_RETRY_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const tick = async () => {
    if (stopped) return;
    const health = await probeServiceHealth();
    if (stopped) return;

    if (health.retriesStopped) {
      onUpdate({ ...health, retryInSeconds: null });
      return;
    }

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

export async function loadCatalog(
  localJavaAvailable: boolean,
  externalSignal?: AbortSignal,
): Promise<ComponentDto[]> {
  if (localJavaAvailable && !externalSignal?.aborted && window.forgeBridge?.localApiRequest) {
    try {
      const res = await window.forgeBridge.localApiRequest({
        method: 'GET',
        path: '/api/v1/catalog/components?limit=500',
      });
      if (res.ok && !externalSignal?.aborted) {
        const raw: unknown = JSON.parse(res.bodyText);
        const list =
          raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
            ? (raw as { items: unknown[] }).items
            : null;
        if (list && list.length > 0 && list.every(isValidComponentDto)) {
          return list;
        }
      }
    } catch {
      // Non-blocking fallback to labeled demo fixtures
    }
  }
  return DEMO_CATALOG;
}

/**
 * Fetches authoritative compatibility from Claude PR #6 `GET /api/v1/builds/{id}/compatibility`
 * via Electron IPC proxy; falls back gracefully to labeled `DEMO_FIXTURE_PREVIEW` offline.
 */
export async function fetchBuildCompatibilityWithFallback(
  buildId: string,
  slots: BuildSlots,
  catalog: ComponentDto[],
  localJavaAvailable: boolean,
  externalSignal?: AbortSignal,
): Promise<BuildValidationDto> {
  if (localJavaAvailable && !externalSignal?.aborted && window.forgeBridge?.localApiRequest) {
    try {
      const safeId = encodeURIComponent(buildId);
      const res = await window.forgeBridge.localApiRequest({
        method: 'GET',
        path: `/api/v1/builds/${safeId}/compatibility`,
      });
      if (res.ok && !externalSignal?.aborted) {
        const raw: unknown = JSON.parse(res.bodyText);
        const mapped = parseClaudeCompatibilityReport(raw, slots, catalog);
        if (mapped) return mapped;
      }
    } catch {
      // Non-blocking fallback (FR12a)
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
    const remoteOrigin = await resolveRemoteServerUrl();
    const res = await fetch(`${remoteOrigin}/api/v1/assistant/chat`, {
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
