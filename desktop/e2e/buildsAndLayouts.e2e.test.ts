import { afterEach, describe, expect, it } from 'vitest';
import {
  createIsolatedE2EDirs,
  launchForgeElectron,
  resolveJavaApiJar,
  waitForForgeReady,
  type ForgeE2ESession,
} from './electronJavaHarness';

describe('FORGE Electron + Java E2E — FR04 Build Library & Corrupted JSON + FR06 Mode Switching', () => {
  const activeSessions = new Set<ForgeE2ESession>();
  const dirCleanups: Array<() => void> = [];

  const trackSession = (session: ForgeE2ESession): ForgeE2ESession => {
    activeSessions.add(session);
    return session;
  };

  const closeSession = async (session: ForgeE2ESession | null): Promise<void> => {
    if (!session) return;
    activeSessions.delete(session);
    await session.close();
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

  it('FR04: renames, duplicates, switches, deletes in "Мої збірки", rejects corrupted JSON safely, and persists across restart', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-fr04-');
    dirCleanups.push(env.cleanup);

    let session = trackSession(
      await launchForgeElectron({
        jarPath,
        dataDir: env.dataDir,
        userDataDir: env.userDataDir,
        downloadDir: env.downloadDir,
      }),
    );
    await waitForForgeReady(session);

    // 1. Rename current build and wait for Java sync
    const buildName = 'Робоча Збірка FR04';
    await session.evaluate(`(async () => {
      const input = document.querySelector('input[aria-label="Назва збірки"]');
      if (!input) throw new Error('Build name input missing');
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(buildName)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 100));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      input.blur();
    })()`);

    await session.waitFor(
      'Renamed build synced to Java /api/v1/builds',
      `(async () => {
        const r = await window.forgeBridge.apiRequest({ method: 'GET', path: '/api/v1/builds' });
        if (r.status !== 200) return false;
        const list = JSON.parse(r.body);
        return Array.isArray(list) && list.some((b) => b.name === ${JSON.stringify(buildName)});
      })()`,
    );

    const beforeCorruptEntries = await session.evaluate<string[]>(
      `JSON.parse(window.localStorage.getItem('forge.build.v1')).build.entries.map((e) => e.category + ':' + e.componentId + 'x' + e.quantity).sort()`,
    );

    // 2. Open "Мої збірки", duplicate build, switch between builds, and delete the duplicate
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('header button')).find((b) =>
        /Мої збірки/i.test(b.textContent || ''),
      );
      if (!btn) throw new Error('Build library button missing');
      btn.click();
    })()`);

    await session.waitFor(
      'Build library lists renamed build',
      `Boolean(document.querySelector('ul[aria-label="Список збірок"]')?.innerText.includes(${JSON.stringify(buildName)}))`,
    );

    // Duplicate the build
    await session.evaluate(`(() => {
      const list = document.querySelector('ul[aria-label="Список збірок"]');
      const dupBtn = Array.from(list.querySelectorAll('button')).find((b) =>
        /Дублювати/i.test(b.textContent || ''),
      );
      if (!dupBtn) throw new Error('Duplicate build button missing');
      dupBtn.click();
    })()`);

    const countAfterDup = await session.waitFor<number>(
      'Build list shows duplicated build (2+ items)',
      `(() => {
        const items = document.querySelectorAll('ul[aria-label="Список збірок"] > li');
        return items.length >= 2 ? items.length : 0;
      })()`,
    );
    expect(countAfterDup).toBeGreaterThanOrEqual(2);

    // Open the non-active build, then switch back and delete the copy
    await session.evaluate(`(() => {
      const items = Array.from(document.querySelectorAll('ul[aria-label="Список збірок"] > li'));
      const inactive = items.find((li) => !/Активна/i.test(li.innerText || ''));
      const openBtn = inactive && Array.from(inactive.querySelectorAll('button')).find((b) =>
        /Відкрити/i.test(b.textContent || ''),
      );
      if (!openBtn) throw new Error('Open inactive build button missing');
      openBtn.click();
    })()`);

    await session.waitFor('Library closed after opening duplicated build', `!document.querySelector('ul[aria-label="Список збірок"]')`);

    // Re-open library, switch back to original build, then delete the copy
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('header button')).find((b) =>
        /Мої збірки/i.test(b.textContent || ''),
      );
      btn.click();
    })()`);
    await session.waitFor('Build library re-opened', `document.querySelectorAll('ul[aria-label="Список збірок"] > li').length >= 2`);

    // Switch back to original exact name build
    await session.evaluate(`(() => {
      const items = Array.from(document.querySelectorAll('ul[aria-label="Список збірок"] > li'));
      const orig = items.find((li) => li.innerText.includes(${JSON.stringify(buildName)}) && !li.innerText.includes('копія') && !li.innerText.includes('Копія'));
      const openBtn = orig && Array.from(orig.querySelectorAll('button')).find((b) =>
        /Відкрити/i.test(b.textContent || '') && !b.disabled,
      );
      if (openBtn) openBtn.click();
    })()`);
    await session.waitFor(
      'Original build active again',
      `document.querySelector('input[aria-label="Назва збірки"]')?.value === ${JSON.stringify(buildName)}`,
    );

    // Re-open library and delete the inactive duplicate
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('header button')).find((b) =>
        /Мої збірки/i.test(b.textContent || ''),
      );
      btn.click();
    })()`);
    await session.waitFor('Library ready for delete', `document.querySelectorAll('ul[aria-label="Список збірок"] > li').length >= 2`);

    await session.evaluate(`(() => {
      const items = Array.from(document.querySelectorAll('ul[aria-label="Список збірок"] > li'));
      const inactive = items.find((li) => !/Активна/i.test(li.innerText || ''));
      const delBtn = inactive && Array.from(inactive.querySelectorAll('button')).find((b) =>
        /Видалити/i.test(b.textContent || ''),
      );
      if (!delBtn) throw new Error('Delete build button missing');
      delBtn.click();
    })()`);
    // Wait for inline confirmation button and click "Підтвердити видалення"
    await session.waitFor(
      'Delete confirmation button visible',
      `Array.from(document.querySelectorAll('button')).some((b) => /Підтвердити видалення/i.test(b.textContent || ''))`,
    );
    await session.evaluate(`(() => {
      const confirm = Array.from(document.querySelectorAll('button')).find((b) =>
        /Підтвердити видалення/i.test(b.textContent || ''),
      );
      if (!confirm) throw new Error('Confirm delete button missing');
      confirm.click();
    })()`);

    await session.waitFor(
      'Duplicated build deleted from list',
      `document.querySelectorAll('ul[aria-label="Список збірок"] > li').length === ${countAfterDup - 1}`,
    );

    // Close library
    await session.evaluate(`document.querySelector('button[aria-label="Закрити"]')?.click()`);
    await session.waitFor('Library closed', `!document.querySelector('ul[aria-label="Список збірок"]')`);

    // 3. Corrupted JSON import shows clear Ukrainian error and leaves current build untouched
    await session.evaluate(`(() => {
      const input = document.querySelector('input[aria-label="Вибір JSON-файлу збірки"]');
      if (!input) throw new Error('JSON import input missing');
      const badFile = new File(['{ broken json !!!'], 'broken-build.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(badFile);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);

    const corruptAlert = await session.waitFor<string>(
      'Ukrainian error alert displayed for corrupted JSON import',
      `(() => {
        const alerts = Array.from(document.querySelectorAll('[role="alert"]'));
        const hit = alerts.find((a) => /JSON|збірку не змінено|пошкоджен|формат/i.test(a.innerText || ''));
        return hit ? hit.innerText : null;
      })()`,
    );
    expect(corruptAlert).toMatch(/JSON|збірку не змінено|формат/i);

    const afterCorruptEntries = await session.evaluate<string[]>(
      `JSON.parse(window.localStorage.getItem('forge.build.v1')).build.entries.map((e) => e.category + ':' + e.componentId + 'x' + e.quantity).sort()`,
    );
    expect(afterCorruptEntries).toEqual(beforeCorruptEntries);

    // 4. Cold restart preserves build name, IDs, and quantities
    await closeSession(session);
    session = trackSession(
      await launchForgeElectron({
        jarPath,
        dataDir: env.dataDir,
        userDataDir: env.userDataDir,
        downloadDir: env.downloadDir,
      }),
    );
    await waitForForgeReady(session);

    const afterRestart = await session.waitFor<{ name: string; entries: string[] }>(
      'Build name and entries restored after restart',
      `(() => {
        const input = document.querySelector('input[aria-label="Назва збірки"]');
        const raw = window.localStorage.getItem('forge.build.v1');
        if (!input || !raw || input.value !== ${JSON.stringify(buildName)}) return null;
        const entries = JSON.parse(raw).build.entries.map((e) => e.category + ':' + e.componentId + 'x' + e.quantity).sort();
        return { name: input.value, entries };
      })()`,
    );
    expect(afterRestart.name).toBe(buildName);
    expect(afterRestart.entries).toEqual(beforeCorruptEntries);
  });

  it('FR06: repeated Studio <-> Workspace switching preserves active selections, search query, and filters', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-fr06-');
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

    const switchTo = (label: string) => `(() => {
      const btn = Array.from(document.querySelectorAll('nav[aria-label="Режим інтерфейсу"] button'))
        .find((b) => (b.textContent || '').trim() === ${JSON.stringify(label)});
      if (!btn) throw new Error('Layout button missing: ' + ${JSON.stringify(label)});
      btn.click();
    })()`;

    // Switch to Workspace, pick a GPU, set search query + compatibleOnly
    await session.evaluate(switchTo('Робоча область'));
    await session.waitFor('Workspace mounted', `Boolean(document.querySelector('input[aria-label="Текстовий пошук по каталогу"]'))`);

    const pickedGpuName = await session.evaluate<string>(`(() => {
      const card = document.querySelector('[role="region"][aria-label="Каталог компонентів"] article');
      if (!card) throw new Error('GPU card missing');
      const name = card.querySelector('h2')?.textContent?.trim() || '';
      const btn = Array.from(card.querySelectorAll('button')).find((b) => /У збірку/i.test(b.textContent || ''));
      if (btn) btn.click();
      return name;
    })()`);
    expect(pickedGpuName.length).toBeGreaterThan(0);

    await session.evaluate(`(() => {
      const search = document.querySelector('input[aria-label="Текстовий пошук по каталогу"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(search, 'RTX');
      search.dispatchEvent(new Event('input', { bubbles: true }));
      const cb = document.querySelector('input[aria-label="Приховати несумісні"]');
      if (cb && !cb.checked) cb.click();
    })()`);

    // Perform 3 full Studio <-> Workspace round-trips
    for (let i = 0; i < 3; i++) {
      await session.evaluate(switchTo('Студія'));
      await session.waitFor(
        `Studio mounted on round-trip ${i + 1}`,
        `Boolean(document.querySelector('aside[aria-label="Склад збірки ПК"]')?.innerText.includes(${JSON.stringify(pickedGpuName)}))`,
      );
      await session.evaluate(switchTo('Робоча область'));
      const wsState = await session.waitFor<{ query: string; compat: boolean; gpuSelected: boolean }>(
        `Workspace state preserved on round-trip ${i + 1}`,
        `(() => {
          const search = document.querySelector('input[aria-label="Текстовий пошук по каталогу"]');
          const cb = document.querySelector('input[aria-label="Приховати несумісні"]');
          if (!search || !cb) return null;
          const entries = JSON.parse(window.localStorage.getItem('forge.build.v1') || 'null')?.build?.entries || [];
          return {
            query: search.value,
            compat: cb.checked,
            gpuSelected: entries.some((e) => e.category === 'GPU'),
          };
        })()`,
      );
      expect(wsState.query).toBe('RTX');
      expect(wsState.compat).toBe(true);
      expect(wsState.gpuSelected).toBe(true);
    }
  });
});
