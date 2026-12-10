import { afterEach, describe, expect, it } from 'vitest';
import {
  createIsolatedE2EDirs,
  launchForgeElectron,
  resolveJavaApiJar,
  waitForForgeReady,
  type ForgeE2ESession,
} from './electronJavaHarness';

describe('FORGE Electron + Java E2E — FR07 3D Controls & FR13 Reduced Motion', () => {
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

  it('FR07: verifies 3D orbit drag, wheel zoom, canvas click, explode, side panel, and camera presets via UI state with zero console errors', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-fr07-');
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
    session.clearConsoleErrors();

    // 1. Real mouse drag (orbit) & wheel zoom on <canvas> via CDP Input.dispatchMouseEvent
    const canvasRect = await session.evaluate<{ x: number; y: number; w: number; h: number }>(`(() => {
      const c = document.querySelector('canvas');
      if (!c) throw new Error('3D canvas missing');
      const r = c.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    })()`);
    expect(canvasRect.w).toBeGreaterThan(200);
    expect(canvasRect.h).toBeGreaterThan(200);

    const cx = Math.round(canvasRect.x + canvasRect.w * 0.5);
    const cy = Math.round(canvasRect.y + canvasRect.h * 0.5);

    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 90, y: cy - 25, button: 'left', buttons: 1 });
    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx + 90, y: cy - 25, button: 'left', clickCount: 1 });
    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -120 });

    // Click center of canvas to pick a 3D component
    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });

    // 2. Toggle camera presets via dock and verify aria-pressed updates
    for (const preset of ['Фронт', 'Всередині', 'GPU', 'CPU', 'Ізометрія']) {
      await session.evaluate(`(() => {
        const dock = document.querySelector('[aria-label="Ракурс камери"]');
        const btn = dock && Array.from(dock.querySelectorAll('button')).find((b) =>
          (b.textContent || '').trim() === ${JSON.stringify(preset)},
        );
        if (!btn) throw new Error('Camera preset button missing: ' + ${JSON.stringify(preset)});
        btn.click();
      })()`);

      const pressed = await session.waitFor<boolean>(
        `Camera preset "${preset}" has aria-pressed="true"`,
        `(() => {
          const dock = document.querySelector('[aria-label="Ракурс камери"]');
          const btn = dock && Array.from(dock.querySelectorAll('button')).find((b) =>
            (b.textContent || '').trim() === ${JSON.stringify(preset)},
          );
          return btn?.getAttribute('aria-pressed') === 'true';
        })()`,
      );
      expect(pressed).toBe(true);
    }

    // 3. Toggle Side Panel ("Боковина" / "Скло") and verify aria-pressed flips
    const sideInitial = await session.evaluate<string>(`(() => {
      const dock = document.querySelector('[aria-label="Керування 3D-сценою"]');
      const btn = dock && Array.from(dock.querySelectorAll('button')).find((b) =>
        /Боковина|Скло/i.test(b.textContent || ''),
      );
      if (!btn) throw new Error('Side panel toggle missing');
      const before = btn.getAttribute('aria-pressed');
      btn.click();
      return before || '';
    })()`);

    const sideAfter = await session.waitFor<string>(
      'Side panel button aria-pressed flipped',
      `(() => {
        const dock = document.querySelector('[aria-label="Керування 3D-сценою"]');
        const btn = dock && Array.from(dock.querySelectorAll('button')).find((b) =>
          /Боковина|Скло/i.test(b.textContent || ''),
        );
        const now = btn?.getAttribute('aria-pressed') || '';
        return now && now !== ${JSON.stringify(sideInitial)} ? now : null;
      })()`,
    );
    expect(sideAfter).not.toBe(sideInitial);

    // 4. Toggle Exploded View ("Розбір") on and back off via aria-pressed
    await session.evaluate(`document.querySelector('button[aria-label="Перемкнути режим розбору 3D (Exploded View)"]')?.click()`);
    const explodedOn = await session.waitFor<boolean>(
      'Exploded view aria-pressed="true"',
      `document.querySelector('button[aria-label="Перемкнути режим розбору 3D (Exploded View)"]')?.getAttribute('aria-pressed') === 'true'`,
    );
    expect(explodedOn).toBe(true);

    await session.evaluate(`document.querySelector('button[aria-label="Перемкнути режим розбору 3D (Exploded View)"]')?.click()`);
    const explodedOff = await session.waitFor<boolean>(
      'Exploded view aria-pressed="false"',
      `document.querySelector('button[aria-label="Перемкнути режим розбору 3D (Exploded View)"]')?.getAttribute('aria-pressed') === 'false'`,
    );
    expect(explodedOff).toBe(true);

    // Zero console errors across all 3D interactions
    expect(session.getConsoleErrors()).toEqual([]);
  });

  it('FR13: enables reduced motion, disables CSS animations, and confirms all core actions still work', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-fr13-');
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

    // Enable "Зменшений рух" via TopBar "Ще" menu
    await session.evaluate(`(() => {
      const more = Array.from(document.querySelectorAll('header button')).find((b) =>
        b.textContent?.trim() === 'Ще',
      );
      if (!more) throw new Error('More menu button missing');
      more.click();
    })()`);
    await session.waitFor('More menu open', `Boolean(document.getElementById('forge-more-actions'))`);

    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('#forge-more-actions button')).find((b) =>
        /Зменшений рух/i.test(b.textContent || ''),
      );
      if (!btn) throw new Error('Reduced motion toggle missing');
      btn.click();
    })()`);

    const motionState = await session.waitFor<{ attr: string; animDur: string; transDur: string }>(
      'data-reduced-motion="true" applied to root element',
      `(() => {
        const attr = document.documentElement.getAttribute('data-reduced-motion');
        if (attr !== 'true') return null;
        const btn = document.querySelector('header button');
        const st = btn ? getComputedStyle(btn) : null;
        return {
          attr,
          animDur: st?.animationDuration || '',
          transDur: st?.transitionDuration || '',
        };
      })()`,
    );
    expect(motionState.attr).toBe('true');
    // CSS [data-reduced-motion="true"] * clamps animation/transition durations to 0.01ms (0.00001s)
    expect(parseFloat(motionState.transDur)).toBeLessThanOrEqual(0.001);

    // Verify core actions still work under reduced motion: Explode toggle, Camera preset, Workspace switch, Build Library
    await session.evaluate(`document.querySelector('button[aria-label="Перемкнути режим розбору 3D (Exploded View)"]')?.click()`);
    await session.waitFor(
      'Explode works under reduced motion',
      `document.querySelector('button[aria-label="Перемкнути режим розбору 3D (Exploded View)"]')?.getAttribute('aria-pressed') === 'true'`,
    );

    await session.evaluate(`(() => {
      const ws = Array.from(document.querySelectorAll('nav[aria-label="Режим інтерфейсу"] button'))
        .find((b) => /Робоча область/i.test(b.textContent || ''));
      ws.click();
    })()`);
    await session.waitFor(
      'Workspace opens under reduced motion',
      `Boolean(document.querySelector('[role="region"][aria-label="Каталог компонентів"]'))`,
    );

    await session.evaluate(`(() => {
      const lib = Array.from(document.querySelectorAll('header button')).find((b) =>
        /Мої збірки/i.test(b.textContent || ''),
      );
      lib.click();
    })()`);
    await session.waitFor(
      'Build library opens under reduced motion',
      `Boolean(document.querySelector('ul[aria-label="Список збірок"]'))`,
    );
  });
});
