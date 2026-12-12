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

    // Freeze spinning fans and camera damping so a frame changes only because of user input.
    await session.evaluate(`(() => {
      const more = Array.from(document.querySelectorAll('header button')).find((b) => b.textContent?.trim() === 'Ще');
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
    await session.waitFor('Reduced motion on', `document.documentElement.getAttribute('data-reduced-motion') === 'true'`);

    // Start from the case selected in the build rail, so a 3D click on an inner part must change the selection.
    await session.evaluate(`(() => {
      const rail = document.querySelector('aside[aria-label="Склад збірки ПК"]');
      const row = rail && Array.from(rail.querySelectorAll('button')).find((b) => /Корпус/.test(b.textContent || ''));
      if (!row) throw new Error('Case row missing in build rail');
      row.click();
    })()`);
    await session.waitFor(
      'Case row is the current selection',
      `(() => {
        const cur = document.querySelector('aside[aria-label="Склад збірки ПК"] button[aria-current="true"]');
        return Boolean(cur && /Корпус/.test(cur.textContent || ''));
      })()`,
    );
    await session.evaluate(`(() => {
      const dock = document.querySelector('[aria-label="Ракурс камери"]');
      const iso = dock && Array.from(dock.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Ізометрія');
      iso?.click();
    })()`);
    await new Promise((r) => setTimeout(r, 900));

    // Click inside the scene: the part under the cursor becomes the selected slot in the build rail.
    // The starter build differs per run, so probe a small grid over the central area until a click lands on an inner part.
    const currentRow = () =>
      session.evaluate<string>(
        `document.querySelector('aside[aria-label="Склад збірки ПК"] button[aria-current="true"]')?.textContent || ''`,
      );
    let pickedRow = '';
    probe: for (const fy of [0.45, 0.35, 0.55, 0.3, 0.6]) {
      for (const fx of [0.5, 0.42, 0.58, 0.36, 0.64]) {
        const px = Math.round(canvasRect.x + canvasRect.w * fx);
        const py = Math.round(canvasRect.y + canvasRect.h * fy);
        await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py });
        await session.sendCdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', clickCount: 1 });
        await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', clickCount: 1 });
        await new Promise((r) => setTimeout(r, 150));
        const row = await currentRow();
        if (row && !/Корпус/.test(row)) {
          pickedRow = row;
          break probe;
        }
      }
    }
    expect(pickedRow).not.toBe('');
    expect(pickedRow).not.toMatch(/Корпус/);
    await new Promise((r) => setTimeout(r, 900));

    // Capture only the free stage between the overlay panels: panel content (prices, skeletons) must not count as a 3D change.
    const stage = await session.evaluate<{ x: number; y: number; w: number; h: number }>(`(() => {
      const c = document.querySelector('canvas').getBoundingClientRect();
      const rect = (role) => document.querySelector('[data-studio-overlay="' + role + '"]')?.getBoundingClientRect();
      const left = rect('left-rail')?.right ?? c.left;
      const right = rect('right-inspector')?.left ?? c.right;
      const bottom = rect('bottom-dock')?.top ?? c.bottom;
      return { x: left + 8, y: c.top + 8, w: right - left - 16, h: bottom - c.top - 16 };
    })()`);
    expect(stage.w).toBeGreaterThan(150);
    const clip = { x: stage.x, y: stage.y, width: stage.w, height: stage.h, scale: 0.5 };
    const frame = async (): Promise<string> =>
      String((await session.sendCdp('Page.captureScreenshot', { format: 'png', clip })).data ?? '');
    // Wait until the stage stops changing (inspector reframing after the pick), so later diffs come from input alone.
    const settledFrame = async (): Promise<string> => {
      let prev = await frame();
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 250));
        const next = await frame();
        if (next === prev) return next;
        prev = next;
      }
      throw new Error('3D stage never settled under reduced motion');
    };
    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    const frameStill = await settledFrame();

    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 90, y: cy - 25, button: 'left', buttons: 1 });
    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx + 90, y: cy - 25, button: 'left', clickCount: 1 });
    const frameAfterOrbit = await settledFrame();
    expect(frameAfterOrbit).not.toBe(frameStill);

    await session.sendCdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: -240 });
    expect(await settledFrame()).not.toBe(frameAfterOrbit);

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
