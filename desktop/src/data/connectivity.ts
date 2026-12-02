import type { OfflineReason, ServiceHealthDto } from '../types/domain';

/**
 * PRD v1.1 Connectivity Validation (FR12a / FR12c / FR12b):
 * - Endpoint: GET https://<owner-host>/api/v1/health?_t=<ts>
 * - No redirects followed (`redirect: 'manual'`), 3s timeout, `Cache-Control: no-store`.
 * - ONLINE ONLY if HTTP 200, Content-Type media type is `application/json` (params ignored),
 *   and JSON parses strictly to:
 *   {"service":"forge-server","apiVersion":<int>,"status":"ok"|"degraded",
 *    "serverTime":"<ISO-8601>","services":{"market":"ok"|"down","assistant":"ok"|"down"}}
 * - `degraded` stays ONLINE (per-service state rendered inline).
 * - Unsupported `apiVersion` -> OFFLINE with reason `incompatible` & retries STOP until restart.
 * - `serverTime` drift > 5 min logs `clock_skew` without changing ONLINE state.
 */

export const SUPPORTED_REMOTE_API_VERSION = 1;
export const DEFAULT_REMOTE_SERVER_URL = 'https://api.zalupagriz.dev';
export const REMOTE_HEALTH_TIMEOUT_MS = 3000;
export const CLOCK_SKEW_THRESHOLD_MS = 5 * 60 * 1000;

export interface ParsedRemoteHealthResult {
  networkMode: 'ONLINE' | 'OFFLINE';
  offlineReason: OfflineReason;
  remoteStatus: 'ok' | 'degraded' | null;
  marketService: 'ok' | 'down' | 'unavailable';
  copilotService: 'ok' | 'down' | 'unavailable';
  clockSkewDetected: boolean;
  retriesStopped: boolean;
  detailUk: string;
}

export function extractMediaType(contentTypeHeader: string | null): string {
  if (!contentTypeHeader) return '';
  return contentTypeHeader.split(';')[0]?.trim().toLowerCase() ?? '';
}

export function validateRemoteHealthResponse(
  httpStatus: number,
  contentTypeHeader: string | null,
  bodyText: string,
  options?: { isOpaqueRedirect?: boolean; localNowMs?: number },
): ParsedRemoteHealthResult {
  const invalid = (detailUk: string): ParsedRemoteHealthResult => ({
    networkMode: 'OFFLINE',
    offlineReason: 'invalid_response',
    remoteStatus: null,
    marketService: 'unavailable',
    copilotService: 'unavailable',
    clockSkewDetected: false,
    retriesStopped: false,
    detailUk,
  });

  if (options?.isOpaqueRedirect || (httpStatus >= 300 && httpStatus < 400)) {
    return invalid('OFFLINE (invalid_response): сервер повернув редирект 3xx (редиректи заборонено FR12).');
  }

  if (httpStatus === 429) {
    return invalid('OFFLINE (invalid_response): перевищено ліміт запитів (HTTP 429).');
  }

  if (httpStatus !== 200) {
    return invalid(`OFFLINE (invalid_response): очікувався HTTP 200, отримано HTTP ${httpStatus}.`);
  }

  if (extractMediaType(contentTypeHeader) !== 'application/json') {
    return invalid(
      'OFFLINE (invalid_response): відповідь не є application/json (можлива сторінка помилки або challenge Cloudflare).',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return invalid('OFFLINE (invalid_response): некоректний JSON у відповіді /api/v1/health.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return invalid('OFFLINE (invalid_response): тіло /api/v1/health не є JSON-об’єктом.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.service !== 'forge-server') {
    return invalid('OFFLINE (invalid_response): отримано сторонній сервіс замість forge-server.');
  }

  if (typeof obj.apiVersion !== 'number' || !Number.isInteger(obj.apiVersion)) {
    return invalid('OFFLINE (invalid_response): відсутнє або неціле поле apiVersion.');
  }

  if (obj.apiVersion !== SUPPORTED_REMOTE_API_VERSION) {
    return {
      networkMode: 'OFFLINE',
      offlineReason: 'incompatible',
      remoteStatus: null,
      marketService: 'unavailable',
      copilotService: 'unavailable',
      clockSkewDetected: false,
      retriesStopped: true,
      detailUk: `OFFLINE (incompatible): сервер використовує apiVersion=${obj.apiVersion} (потрібно оновити застосунок FORGE).`,
    };
  }

  const status = obj.status;
  if (status !== 'ok' && status !== 'degraded') {
    return invalid('OFFLINE (invalid_response): некоректне значення поля status.');
  }

  const serverTimeStr = obj.serverTime;
  const isoPrefix = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
  const serverTimeMs =
    typeof serverTimeStr === 'string' && isoPrefix.test(serverTimeStr)
      ? Date.parse(serverTimeStr)
      : Number.NaN;
  if (Number.isNaN(serverTimeMs)) {
    return invalid('OFFLINE (invalid_response): некоректний ISO-8601 serverTime.');
  }

  const services = obj.services;
  if (!services || typeof services !== 'object' || Array.isArray(services)) {
    return invalid('OFFLINE (invalid_response): відсутній блок services.');
  }
  const svcObj = services as Record<string, unknown>;
  const market = svcObj.market;
  const assistant = svcObj.assistant;
  if (
    (market !== 'ok' && market !== 'down') ||
    (assistant !== 'ok' && assistant !== 'down')
  ) {
    return invalid('OFFLINE (invalid_response): некоректні статуси у блоці services.');
  }

  // PRD v1.1: status is "ok" ONLY when every service is "ok", otherwise "degraded"
  const allOk = market === 'ok' && assistant === 'ok';
  if ((status === 'ok' && !allOk) || (status === 'degraded' && allOk)) {
    return invalid('OFFLINE (invalid_response): суперечливий status відносно стану services.');
  }

  const localNow = options?.localNowMs ?? Date.now();
  const clockSkewDetected = Math.abs(serverTimeMs - localNow) > CLOCK_SKEW_THRESHOLD_MS;

  return {
    networkMode: 'ONLINE',
    offlineReason: null,
    remoteStatus: status,
    marketService: market,
    copilotService: assistant,
    clockSkewDetected,
    retriesStopped: false,
    detailUk:
      status === 'ok'
        ? 'ONLINE: підключено до forge-server (маркет та Copilot доступні).'
        : 'ONLINE (degraded): сервер доступний, але частина сервісів тимчасово не працює.',
  };
}

export async function probeRemoteServerHealth(
  remoteOrigin: string,
  localNowMs?: number,
): Promise<ParsedRemoteHealthResult> {
  // Prefer Electron main-process probe when available (avoids renderer CORS blocks and exposes exact 502/3xx/429 status)
  if (typeof window !== 'undefined' && window.forgeBridge?.probeRemoteHealth) {
    try {
      const proxied = await window.forgeBridge.probeRemoteHealth();
      if (!proxied.reachable) {
        return {
          networkMode: 'OFFLINE',
          offlineReason: 'unreachable',
          remoteStatus: null,
          marketService: 'unavailable',
          copilotService: 'unavailable',
          clockSkewDetected: false,
          retriesStopped: false,
          detailUk:
            'OFFLINE (unreachable): віддалений сервер недоступний — локальне редагування збірки та 3D працюють автономно.',
        };
      }
      const validated = validateRemoteHealthResponse(
        proxied.status,
        proxied.contentType,
        proxied.bodyText,
        { isOpaqueRedirect: proxied.isRedirect, localNowMs },
      );
      if (validated.clockSkewDetected) {
        console.warn('[FORGE] clock_skew detected between local clock and forge-server serverTime');
      }
      return validated;
    } catch {
      return {
        networkMode: 'OFFLINE',
        offlineReason: 'unreachable',
        remoteStatus: null,
        marketService: 'unavailable',
        copilotService: 'unavailable',
        clockSkewDetected: false,
        retriesStopped: false,
        detailUk:
          'OFFLINE (unreachable): віддалений сервер недоступний — локальне редагування збірки та 3D працюють автономно.',
      };
    }
  }

  const cleanOrigin = remoteOrigin.trim().replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REMOTE_HEALTH_TIMEOUT_MS);

  try {
    const cacheBuster = Date.now();
    const res = await fetch(`${cleanOrigin}/api/v1/health?_t=${cacheBuster}`, {
      method: 'GET',
      redirect: 'manual',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    const isOpaqueRedirect = res.type === 'opaqueredirect';
    const bodyText = isOpaqueRedirect ? '' : await res.text();
    const validated = validateRemoteHealthResponse(
      res.status,
      res.headers.get('content-type'),
      bodyText,
      { isOpaqueRedirect, localNowMs },
    );

    if (validated.clockSkewDetected) {
      console.warn('[FORGE] clock_skew detected between local clock and forge-server serverTime');
    }
    return validated;
  } catch {
    return {
      networkMode: 'OFFLINE',
      offlineReason: 'unreachable',
      remoteStatus: null,
      marketService: 'unavailable',
      copilotService: 'unavailable',
      clockSkewDetected: false,
      retriesStopped: false,
      detailUk:
        'OFFLINE (unreachable): віддалений сервер недоступний — локальне редагування збірки та 3D працюють автономно.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function buildCombinedHealth(
  localJavaAvailable: boolean,
  remote: ParsedRemoteHealthResult,
  retryInSeconds: number | null,
): ServiceHealthDto {
  return {
    networkMode: remote.networkMode,
    offlineReason: remote.offlineReason,
    remoteStatus: remote.remoteStatus,
    localJavaAvailable,
    marketService: remote.marketService,
    copilotService: remote.copilotService,
    clockSkewDetected: remote.clockSkewDetected,
    retriesStopped: remote.retriesStopped,
    lastCheckedAt: new Date().toISOString(),
    retryInSeconds: remote.retriesStopped ? null : retryInSeconds,
    detailUk: remote.detailUk,
  };
}
