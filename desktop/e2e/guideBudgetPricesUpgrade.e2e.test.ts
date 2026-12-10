import { afterEach, describe, expect, it } from 'vitest';
import {
  createIsolatedE2EDirs,
  launchForgeElectron,
  resolveJavaApiJar,
  waitForForgeReady,
  type ForgeE2ESession,
} from './electronJavaHarness';

describe('FORGE Electron + Java E2E — FR08 Guide, FR09 Budget, FR10 CSV Prices & FR14 Upgrades', () => {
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

  it('FR08 & FR09: beginner guide end-to-end, glossary search, both modes, feasible budget, and "no solution" budget state', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-fr08-fr09-');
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

    // 1. Switch Expert -> Beginner mode (opens Guide automatically)
    await session.evaluate(`document.querySelector('button[aria-label="Перемкнути режим Новачок / Експерт"]')?.click()`);
    await session.waitFor(
      'Beginner mode active and Guide open',
      `Boolean(document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]') && document.getElementById('forge-guide-budget'))`,
    );

    const setBudget = (val: string) => `(() => {
      const input = document.getElementById('forge-guide-budget');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(val)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`;

    const clickFirstRecommend = `(() => {
      const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
      const btn = Array.from(guide.querySelectorAll('button')).find((b) =>
        /Підібрати в 3D/i.test(b.textContent || ''),
      );
      if (!btn) throw new Error('Recommend button missing');
      btn.click();
    })()`;

    // 2. FR09 "No solution" case: unrealistically low budget (5000 UAH) -> honest Ukrainian explanation
    await session.evaluate(setBudget('5000'));
    await session.evaluate(clickFirstRecommend);

    const noSolutionText = await session.waitFor<string>(
      'Honest "no solution" explanation displayed for 5000 UAH budget',
      `(() => {
        const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
        const text = guide?.innerText || '';
        return /не вдалося|бюджет|замалий|мінімальн|недостатн|не знайдено|перевищує/i.test(text) && !/Підібрано ·/i.test(text)
          ? text
          : null;
      })()`,
    );
    expect(noSolutionText).toMatch(/бюджет|не вдалося|мінімальн|недостатн|не знайдено|перевищує/i);

    // 3. FR09 Feasible budget (190000 UAH) -> compatible recommendation applied
    await session.evaluate(setBudget('190000'));
    await session.evaluate(clickFirstRecommend);

    await session.waitFor(
      'Feasible 190000 UAH recommendation applied',
      `/Підібрано ·/i.test(document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]')?.innerText || '')`,
    );

    // 4. FR08 Step-by-step tab ("Крок за кроком")
    await session.evaluate(`(() => {
      const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
      const tab = Array.from(guide.querySelectorAll('button')).find((b) =>
        /Крок за кроком/i.test(b.textContent || ''),
      );
      if (!tab) throw new Error('Step-by-step tab missing');
      tab.click();
    })()`);

    const stepText = await session.waitFor<string>(
      'Step-by-step guide loaded from Java /api/v1/guides',
      `(() => {
        const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
        const text = guide?.innerText || '';
        return /Прогрес збірки|Крок 1/i.test(text) ? text : null;
      })()`,
    );
    expect(stepText).toMatch(/Прогрес збірки|Крок 1/i);

    // 5. FR08 Glossary tab ("Глосарій") + search term
    await session.evaluate(`(() => {
      const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
      const tab = Array.from(guide.querySelectorAll('button')).find((b) =>
        /Глосарій/i.test(b.textContent || ''),
      );
      if (!tab) throw new Error('Glossary tab missing');
      tab.click();
    })()`);

    const glossaryVisible = await session.waitFor<boolean>(
      'Glossary search input and terms rendered',
      `(() => {
        const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
        if (!guide) return false;
        const search = guide.querySelector('input[type="search"], input[type="text"]');
        return Boolean(search) && /TDP|сокет|PCIe|VRAM|DDR/i.test(guide.innerText || '');
      })()`,
    );
    expect(glossaryVisible).toBe(true);

    // Search "TDP" in glossary
    await session.evaluate(`(() => {
      const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
      const search = guide.querySelector('input[type="search"], input[type="text"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(search, 'TDP');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);

    const tdpMatch = await session.waitFor<boolean>(
      'Glossary filters to TDP entry',
      `/TDP/i.test(document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]')?.innerText || '')`,
    );
    expect(tdpMatch).toBe(true);

    // 6. Switch back Beginner -> Expert mode
    await session.evaluate(`document.querySelector('button[aria-label="Перемкнути режим Новачок / Експерт"]')?.click()`);
    const expertRestored = await session.waitFor<boolean>(
      'Switched back to Expert mode and guide closed',
      `Boolean(document.querySelector('button[aria-label="Перемкнути режим Новачок / Експерт"]')?.textContent?.includes('Експерт')) && !document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]')`,
    );
    expect(expertRestored).toBe(true);
  });

  it('FR10 & FR14: imports valid & malformed CSV prices atomically, and runs Upgrade advisor with limit, without limit, and empty state', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-fr10-fr14-');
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

    // Read a real installed CPU component ID from current build so CSV updates a live build item
    const installedCpuId = await session.evaluate<string>(`(() => {
      const doc = JSON.parse(window.localStorage.getItem('forge.build.v1') || 'null');
      const cpu = doc?.build?.entries?.find((e) => e.category === 'CPU');
      if (!cpu?.componentId) throw new Error('No installed CPU in starter build');
      return cpu.componentId;
    })()`);

    // Switch to Workspace to test CSV import and error banner clearly
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('nav[aria-label="Режим інтерфейсу"] button'))
        .find((b) => /Робоча область/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await session.waitFor('Workspace mounted', `Boolean(document.querySelector('input[aria-label="Імпорт CSV-файлу локальних цін"]'))`);

    // 1. FR10 Valid CSV import (cheaper than existing starter price so it becomes the active best offer)
    const validCsv = [
      'componentId;priceUah;seller;url;observedAt',
      `${installedCpuId};5432;E2E-Shop;https://example.com/cpu;2026-12-09`,
    ].join('\n');

    await session.evaluate(`(() => {
      const input = document.querySelector('input[aria-label="Імпорт CSV-файлу локальних цін"]');
      const file = new File([${JSON.stringify(validCsv)}], 'prices-valid.csv', { type: 'text/csv' });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);

    // Verify imported price (5 432 ₴) applied to CPU category
    await session.evaluate(`(() => {
      const cpuCat = Array.from(document.querySelectorAll('aside[aria-label="Категорії та фільтри каталогу"] button'))
        .find((b) => /^Процесор/i.test((b.textContent || '').trim()));
      if (cpuCat) cpuCat.click();
    })()`);

    const validApplied = await session.waitFor<boolean>(
      'Valid CSV price 5 432 ₴ reflected in catalog',
      `(() => {
        const text = document.querySelector('[role="region"][aria-label="Каталог компонентів"]')?.innerText || '';
        return text.includes('5 432') || text.includes('5\u00a0432') || text.includes('E2E-Shop');
      })()`,
    );
    expect(validApplied).toBe(true);

    // 2. FR10 Malformed CSV (bad rows) -> persistent error banner & prior valid prices preserved!
    const badCsv = [
      'componentId;priceUah;seller;url;observedAt',
      `${installedCpuId};-500;BadShop;http://bad;not-a-date`,
    ].join('\n');

    await session.evaluate(`(() => {
      const input = document.querySelector('input[aria-label="Імпорт CSV-файлу локальних цін"]');
      const file = new File([${JSON.stringify(badCsv)}], 'prices-bad.csv', { type: 'text/csv' });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);

    const csvErrorText = await session.waitFor<string>(
      'Malformed CSV shows Ukrainian error guidance without damaging prior prices',
      `(() => {
        const closeErr = document.querySelector('button[aria-label="Закрити помилку імпорту CSV"]');
        if (!closeErr) return null;
        const banner = closeErr.closest('[role="alert"]') || closeErr.parentElement;
        return banner?.innerText || 'error';
      })()`,
    );
    expect(csvErrorText).toMatch(/Попередні ціни збережено|рядок|помилк|цін/i);

    // Prior valid price must still be intact
    const priorIntact = await session.evaluate<boolean>(
      `(() => {
        const text = document.querySelector('[role="region"][aria-label="Каталог компонентів"]')?.innerText || '';
        return text.includes('5 432') || text.includes('5\u00a0432') || text.includes('E2E-Shop');
      })()`,
    );
    expect(priorIntact).toBe(true);

    // 3. FR14 Upgrades tab: without limit -> proposals or honest explanation; with tiny limit (100 UAH) -> empty state
    await session.evaluate(`(() => {
      const upgTab = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.trim() === 'Апгрейд',
      );
      if (!upgTab) throw new Error('Upgrade tab button missing');
      upgTab.click();
    })()`);

    await session.waitFor(
      'Upgrade panel mounted with action button',
      `Array.from(document.querySelectorAll('button')).some((b) => /Знайти апгрейди/i.test(b.textContent || ''))`,
    );

    // Run without budget limit
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        /Знайти апгрейди/i.test(b.textContent || ''),
      );
      btn.click();
    })()`);

    const unlimitedResult = await session.waitFor<string>(
      'Upgrade advisor returned proposals or honest status without limit',
      `(() => {
        const sec = document.querySelector('section[aria-label="Пропозиції апгрейду"]') || document.body;
        const text = sec.innerText || '';
        if (/Пошук апгрейдів|Аналіз/i.test(text)) return null;
        return /Застосувати|не знайдено|ліміт|оптимальн|варіант/i.test(text) ? text : null;
      })()`,
    );
    expect(unlimitedResult).toMatch(/Застосувати|не знайдено|ліміт|оптимальн|варіант/i);

    // Now set a tiny limit (100 UAH) -> honest empty-result explanation
    await session.evaluate(`(() => {
      const input = Array.from(document.querySelectorAll('input')).find((i) =>
        /25000|ліміт|порожньо/i.test(i.getAttribute('placeholder') || i.getAttribute('aria-label') || ''),
      );
      if (!input) throw new Error('Upgrade budget limit input missing');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, '100');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        /Знайти апгрейди/i.test(b.textContent || ''),
      );
      btn.click();
    })()`);

    const tinyLimitResult = await session.waitFor<string>(
      'Upgrade advisor with 100 UAH limit returns honest empty/limit explanation',
      `(() => {
        const sec = document.querySelector('section[aria-label="Пропозиції апгрейду"]') || document.body;
        const text = sec.innerText || '';
        if (/Пошук апгрейдів|Аналіз/i.test(text)) return null;
        return /ліміт|не знайдено|Збільште|немає/i.test(text) ? text : null;
      })()`,
    );
    expect(tinyLimitResult).toMatch(/ліміт|не знайдено|Збільште|немає/i);
  });
});
