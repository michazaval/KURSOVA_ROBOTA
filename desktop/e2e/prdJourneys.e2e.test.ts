import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createIsolatedE2EDirs,
  launchForgeElectron,
  resolveJavaApiJar,
  REPO_ROOT,
  waitForForgeReady,
  type ForgeE2ESession,
} from './electronJavaHarness';

interface JavaCatalogItem {
  id: string;
  category: string;
  name: string;
  socket?: string;
}

interface ExportedBuildDocument {
  schemaVersion: number;
  build: {
    id: string;
    name: string;
    revision: number;
    entries: Array<{ componentId: string; category: string; quantity: number }>;
  };
}

describe('FORGE Electron + Java Real E2E — PRD v1.2 Critical User Journeys', () => {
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
    // Always shut down all Electron+Java sessions BEFORE deleting temp directories (prevents EBUSY on Windows).
    for (const s of Array.from(activeSessions)) {
      activeSessions.delete(s);
      try {
        await s.close();
      } catch {
        // Continue cleaning up remaining resources
      }
    }
    while (dirCleanups.length > 0) {
      const cleanup = dirCleanups.pop()!;
      try {
        cleanup();
      } catch {
        // Best-effort cleanup
      }
    }
  });

  /**
   * PRD v1.2 Critical User Journey 1 (FR04, FR08, FR09):
   * Beginner starts offline, selects budget and purpose, receives guided compatible
   * candidate choices from real Java POST /api/v1/recommendations, sees explanation
   * and 3D assembly, saves build JSON, and reloads cleanly after a real Electron + Java restart.
   */
  it('Journey 1 (Beginner): builds PC via Java recommendations, saves JSON, and restores build after real restart', async () => {
    const jarPath = resolveJavaApiJar();
    const env1 = createIsolatedE2EDirs('forge-e2e-j1-');
    dirCleanups.push(env1.cleanup);

    let session = trackSession(
      await launchForgeElectron({
        jarPath,
        dataDir: env1.dataDir,
        userDataDir: env1.userDataDir,
        downloadDir: env1.downloadDir,
      }),
    );

    await waitForForgeReady(session);

    // 1. Verify real Java /health via preload IPC bridge
    const health = await session.evaluate<{ status: number; service: string; catalogSize: number }>(
      `(async () => {
        const r = await window.forgeBridge.apiRequest({ method: 'GET', path: '/api/v1/health' });
        const d = JSON.parse(r.body);
        return { status: r.status, service: d.service, catalogSize: d.catalogSize };
      })()`,
    );
    expect(health.status).toBe(200);
    expect(health.service).toBe('forge-desktop-api');
    expect(health.catalogSize).toBeGreaterThanOrEqual(8);

    const targetBudget = 190000;
    const expected = await session.evaluate<{
      complete: boolean;
      notes: string[];
      budgetVerified: boolean;
      pricesAvailable: boolean;
      entries: ExportedBuildDocument['build']['entries'];
    }>(`(async () => {
      const response = await window.forgeBridge.apiRequest({
        method: 'POST', path: '/api/v1/recommendations', contentType: 'application/json',
        body: JSON.stringify({ purpose: 'WORKSTATION', budgetUah: ${targetBudget} }),
      });
      if (response.status !== 200) throw new Error('Java recommendation: ' + response.status);
      const recommendation = JSON.parse(response.body).recommendation;
      return {
        complete: recommendation.compatibility.complete,
        entries: recommendation.entries,
        notes: recommendation.notes,
        budgetVerified: recommendation.budgetVerified,
        pricesAvailable: recommendation.budget?.pricesAvailable,
      };
    })()`);
    expect(expected.complete).toBe(true);
    expect(expected.entries).not.toHaveLength(0);
    const expectedEntries = expected.entries
      .map((entry) => `${entry.category}:${entry.componentId}x${entry.quantity}`).sort();
    const expectedSlots = `${new Set(expected.entries.map((entry) => entry.category)).size}/8`;

    // 2. Switch to Beginner mode (opens BeginnerGuide automatically)
    const openedBeginner = await session.evaluate<boolean>(`(() => {
      const btn = document.querySelector('button[aria-label="Перемкнути режим Новачок / Експерт"]');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    expect(openedBeginner).toBe(true);

    await session.waitFor(
      'BeginnerGuide panel visible with budget input',
      `Boolean(document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]') && document.getElementById('forge-guide-budget'))`,
    );

    // 3. Enter optional budget (190000 UAH) and trigger Java POST /api/v1/recommendations (WORKSTATION)
    await session.evaluate(`(() => {
      const input = document.getElementById('forge-guide-budget');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(String(targetBudget))});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);

    const clickedWorkstation = await session.evaluate<boolean>(`(() => {
      const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
      const buttons = Array.from(guide.querySelectorAll('button')).filter((b) =>
        /Підібрати в 3D/i.test(b.textContent || ''),
      );
      if (buttons.length < 2) return false;
      buttons[1].click(); // WORKSTATION card
      return true;
    })()`);
    expect(clickedWorkstation).toBe(true);

    // 4. Verify Java recommendation report, explanation notes, honest offline budget status, and the recommended slots + 3D canvas
    const recSummary = await session.waitFor<{
      reportVisible: boolean;
      notes: string[];
      budgetText: string;
      slotsText: string;
      has3dCanvas: boolean;
    }>(
      'Java WORKSTATION recommendation applied with explanation notes',
      `(() => {
        const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
        const guideText = guide?.innerText || '';
        const reportVisible = /Підібрано · Робоча станція/i.test(guideText);
        if (!reportVisible) return null;
        const railText = document.querySelector('aside[aria-label="Склад збірки ПК"]')?.innerText || '';
        if (!railText.includes(${JSON.stringify(expectedSlots)})) return null;
        const notesList = guide.querySelectorAll('ul li');
        const has3dCanvas = Boolean(document.querySelector('canvas'));
        return {
          reportVisible,
          notes: Array.from(notesList, (note) => note.textContent.trim()),
          budgetText: guideText,
          slotsText: railText,
          has3dCanvas,
        };
      })()`,
    );
    expect(recSummary.reportVisible).toBe(true);
    expect(recSummary.notes).toEqual(expected.notes);
    expect(recSummary.has3dCanvas).toBe(true);
    expect(recSummary.budgetText).toMatch(
      expected.budgetVerified ? /^бюджет перевірено$/im
        : expected.pricesAvailable ? /^бюджет перевірено частково$/im
        : /^бюджет не перевірено — немає цін$/im,
    );

    // Close guide so TopBar and Studio rail are unobstructed
    await session.evaluate(`(() => {
      const closeBtn = document.querySelector('button[aria-label="Закрити гід"]');
      if (closeBtn) closeBtn.click();
    })()`);

    // 5. Rename build to a unique title and commit so we verify exact persistence across restart
    const customBuildName = 'Збірка Новачка E2E 2026';
    await session.evaluate(`(async () => {
      const input = document.querySelector('input[aria-label="Назва збірки"]');
      if (!input) throw new Error('Build name input missing');
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(customBuildName)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 120));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      input.blur();
    })()`);

    // Wait for Java sync after rename and confirm real Java persisted the renamed build with the same entries
    await session.waitFor(
      'Custom build name persisted locally and synced to Java backend',
      `(async () => {
        const raw = window.localStorage.getItem('forge.build.v1');
        if (!raw) return false;
        const doc = JSON.parse(raw);
        const b = doc?.build;
        if (
          doc?.schemaVersion !== 1 ||
          b?.name !== ${JSON.stringify(customBuildName)} ||
          !Array.isArray(b?.entries) ||
          b.entries.length !== ${expected.entries.length} ||
          window.localStorage.getItem('forge.budget.v1') !== ${JSON.stringify(String(targetBudget))}
        ) {
          return false;
        }
        const r = await window.forgeBridge.apiRequest({ method: 'GET', path: '/api/v1/builds' });
        if (r.status !== 200) return false;
        const list = JSON.parse(r.body);
        return Array.isArray(list) && list.some((s) => s.name === ${JSON.stringify(customBuildName)} && s.itemCount === ${expected.entries.length});
      })()`,
    );

    // 6. Check keyboard dismissal and export through the visible TopBar disclosure.
    await session.evaluate(`(() => {
      const trigger = [...document.querySelectorAll('header button')].find(button => button.textContent.trim() === 'Ще');
      if (!trigger) throw new Error('More actions disclosure missing');
      trigger.click();
    })()`);
    await session.waitFor('More actions focuses an enabled action', `
      Boolean(document.querySelector('#forge-more-actions')?.contains(document.activeElement))
    `);
    await session.evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true,
    }))`);
    await session.waitFor('Escape closes More actions and returns focus', `
      !document.querySelector('#forge-more-actions') && document.activeElement?.textContent.trim() === 'Ще'
    `);
    await session.evaluate('document.activeElement.click()');
    await session.waitFor('Export JSON selected from More actions', `(() => {
      const btn = [...document.querySelectorAll('#forge-more-actions button')]
        .find(button => button.textContent.trim() === 'Експорт збірки (JSON)');
      if (!btn || btn.disabled) return false;
      btn.click();
      return true;
    })()`);

    let savedJsonRaw = '';
    let savedDoc: ExportedBuildDocument | null = null;
    const downloadDeadline = Date.now() + 15_000;
    while (Date.now() < downloadDeadline) {
      const allFiles = fs.readdirSync(env1.downloadDir);
      const hasInFlight = allFiles.some((f) => f.endsWith('.crdownload') || f.endsWith('.tmp'));
      const jsonFiles = allFiles.filter((f) => f.endsWith('.json'));
      if (!hasInFlight && jsonFiles.length > 0) {
        const candidatePath = path.join(env1.downloadDir, jsonFiles[0]);
        try {
          const text = fs.readFileSync(candidatePath, 'utf8');
          const parsed = JSON.parse(text) as ExportedBuildDocument;
          if (parsed?.schemaVersion === 1 && parsed?.build?.name === customBuildName) {
            savedJsonRaw = text;
            savedDoc = parsed;
            break;
          }
        } catch {
          // Wait until Chromium finishes writing/flushing file
        }
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(savedDoc).not.toBeNull();
    expect(savedDoc!.schemaVersion).toBe(1);
    expect(savedDoc!.build.name).toBe(customBuildName);
    const savedEntries = savedDoc!.build.entries
      .map((e) => `${e.category}:${e.componentId}x${e.quantity}`)
      .sort();
    expect(savedEntries).toEqual(expectedEntries);

    // 7. FULL COLD RESTART #1 (same userDataDir + dataDir): verify Electron + Java restart preserves build & budget
    await closeSession(session);

    session = trackSession(
      await launchForgeElectron({
        jarPath,
        dataDir: env1.dataDir,
        userDataDir: env1.userDataDir,
        downloadDir: env1.downloadDir,
      }),
    );
    await waitForForgeReady(session);

    const afterRestart = await session.waitFor<{
      inputName: string;
      storedEntries: string[];
      budgetPref: string | null;
      railMatchesRecommendation: boolean;
    }>(
      'Persisted beginner build restored after full Electron+Java restart',
      `(() => {
        const input = document.querySelector('input[aria-label="Назва збірки"]');
        const rail = document.querySelector('aside[aria-label="Склад збірки ПК"]');
        const raw = window.localStorage.getItem('forge.build.v1');
        if (!input || !rail || !raw) return null;
        if (input.value !== ${JSON.stringify(customBuildName)}) return null;
        const doc = JSON.parse(raw);
        const entries = doc?.build?.entries || [];
        return {
          inputName: input.value,
          storedEntries: entries.map((e) => e.category + ':' + e.componentId + 'x' + e.quantity).sort(),
          budgetPref: window.localStorage.getItem('forge.budget.v1'),
          railMatchesRecommendation: (rail.innerText || '').includes(${JSON.stringify(expectedSlots)}),
        };
      })()`,
    );
    expect(afterRestart.inputName).toBe(customBuildName);
    expect(afterRestart.storedEntries).toEqual(savedEntries);
    expect(afterRestart.budgetPref).toBe(String(targetBudget));
    expect(afterRestart.railMatchesRecommendation).toBe(true);

    // 8. FULL COLD RESTART #2 (fresh empty userDataDir) + JSON file import roundtrip
    await closeSession(session);

    const freshUserEnv = createIsolatedE2EDirs('forge-e2e-j1-reimport-');
    dirCleanups.push(freshUserEnv.cleanup);

    session = trackSession(
      await launchForgeElectron({
        jarPath,
        dataDir: env1.dataDir,
        userDataDir: freshUserEnv.userDataDir,
        downloadDir: freshUserEnv.downloadDir,
      }),
    );
    await waitForForgeReady(session);

    // Import the exported JSON file through TopBar's real file input (using native input.files setter)
    await session.evaluate(`(() => {
      const input = document.querySelector('input[aria-label="Вибір JSON-файлу збірки"]');
      if (!input) throw new Error('JSON import input missing');
      const file = new File([${JSON.stringify(savedJsonRaw)}], 'beginner-build.json', {
        type: 'application/json',
      });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);

    // Wait until Java has actually synced & evaluated the imported build (avoiding stale starter-build diagnostics)
    const afterImport = await session.waitFor<{
      inputName: string;
      importedEntries: string[];
      javaOverall: string;
      diagText: string;
    }>(
      'Exported JSON build re-imported, synced to Java, and validated',
      `(async () => {
        const input = document.querySelector('input[aria-label="Назва збірки"]');
        const diag = document.querySelector('section[aria-label="Діагностика сумісності"]');
        const raw = window.localStorage.getItem('forge.build.v1');
        if (!input || !diag || !raw) return null;
        if (input.value !== ${JSON.stringify(customBuildName)}) return null;
        const diagText = diag.innerText || '';
        if (diagText.includes('ОЧІКУВАННЯ') || diagText.includes('Синхронізація')) return null;

        // Verify Java backend synced the imported build under its persisted remote mapping
        const mapRaw = window.localStorage.getItem('forge.remoteBuildMap.v1');
        const doc = JSON.parse(raw);
        const localId = doc?.build?.id;
        const remoteMap = mapRaw ? JSON.parse(mapRaw) : {};
        const remoteId = localId ? remoteMap[localId] : null;
        if (!remoteId) return null;

        const viewRes = await window.forgeBridge.apiRequest({
          method: 'GET',
          path: '/api/v1/builds/' + encodeURIComponent(remoteId),
        });
        if (viewRes.status !== 200) return null;
        const view = JSON.parse(viewRes.body);
        if (view?.build?.name !== ${JSON.stringify(customBuildName)}) return null;
        const javaOverall = view?.compatibility?.overall || '';
        const overallUk = { PASS: 'Сумісно', WARNING: 'Попередження', CONFLICT: 'Конфлікт', UNKNOWN: 'Невідомо' }[javaOverall];
        if (!overallUk || !diagText.includes(overallUk)) return null;

        const entries = doc?.build?.entries || [];
        return {
          inputName: input.value,
          importedEntries: entries.map((e) => e.category + ':' + e.componentId + 'x' + e.quantity).sort(),
          javaOverall,
          diagText,
        };
      })()`,
    );
    expect(afterImport.inputName).toBe(customBuildName);
    expect(afterImport.importedEntries).toEqual(savedEntries);
    expect(afterImport.javaOverall).not.toBe('CONFLICT');
    expect(afterImport.diagText).not.toContain('Конфлікт');
  });

  /**
   * PRD v1.2 Critical User Journey 2 (FR05, FR06):
   * Expert selects incompatible CPU and motherboard (different sockets, e.g. AM5 + LGA1700);
   * real Java compatibility engine reports exact CONFLICT and compatible alternatives;
   * switching Workspace <-> Studio preserves selections and conflict state without data loss.
   */
  it('Journey 2 (Expert): selects incompatible CPU + Motherboard, sees real Java socket CONFLICT & alternatives, and switches layout without state loss', async () => {
    const jarPath = resolveJavaApiJar();
    const env = createIsolatedE2EDirs('forge-e2e-j2-');
    dirCleanups.push(env.cleanup);
    // The production catalog is currently all AM5. Use the existing mixed-socket fixture only for this journey.
    fs.copyFileSync(path.join(REPO_ROOT, 'data', 'samples', 'catalog.sample.json'),
      path.join(env.dataDir, 'catalog.json'));

    const session = trackSession(
      await launchForgeElectron({
        jarPath,
        dataDir: env.dataDir,
        userDataDir: env.userDataDir,
        downloadDir: env.downloadDir,
      }),
    );

    await waitForForgeReady(session);

    // 1. Verify default mode is Expert (BeginnerGuide closed)
    const expertState = await session.evaluate<{ modeLabel: string; guideClosed: boolean }>(
      `(() => {
        const btn = document.querySelector('button[aria-label="Перемкнути режим Новачок / Експерт"]');
        const guide = document.querySelector('aside[aria-label="Офлайн-гід для новачків та глосарій"]');
        return { modeLabel: btn?.textContent || '', guideClosed: !guide };
      })()`,
    );
    expect(expertState.modeLabel).toContain('Експерт');
    expect(expertState.guideClosed).toBe(true);

    // 2. Use the starter build's own conflict-free CPU + Motherboard as compatible baseline,
    // and pick an incompatible motherboard with a different socket from the live Java catalog.
    const pair = await session.evaluate<{
      cpu: JavaCatalogItem;
      incompatibleBoard: JavaCatalogItem;
      compatibleBoard: JavaCatalogItem;
    }>(
      `(async () => {
        const r = await window.forgeBridge.apiRequest({
          method: 'GET',
          path: '/api/v1/catalog/components?limit=500',
        });
        const items = JSON.parse(r.body).items || [];
        const byId = new Map(items.map((i) => [i.id, i]));
        const rawBuild = window.localStorage.getItem('forge.build.v1');
        const entries = rawBuild ? JSON.parse(rawBuild)?.build?.entries || [] : [];

        const starterCpuId = entries.find((e) => e.category === 'CPU')?.componentId;
        const starterMbId = entries.find((e) => e.category === 'MOTHERBOARD')?.componentId;
        const starterCpu = starterCpuId ? byId.get(starterCpuId) : null;
        const starterMb = starterMbId ? byId.get(starterMbId) : null;

        const boards = items.filter((i) => i.category === 'MOTHERBOARD' && i.socket);
        if (starterCpu?.socket && starterMb?.socket && starterCpu.socket === starterMb.socket) {
          const incompatibleBoard = boards.find((b) => b.socket !== starterCpu.socket);
          if (incompatibleBoard) {
            return { cpu: starterCpu, incompatibleBoard, compatibleBoard: starterMb };
          }
        }

        const cpus = items.filter((i) => i.category === 'CPU' && i.socket);
        for (const cpu of cpus) {
          const incompatibleBoard = boards.find((b) => b.socket !== cpu.socket);
          const compatibleBoard = boards.find((b) => b.socket === cpu.socket);
          if (incompatibleBoard && compatibleBoard) {
            return { cpu, incompatibleBoard, compatibleBoard };
          }
        }
        throw new Error('Catalog lacks a CPU + incompatible/compatible motherboard pair with distinct sockets');
      })()`,
    );
    expect(pair.cpu.socket).toBeTruthy();
    expect(pair.incompatibleBoard.socket).toBeTruthy();
    expect(pair.cpu.socket).not.toBe(pair.incompatibleBoard.socket);
    expect(pair.compatibleBoard.socket).toBe(pair.cpu.socket);

    // 3. Switch to Workspace layout ("Робоча область")
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('nav[aria-label="Режим інтерфейсу"] button'))
        .find((b) => /Робоча область/i.test(b.textContent || ''));
      if (!btn) throw new Error('Workspace button missing');
      btn.click();
    })()`);

    await session.waitFor(
      'Workspace catalog view mounted',
      `Boolean(document.querySelector('aside[aria-label="Категорії та фільтри каталогу"]'))`,
    );

    // 4. Select the CPU in Workspace catalog cards (exact model name heading match)
    await session.evaluate(`(() => {
      const catBtn = Array.from(document.querySelectorAll('aside[aria-label="Категорії та фільтри каталогу"] button'))
        .find((b) => /^Процесор/i.test((b.textContent || '').trim()));
      if (!catBtn) throw new Error('CPU category button missing');
      catBtn.click();
    })()`);

    await session.waitFor(
      `CPU ${pair.cpu.name} visible in Workspace catalog cards`,
      `Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article')).some((card) => card.querySelector('h2')?.textContent?.trim() === ${JSON.stringify(pair.cpu.name)})`,
    );

    await session.evaluate(`(() => {
      const card = Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article')).find(
        (el) => el.querySelector('h2')?.textContent?.trim() === ${JSON.stringify(pair.cpu.name)},
      );
      if (!card) throw new Error('CPU catalog card missing');
      const actionBtn = Array.from(card.querySelectorAll('button')).find((b) =>
        /У збірку|Обрано/i.test(b.textContent || ''),
      );
      if (!actionBtn) throw new Error('CPU action button missing');
      actionBtn.click();
    })()`);

    // 5. Switch to Motherboard category and select the INCOMPATIBLE motherboard
    await session.evaluate(`(() => {
      const catBtn = Array.from(document.querySelectorAll('aside[aria-label="Категорії та фільтри каталогу"] button'))
        .find((b) => /^Материнська плата/i.test((b.textContent || '').trim()));
      if (!catBtn) throw new Error('Motherboard category button missing');
      catBtn.click();
    })()`);

    await session.waitFor(
      `Incompatible motherboard ${pair.incompatibleBoard.name} visible in Workspace catalog cards`,
      `Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article')).some((card) => card.querySelector('h2')?.textContent?.trim() === ${JSON.stringify(pair.incompatibleBoard.name)})`,
    );

    await session.evaluate(`(() => {
      const card = Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article')).find(
        (el) => el.querySelector('h2')?.textContent?.trim() === ${JSON.stringify(pair.incompatibleBoard.name)},
      );
      if (!card) throw new Error('Incompatible motherboard catalog card missing');
      const actionBtn = Array.from(card.querySelectorAll('button')).find((b) =>
        /У збірку|Обрано/i.test(b.textContent || ''),
      );
      if (!actionBtn) throw new Error('Incompatible motherboard action button missing');
      actionBtn.click();
    })()`);

    // 6. Verify real Java CompatibilityReport shows CONFLICT naming both sockets (e.g. AM5 and LGA1700)
    const conflictReport = await session.waitFor<{
      diagText: string;
      hasConflictBadge: boolean;
      mentionsCpuSocket: boolean;
      mentionsBoardSocket: boolean;
    }>(
      'Java socket CONFLICT verdict displayed in Workspace DiagnosticsPanel',
      `(() => {
        const diag = document.querySelector('section[aria-label="Діагностика сумісності"]');
        if (!diag) return null;
        const text = diag.innerText || '';
        if (!text.includes('Конфлікт')) return null;
        const mentionsCpuSocket = text.includes(${JSON.stringify(pair.cpu.socket)});
        const mentionsBoardSocket = text.includes(${JSON.stringify(pair.incompatibleBoard.socket)});
        if (!mentionsCpuSocket || !mentionsBoardSocket) return null;
        return {
          diagText: text,
          hasConflictBadge: true,
          mentionsCpuSocket,
          mentionsBoardSocket,
        };
      })()`,
    );
    expect(conflictReport.hasConflictBadge).toBe(true);
    expect(conflictReport.mentionsCpuSocket).toBe(true);
    expect(conflictReport.mentionsBoardSocket).toBe(true);

    // 7. Verify compatible alternatives via Java What-If ("Приховати несумісні" filter)
    await session.evaluate(`(() => {
      const label = Array.from(document.querySelectorAll('aside[aria-label="Категорії та фільтри каталогу"] label'))
        .find((l) => /Приховати несумісні/i.test(l.textContent || ''));
      const checkbox = label?.querySelector('input[type="checkbox"]');
      if (!checkbox) throw new Error('compatibleOnly checkbox missing');
      if (!checkbox.checked) checkbox.click();
    })()`);

    const alternativesState = await session.waitFor<{
      compatibleVisible: boolean;
      incompatibleHidden: boolean;
      compatibleRowText: string;
    }>(
      'Java compatibleWith filter hides conflicting board and shows compatible alternative',
      `(() => {
        const cards = Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article'));
        const compatibleCard = cards.find(
          (el) => el.querySelector('h2')?.textContent?.trim() === ${JSON.stringify(pair.compatibleBoard.name)},
        );
        const incompatibleCard = cards.find(
          (el) => el.querySelector('h2')?.textContent?.trim() === ${JSON.stringify(pair.incompatibleBoard.name)},
        );
        if (!compatibleCard || incompatibleCard) return null;
        return {
          compatibleVisible: true,
          incompatibleHidden: true,
          compatibleRowText: compatibleCard.textContent || '',
        };
      })()`,
    );
    expect(alternativesState.compatibleVisible).toBe(true);
    expect(alternativesState.incompatibleHidden).toBe(true);
    expect(alternativesState.compatibleRowText).toContain('Сумісно');

    // 8. Switch Workspace -> Studio (FR06) and verify selections + CONFLICT are preserved
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('nav[aria-label="Режим інтерфейсу"] button'))
        .find((b) => /^Студія$/i.test((b.textContent || '').trim()));
      if (!btn) throw new Error('Studio button missing');
      btn.click();
    })()`);

    const studioAfterSwitch = await session.waitFor<{
      railText: string;
      diagText: string;
    }>(
      'Studio layout preserves incompatible CPU + Motherboard and CONFLICT verdict',
      `(() => {
        const rail = document.querySelector('aside[aria-label="Склад збірки ПК"]');
        const diag = document.querySelector('section[aria-label="Діагностика сумісності"]');
        if (!rail || !diag) return null;
        const railText = rail.innerText || '';
        const diagText = diag.innerText || '';
        if (
          !railText.includes(${JSON.stringify(pair.cpu.name)}) ||
          !railText.includes(${JSON.stringify(pair.incompatibleBoard.name)}) ||
          !diagText.includes('Конфлікт')
        ) {
          return null;
        }
        return { railText, diagText };
      })()`,
    );
    expect(studioAfterSwitch.railText).toContain(pair.cpu.name);
    expect(studioAfterSwitch.railText).toContain(pair.incompatibleBoard.name);
    expect(studioAfterSwitch.diagText).toContain('Конфлікт');

    // 9. Switch Studio -> Workspace again, verify compatibleOnly filter preserved, and resolve conflict using the compatible board
    await session.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('nav[aria-label="Режим інтерфейсу"] button'))
        .find((b) => /Робоча область/i.test(b.textContent || ''));
      btn.click();
    })()`);

    const filterPreserved = await session.waitFor<boolean>(
      'Workspace preserves compatibleOnly filter and shows compatible motherboard',
      `(() => {
        const label = Array.from(document.querySelectorAll('aside[aria-label="Категорії та фільтри каталогу"] label'))
          .find((l) => /Приховати несумісні/i.test(l.textContent || ''));
        const checkbox = label?.querySelector('input[type="checkbox"]');
        const cards = Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article'));
        return Boolean(
          checkbox?.checked &&
          cards.some(
            (el) => el.querySelector('h2')?.textContent?.trim() === ${JSON.stringify(pair.compatibleBoard.name)},
          ),
        );
      })()`,
    );
    expect(filterPreserved).toBe(true);

    // Apply the compatible alternative -> socket conflict disappears in Java diagnostics
    await session.evaluate(`(() => {
      const card = Array.from(document.querySelectorAll('[role="region"][aria-label="Каталог компонентів"] article')).find(
        (el) => el.querySelector('h2')?.textContent?.trim() === ${JSON.stringify(pair.compatibleBoard.name)},
      );
      if (!card) throw new Error('Compatible motherboard catalog card missing');
      const actionBtn = Array.from(card.querySelectorAll('button')).find((b) =>
        /У збірку|Обрано/i.test(b.textContent || ''),
      );
      if (!actionBtn) throw new Error('Compatible motherboard action button missing');
      actionBtn.click();
    })()`);

    const resolvedReport = await session.waitFor<string>(
      'Socket conflict resolved after choosing compatible motherboard alternative',
      `(() => {
        const diag = document.querySelector('section[aria-label="Діагностика сумісності"]');
        if (!diag) return null;
        const text = diag.innerText || '';
        if (text.includes('ОЧІКУВАННЯ') || text.includes('Синхронізація')) return null;
        if (text.includes('Конфлікт')) return null;
        if (text.includes(${JSON.stringify(pair.incompatibleBoard.socket)})) return null;
        return text;
      })()`,
    );
    expect(resolvedReport).not.toContain('Конфлікт');
    expect(resolvedReport).not.toContain(pair.incompatibleBoard.socket);

    // A vanished conflict is not enough (dropping the board would do that): the alternative must be in the build
    await session.waitFor(
      'Compatible motherboard applied to the build, CPU kept',
      `(() => {
        const entries = JSON.parse(window.localStorage.getItem('forge.build.v1') || 'null')?.build?.entries || [];
        const ids = (category) => entries.filter((e) => e.category === category).map((e) => e.componentId).join();
        return ids('MOTHERBOARD') === ${JSON.stringify(pair.compatibleBoard.id)} && ids('CPU') === ${JSON.stringify(pair.cpu.id)};
      })()`,
      10_000,
    );
  });
});
