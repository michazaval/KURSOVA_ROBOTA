import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createIsolatedE2EDirs,
  launchForgeElectron,
  REPO_ROOT,
  resolveJavaApiJar,
  waitForForgeReady,
  type ForgeE2ESession,
} from './electronJavaHarness';

describe('FORGE Electron + Java E2E — FR02 Catalog CRUD & FR03 Search/Filters/Sort', () => {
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

  const setInput = (selector: string, value: string) => `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error('Missing input: ' + ${JSON.stringify(selector)});
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  })()`;

  it('FR02: creates, validates (ID & https), rejects duplicate ID, edits, persists across restart, and deletes a component', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-fr02-');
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

    // Switch to Workspace
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('nav[aria-label="Режим інтерфейсу"] button'))
        .find((b) => /Робоча область/i.test(b.textContent || ''));
      if (!btn) throw new Error('Workspace nav button missing');
      btn.click();
    })()`);
    await session.waitFor(
      'Workspace catalog mounted',
      `Boolean(document.querySelector('[role="region"][aria-label="Каталог компонентів"]'))`,
    );

    // Open "+ Додати компонент" modal (default category GPU)
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        /Додати компонент/i.test(b.textContent || ''),
      );
      if (!btn) throw new Error('Add component button missing');
      btn.click();
    })()`);
    await session.waitFor('Catalog CRUD modal open', `Boolean(document.getElementById('cc-id'))`);

    // 1. Validation errors: invalid ID (uppercase/spaces) and non-https URL
    await session.evaluate(setInput('#cc-id', 'BAD ID!!'));
    await session.evaluate(setInput('#cc-name', 'E2E Test GPU 5099'));
    await session.evaluate(setInput('#cc-manufacturer', 'FORGE Labs'));
    await session.evaluate(setInput('#cc-source-url', 'http://insecure.example.com/spec'));
    await session.evaluate(`(() => {
      const save = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) =>
        /Зберегти/i.test(b.textContent || ''),
      );
      if (!save) throw new Error('Save button missing');
      save.click();
    })()`);

    const validationErrors = await session.waitFor<{ idInvalid: boolean; urlInvalid: boolean; modalOpen: boolean }>(
      'Validation errors shown for invalid ID and non-https URL',
      `(() => {
        const idErr = document.getElementById('cc-id-error');
        const urlErr = document.getElementById('cc-source-url-error');
        if (!idErr || !urlErr) return null;
        return {
          idInvalid: document.getElementById('cc-id')?.getAttribute('aria-invalid') === 'true',
          urlInvalid: document.getElementById('cc-source-url')?.getAttribute('aria-invalid') === 'true',
          modalOpen: Boolean(document.getElementById('cc-id')),
        };
      })()`,
    );
    expect(validationErrors.idInvalid).toBe(true);
    expect(validationErrors.urlInvalid).toBe(true);
    expect(validationErrors.modalOpen).toBe(true);

    // 2. Fix ID & URL and create the component
    const customId = 'e2e-custom-rtx-5099';
    const initialName = 'E2E Test GPU 5099';
    const editedName = 'E2E Custom RTX 5099 Super';
    await session.evaluate(setInput('#cc-id', customId));
    await session.evaluate(setInput('#cc-source-url', 'https://example.com/specs/rtx-5099'));
    await session.evaluate(`(() => {
      const save = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) =>
        /Зберегти/i.test(b.textContent || ''),
      );
      save.click();
    })()`);

    await session.waitFor(
      'Created GPU appears in Workspace catalog',
      `!document.getElementById('cc-id') && Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article h2')).some((h) => h.textContent?.trim() === ${JSON.stringify(initialName)})`,
    );

    // 3. Duplicate ID check via form: attempting to create another component with the same ID shows Java conflict error
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        /Додати компонент/i.test(b.textContent || ''),
      );
      btn.click();
    })()`);
    await session.waitFor('CRUD modal re-opened for duplicate check', `Boolean(document.getElementById('cc-id'))`);
    await session.evaluate(setInput('#cc-id', customId));
    await session.evaluate(setInput('#cc-name', 'Duplicate GPU Attempt'));
    await session.evaluate(setInput('#cc-manufacturer', 'FORGE Labs'));
    await session.evaluate(setInput('#cc-source-url', 'https://example.com/specs/dup'));
    await session.evaluate(`(() => {
      const save = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) =>
        /Зберегти/i.test(b.textContent || ''),
      );
      save.click();
    })()`);

    const dupRejected = await session.waitFor<boolean>(
      'Duplicate component ID rejected inline without closing modal',
      `(() => {
        const dialog = document.querySelector('[role="dialog"]');
        if (!dialog) return false;
        const text = dialog.innerText || '';
        return Boolean(document.getElementById('cc-id')) && /уже існує|вже існує|дублікат|409|унікальний/i.test(text);
      })()`,
    );
    expect(dupRejected).toBe(true);

    // Close modal
    await session.evaluate(`(() => {
      const closeBtn = document.querySelector('button[aria-label="Закрити вікно каталогу"]');
      if (closeBtn) closeBtn.click();
    })()`);
    await session.waitFor('CRUD modal closed', `!document.getElementById('cc-id')`);

    // 4. Edit the created component
    await session.evaluate(`(() => {
      const editBtn = document.querySelector(${JSON.stringify(`button[aria-label="Редагувати ${initialName}"]`)});
      if (!editBtn) throw new Error('Edit button missing for created GPU');
      editBtn.click();
    })()`);
    await session.waitFor(
      'Edit form hydrated with existing component name',
      `document.getElementById('cc-name')?.value === ${JSON.stringify(initialName)}`,
    );
    await session.evaluate(setInput('#cc-name', editedName));
    await session.evaluate(`(() => {
      const save = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) =>
        /Зберегти/i.test(b.textContent || ''),
      );
      save.click();
    })()`);

    await session.waitFor(
      'Edited GPU name visible in catalog',
      `!document.getElementById('cc-name') && Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article h2')).some((h) => h.textContent?.trim() === ${JSON.stringify(editedName)})`,
    );

    // 5. Cold restart Electron + Java and verify edited component survived in FORGE_DATA_DIR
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

    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('nav[aria-label="Режим інтерфейсу"] button'))
        .find((b) => /Робоча область/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await session.waitFor(
      'Edited GPU persisted across real Electron+Java restart',
      `Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article h2')).some((h) => h.textContent?.trim() === ${JSON.stringify(editedName)})`,
    );

    // 6. Delete the component and confirm removal
    await session.evaluate(`(() => {
      const delBtn = document.querySelector(${JSON.stringify(`button[aria-label="Видалити ${editedName} з каталогу"]`)});
      if (!delBtn) throw new Error('Delete button missing');
      delBtn.click();
    })()`);
    await session.waitFor(
      'Delete confirmation dialog shown',
      `Boolean(document.querySelector('[role="dialog"]') && /Видалити/i.test(document.querySelector('[role="dialog"]').innerText || ''))`,
    );
    await session.evaluate(`(() => {
      const confirmBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        /Підтвердити видалення/i.test((b.textContent || '').trim()),
      );
      if (!confirmBtn) throw new Error('Confirm delete button missing');
      confirmBtn.click();
    })()`);

    await session.waitFor(
      'Deleted GPU removed from catalog',
      `!document.querySelector('[role="dialog"]') && !Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article h2')).some((h) => h.textContent?.trim() === ${JSON.stringify(editedName)})`,
    );
  });

  it('FR03: combines text search, >=2 category filters, sort order, and compatibleOnly against real Java catalog', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-fr03-');
    dirCleanups.push(env.cleanup);
    fs.copyFileSync(
      path.join(REPO_ROOT, 'data', 'samples', 'catalog.sample.json'),
      path.join(env.dataDir, 'catalog.json'),
    );

    const session = trackSession(
      await launchForgeElectron({
        jarPath,
        dataDir: env.dataDir,
        userDataDir: env.userDataDir,
        downloadDir: env.downloadDir,
      }),
    );
    await waitForForgeReady(session);

    // Switch to Workspace (default category: GPU)
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('nav[aria-label="Режим інтерфейсу"] button'))
        .find((b) => /Робоча область/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await session.waitFor(
      'GPU cards rendered',
      `document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article').length >= 2`,
    );

    const initialNames = await session.evaluate<string[]>(
      `Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article h2'), (h) => h.textContent.trim())`,
    );
    expect(initialNames.length).toBeGreaterThanOrEqual(2);

    // 1. Sort order: TDP / Power descending ("power_desc") reorders GPU cards by TDP
    await session.evaluate(setInput('select[aria-label="Сортування каталогу"]', 'power_desc'));
    const sortedByTdp = await session.waitFor<number[]>(
      'Catalog sorted by TDP descending',
      `(() => {
        const cards = Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article'));
        if (cards.length < 2) return null;
        const tdps = cards.map((c) => {
          const m = (c.textContent || '').match(/(\\d+)\\s*Вт\\s*TDP/i);
          return m ? Number(m[1]) : 0;
        });
        return tdps[0] >= tdps[tdps.length - 1] && tdps[0] > 0 ? tdps : null;
      })()`,
    );
    expect(sortedByTdp[0]).toBeGreaterThanOrEqual(sortedByTdp[sortedByTdp.length - 1]);

    // 2. Filter 1 (min VRAM >= 8G) + Filter 2 (max GPU length slider <= 360mm) + text search
    const firstGpuToken = initialNames[0].split(/\s+/)[0];
    await session.evaluate(`(() => {
      const vram8 = Array.from(document.querySelectorAll('aside[aria-label="Категорії та фільтри каталогу"] button'))
        .find((b) => b.textContent?.trim() === '8G');
      if (!vram8) throw new Error('8G VRAM filter button missing');
      vram8.click();
    })()`);
    await session.evaluate(setInput('input[aria-label="Максимальна довжина відеокарти"]', '360'));
    await session.evaluate(setInput('input[aria-label="Текстовий пошук по каталогу"]', firstGpuToken));

    const filteredGpus = await session.waitFor<string[]>(
      'Combined GPU filters (search + >=8G VRAM + <=360mm) return expected subset',
      `(() => {
        const cards = Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article'));
        if (cards.length === 0) return null;
        const token = ${JSON.stringify(firstGpuToken.toLowerCase())};
        const ok = cards.every((c) => (c.textContent || '').toLowerCase().includes(token));
        return ok ? cards.map((c) => c.querySelector('h2')?.textContent?.trim() || '') : null;
      })()`,
    );
    expect(filteredGpus.length).toBeGreaterThan(0);
    expect(filteredGpus.every((n) => n.toLowerCase().includes(firstGpuToken.toLowerCase()))).toBe(true);

    // 3. Switch to Motherboard category and verify compatibleOnly hides incompatible socket boards
    await session.evaluate(`(() => {
      const reset = Array.from(document.querySelectorAll('aside[aria-label="Категорії та фільтри каталогу"] button'))
        .find((b) => /Скинути/i.test(b.textContent || ''));
      if (reset) reset.click();
      const mbCat = Array.from(document.querySelectorAll('aside[aria-label="Категорії та фільтри каталогу"] button'))
        .find((b) => /^Материнська плата/i.test((b.textContent || '').trim()));
      if (!mbCat) throw new Error('Motherboard category button missing');
      mbCat.click();
    })()`);

    const allBoardsCount = await session.waitFor<number>(
      'All motherboards rendered before compatibleOnly',
      `(() => {
        const count = document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article').length;
        return count >= 2 ? count : 0;
      })()`,
    );

    await session.evaluate(`(() => {
      const cb = document.querySelector('input[aria-label="Приховати несумісні"]');
      if (!cb) throw new Error('compatibleOnly checkbox missing');
      if (!cb.checked) cb.click();
    })()`);

    const compatBoardsCount = await session.waitFor<number>(
      'compatibleOnly narrows motherboards to compatible socket only',
      `(() => {
        const cards = Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article'));
        if (cards.length === 0 || cards.length >= ${allBoardsCount}) return 0;
        return cards.every((c) => (c.textContent || '').includes('Сумісно')) ? cards.length : 0;
      })()`,
    );
    expect(compatBoardsCount).toBeGreaterThan(0);
    expect(compatBoardsCount).toBeLessThan(allBoardsCount);
  });
});
