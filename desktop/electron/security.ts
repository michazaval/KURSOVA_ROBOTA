import { isAllowedApiPath } from './javaApi.js';

export const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:']);

export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)) return false;
    if (!parsed.hostname || parsed.hostname.trim().length === 0) return false;
    // Reject URLs carrying embedded credentials (NFR04)
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Restricts dev renderer URL override to local loopback HTTP origins only (unpackaged dev only).
 */
export function isAllowedLoopbackDevUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

export function isAllowedNavigationUrl(
  targetUrl: string,
  allowedFileUrl?: string,
  devServerUrl?: string,
): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol === 'file:' && allowedFileUrl) {
      const allowed = new URL(allowedFileUrl);
      // Compare both host (rejects UNC file://attacker/...) and exact pathname
      return (
        parsed.protocol === 'file:' &&
        parsed.host === allowed.host &&
        parsed.pathname === allowed.pathname
      );
    }
    if (devServerUrl && isAllowedLoopbackDevUrl(devServerUrl)) {
      const devOrigin = new URL(devServerUrl).origin;
      return parsed.origin === devOrigin;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Parses Claude's desktop-api stdout lifecycle lines (PR #6 CONTRACT.md):
 * - `FORGE_API_READY port=<n>`
 * - `FORGE_API_FAILED reason=<text>`
 */
export function parseJavaApiLifecycleLine(
  line: string,
): { event: 'READY'; port: number } | { event: 'FAILED'; reason: string } | null {
  const readyMatch = line.trim().match(/^FORGE_API_READY\s+port=(\d{1,5})$/);
  if (readyMatch) {
    const port = Number(readyMatch[1]);
    if (Number.isInteger(port) && port >= 1 && port <= 65535) {
      return { event: 'READY', port };
    }
  }
  const failMatch = line.trim().match(/^FORGE_API_FAILED\s+reason=(.+)$/);
  if (failMatch) {
    return { event: 'FAILED', reason: failMatch[1].trim() };
  }
  return null;
}

export function parseSafePort(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : fallback;
}

/**
 * Strict allowlist for offline PRD v1.2 local Java API routes.
 * Explicitly blocks `/api/v1/network*` (remote polling) and unknown/non-allowed paths.
 * Allows catalog read/write/import/export routes per FR02 (#36).
 */
export function isAllowedLocalApiPath(apiPath: string, method = 'GET'): boolean {
  if (!isAllowedApiPath(apiPath)) return false;
  const pathname = apiPath.split('?')[0];
  const m = method.toUpperCase();

  if (pathname === '/api/v1/health') return m === 'GET';
  if (pathname === '/api/v1/catalog/components') return m === 'GET' || m === 'POST';
  if (/^\/api\/v1\/catalog\/components\/(?!\.$)[^/;\s]+$/.test(pathname)) {
    return m === 'GET' || m === 'PUT' || m === 'DELETE';
  }
  if (pathname === '/api/v1/catalog/import') return m === 'POST';
  if (pathname === '/api/v1/catalog/export') return m === 'GET';
  if (pathname === '/api/v1/compatibility/check') return m === 'POST';
  if (pathname === '/api/v1/recommendations') return m === 'POST';
  if (
    pathname === '/api/v1/guides' ||
    /^\/api\/v1\/guides\/(?!\.$)[^/;\s]+$/.test(pathname) ||
    /^\/api\/v1\/guides\/(?!\.\/)[^/;\s]+\/progress$/.test(pathname)
  ) {
    return m === 'GET';
  }
  if (pathname === '/api/v1/glossary' || /^\/api\/v1\/glossary\/(?!\.$)[^/;\s]+$/.test(pathname)) {
    return m === 'GET';
  }
  if (pathname === '/api/v1/prices' || pathname.startsWith('/api/v1/prices/')) {
    if (pathname === '/api/v1/prices/import') return m === 'POST';
    return m === 'GET';
  }
  if (pathname === '/api/v1/builds') return m === 'GET' || m === 'POST';
  if (pathname === '/api/v1/builds/import' && m === 'POST') return true;
  const buildRoute = pathname.match(/^\/api\/v1\/builds\/[a-z0-9][a-z0-9-]{1,63}(?:\/(.*))?$/);
  if (buildRoute) {
    const operation = buildRoute[1];
    if (operation === undefined) return m === 'GET' || m === 'PATCH' || m === 'DELETE';
    if (['duplicate', 'items', 'upgrades'].includes(operation)) return m === 'POST';
    if (['budget', 'compatibility', 'export'].includes(operation)) return m === 'GET';
    if (/^(items|manual-prices)\/[a-z0-9][a-z0-9-]{1,63}$/.test(operation)) {
      return m === 'PUT' || m === 'DELETE';
    }
  }
  return false;
}

export function createSecureWebPreferences(preloadPath: string) {
  return {
    preload: preloadPath,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
  } as const;
}
