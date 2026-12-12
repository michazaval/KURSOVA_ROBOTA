import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createIsolatedE2EDirs,
  launchForgeElectron,
  resolveJavaApiJar,
  waitForForgeReady,
  type ForgeE2ESession,
} from './electronJavaHarness';

function findChildJavaPids(parentPid: number): number[] {
  try {
    const out = execFileSync('pgrep', ['-P', String(parentPid), 'java'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split(/\s+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
  } catch {
    return [];
  }
}

describe('FORGE Electron + Java E2E — Java Crash Recovery & Invalid Java Error Screen', () => {
  const activeSessions = new Set<ForgeE2ESession>();
  const dirCleanups: Array<() => void> = [];

  const trackSession = (session: ForgeE2ESession): ForgeE2ESession => {
    activeSessions.add(session);
    return session;
  };

  afterEach(async () => {
    for (const s of Array.from(activeSessions)) {
      activeSessions.delete(s);
      try {
        await s.close();
      } catch {
        // continue
      }
    }
    while (dirCleanups.length > 0) {
      try {
        dirCleanups.pop()!();
      } catch {
        // best effort
      }
    }
  });

  it('recovers automatically after killing the Java backend process and reloading the window', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-java-crash-');
    dirCleanups.push(env.cleanup);

    const session = trackSession(
      await launchForgeElectron({
        jarPath,
        dataDir: env.dataDir,
        userDataDir: env.userDataDir,
        downloadDir: env.downloadDir,
      }),
    );
    await waitForForgeReady(session);

    expect(session.pid).toBeDefined();
    const initialJavaPids = findChildJavaPids(session.pid!);
    expect(initialJavaPids.length).toBeGreaterThan(0);

    // Kill the real Java child process abruptly (SIGKILL)
    for (const pid of initialJavaPids) {
      process.kill(pid, 'SIGKILL');
    }
    await new Promise((r) => setTimeout(r, 400));

    // Reload the Electron window (simulating Ctrl+R after crash)
    await session.sendCdp('Page.reload', { ignoreCache: false });
    await waitForForgeReady(session);

    // Verify Electron respawned a fresh Java process and health is 200 UP
    const health = await session.evaluate<{ status: number; service: string }>(`(async () => {
      const r = await window.forgeBridge.apiRequest({ method: 'GET', path: '/api/v1/health' });
      const body = JSON.parse(r.body);
      return { status: r.status, service: body.service };
    })()`);
    expect(health.status).toBe(200);
    expect(health.service).toBe('forge-desktop-api');

    const respawnedJavaPids = findChildJavaPids(session.pid!);
    expect(respawnedJavaPids.length).toBeGreaterThan(0);
    expect(respawnedJavaPids[0]).not.toBe(initialJavaPids[0]);
  });

  it('shows actionable Ukrainian error screen with log path and retry button when FORGE_JAVA is invalid', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-java-missing-');
    dirCleanups.push(env.cleanup);

    const session = trackSession(
      await launchForgeElectron({
        jarPath,
        dataDir: env.dataDir,
        userDataDir: env.userDataDir,
        downloadDir: env.downloadDir,
        envOverrides: {
          FORGE_JAVA: '/nonexistent/forge-missing-java',
        },
      }),
    );

    const errorScreen = await session.waitFor<{
      text: string;
      hasRetry: boolean;
      hasCopyPath: boolean;
      hasLogPath: boolean;
      hasTokenLeak: boolean;
    }>(
      'API unavailable error screen rendered with log path and retry CTA',
      `(() => {
        const el = document.querySelector('[data-testid="forge-api-unavailable"]');
        if (!el) return null;
        const text = el.innerText || '';
        const buttons = Array.from(el.querySelectorAll('button'));
        return {
          text,
          hasRetry: buttons.some((b) => /Спробувати ще раз/i.test(b.textContent || '')),
          hasCopyPath: buttons.some((b) => /Копіювати шлях/i.test(b.textContent || '')),
          hasLogPath: text.includes('desktop-api.log'),
          hasTokenLeak: /FORGE_API_TOKEN|X-Forge-Token/i.test(text),
        };
      })()`,
      30_000,
    );

    expect(errorScreen.text).toContain('Локальний сервіс FORGE недоступний');
    expect(errorScreen.text).toContain('Чому немає каталогу');
    expect(errorScreen.hasLogPath).toBe(true);
    expect(errorScreen.hasRetry).toBe(true);
    expect(errorScreen.hasCopyPath).toBe(true);
    expect(errorScreen.hasTokenLeak).toBe(false);
  });
});
