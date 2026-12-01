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

export function isAllowedNavigationUrl(
  targetUrl: string,
  allowedFileUrl?: string,
  devServerUrl?: string,
): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol === 'file:' && allowedFileUrl) {
      const allowed = new URL(allowedFileUrl);
      return parsed.protocol === 'file:' && parsed.pathname === allowed.pathname;
    }
    if (devServerUrl) {
      const devOrigin = new URL(devServerUrl).origin;
      return parsed.origin === devOrigin;
    }
    return false;
  } catch {
    return false;
  }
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
