# Докази тестування вимог PRD (FORGE Desktop, Electron + Java)

Цей документ фіксує реальні результати автоматизованого наскрізного тестування (**Electron + локальний Spring Boot Java `forge-desktop-api`**) для всіх вимог `docs/PRD.md` (FR01–FR14) та відновлення після збою сервісу.

## Середовище та команда прогону

- **Дата прогону:** `2026-12-13`, релізний коміт `1792758` (тег `v1.0`)
- **Стенд:** Linux (NVIDIA GeForce RTX 2070, Electron + реальний `desktop-api/target/forge-desktop-api-0.1.0-SNAPSHOT.jar`)
- **Ізоляція:** кожен тест запускається з власною тимчасовою `FORGE_DATA_DIR`, `userDataDir` та `downloadDir`, без залежності від порядку виконання і без прихованих тестових хуків у релізному коді.
- **Команди перевірки (`desktop/`):**
  ```bash
  npm run typecheck
  npm test
  npm run build
  DISPLAY=:0 FORGE_API_JAR=../desktop-api/target/forge-desktop-api-0.1.0-SNAPSHOT.jar npx vitest run --config vitest.e2e.config.ts
  ```
- **Зведений результат:**
  - `npm run typecheck` — **PASS**
  - `npm test` (Vitest unit/integration) — **16/16 файлів, 146/146 тестів PASS** (зокрема матриця 3D-зіткнень і жгутів кабелів)
  - `npm run build` — **PASS**
  - Java-ядро та API (`mvn -B clean install`) — **227/227 тестів JUnit PASS** (`core/` 200, `desktop-api/` 27)
  - Реальний Electron + Java E2E (`vitest.e2e.config.ts`) — **6/6 файлів, 12/12 тестів PASS**

---

## Матриця відповідності: Вимога → Тест → Результат

| Вимога | Пріоритет | Опис перевірки | Автоматизований тест / Підтвердження | Результат | Дата прогону |
|---|---|---|---|---|---|
| **FR01** | P0 | Встановлення та запуск Windows-додатка із вбудованою Java (без IDE та окремої Java) | **Поза автотестами.** Portable ZIP із вбудованою Java 21 збирається скриптом `packaging/build-portable.sh`; запуск Java перевіряють unit-тести `resolveLaunch` у `src/__tests__/javaApi.test.ts`. На чистій Windows власник перевірив попередню збірку `v0.1-preview` 07.12.2026 ([#24](https://github.com/michazaval/KURSOVA_ROBOTA/issues/24)), ще до редизайну. Релізний архів 1.0 опубліковано в [релізі v1.0](https://github.com/michazaval/KURSOVA_ROBOTA/releases/tag/v1.0) (SHA-256 `a664751779e859dbedd44ef70c584e732f4207ef76acc7f35af997a09a46b1ca`); його треба перевірити так само за `docs/defense/windows-check.md`. | Збірка ZIP — PASS; Windows smoke для 1.0 — **очікується** | 2026-12-13 |
| **FR02** | P0 | CRUD каталогу: створення, валідація ID та `https`, відхилення дубліката ID (409), редагування, збереження після перезапуску, видалення | `desktop/e2e/catalogAndSearch.e2e.test.ts` → *FR02: creates, validates (ID & https), rejects duplicate ID, edits, persists across restart, and deletes a component* | **PASS** | 2026-12-12 |
| **FR03** | P0 | Текстовий пошук, ≥2 фільтри категорії (VRAM + довжина GPU), сортування (`power_desc`), «Приховати несумісні» | `desktop/e2e/catalogAndSearch.e2e.test.ts` → *FR03: combines text search, >=2 category filters, sort order, and compatibleOnly against real Java catalog* | **PASS** | 2026-12-12 |
| **FR04** | P0 | «Мої збірки» (перейменування, дублювання, перемикання, видалення), експорт/імпорт JSON, пошкоджений JSON без псування збірки, перезапуск | `desktop/e2e/buildsAndLayouts.e2e.test.ts` → *FR04: renames, duplicates, switches, deletes in "Мої збірки", rejects corrupted JSON safely, and persists across restart*; `desktop/e2e/prdJourneys.e2e.test.ts` → *Journey 1* (експорт/імпорт JSON + холодний перезапуск) | **PASS** | 2026-12-12 |
| **FR05** | P0 | Перевірка сумісності в Java-рушії: конфлікт сокетів (вердикт «Конфлікт»), показ сумісних альтернатив (`compatibleWith`), зняття конфлікту | `desktop/e2e/prdJourneys.e2e.test.ts` → *Journey 2 (Expert): selects incompatible CPU + Motherboard, sees real Java socket CONFLICT & alternatives, and switches layout without state loss* (+ Java JUnit тести в `core/`) | **PASS** | 2026-12-12 |
| **FR06** | P0 | Багаторазове перемикання `Студія ↔ Робоча область` без втрати вибору, пошукового запиту та фільтрів | `desktop/e2e/buildsAndLayouts.e2e.test.ts` → *FR06: repeated Studio <-> Workspace switching preserves active selections, search query, and filters*; `desktop/e2e/prdJourneys.e2e.test.ts` → *Journey 2* | **PASS** | 2026-12-12 |
| **FR07** | P0 | Інтерактивна 3D-сцена: клік по деталі змінює вибраний слот у списку збірки; перетягування мишею і колесо змінюють кадр сцени (знімок CDP вільної зони сцени до і після, у режимі «Зменшений рух», щоб обертання вентиляторів не впливало); «Розбір», «Боковина»/«Скло», ракурси камери (`aria-pressed`); 0 помилок консолі | `desktop/e2e/studio3dAndMotion.e2e.test.ts` → *FR07: verifies 3D orbit drag, wheel zoom, canvas click, explode, side panel, and camera presets via UI state with zero console errors* | **PASS** | 2026-12-12 |
| **FR08** | P0 | Гід новачка від початку до кінця, вкладка «Крок за кроком», пошук у глосарії, перемикання режимів `Новачок ↔ Експерт` | `desktop/e2e/guideBudgetPricesUpgrade.e2e.test.ts` → *FR08 & FR09: beginner guide end-to-end, glossary search, both modes, feasible budget, and "no solution" budget state*; `desktop/e2e/prdJourneys.e2e.test.ts` → *Journey 1* | **PASS** | 2026-12-12 |
| **FR09** | P0 | Офлайн-підбір за бюджетом (досяжний бюджет + випадок «немає рішення» з чесним поясненням без вигаданих даних) | `desktop/e2e/guideBudgetPricesUpgrade.e2e.test.ts` → *FR08 & FR09* (5 000 ₴ → чесне пояснення; 190 000 ₴ → сумісна збірка); `desktop/e2e/prdJourneys.e2e.test.ts` → *Journey 1* | **PASS** | 2026-12-12 |
| **FR10** | P0 | Імпорт CSV-файлу локальних цін: коректний CSV оновлює ціну, некоректний CSV показує помилку і зберігає попередні ціни | `desktop/e2e/guideBudgetPricesUpgrade.e2e.test.ts` → *FR10 & FR14: imports valid & malformed CSV prices atomically, and runs Upgrade advisor with limit, without limit, and empty state* | **PASS** | 2026-12-12 |
| **FR11** | Бонус B2 | Локальний Qwen Copilot на RTX 2070 | **Поза автотестами** (відкладений бонус B2 за PRD v1.2, не входить до офлайн-релізу; архітектурні точки розширення задокументовані у `docs/PRD.md`) | Поза E2E (бонус B2) | 2026-12-12 |
| **FR12** | Бонус B2 | Клієнт підключення / Cloudflare Tunnel (FR12a/b/c) | **Поза автотестами** (відкладений бонус B2 за PRD v1.2; офлайн-режим гарантовано `FORGE_NETWORK_ENABLED=false` у `src/__tests__/javaApi.test.ts`) | Поза E2E (бонус B2) | 2026-12-12 |
| **FR13** | P1 | 3D-полірування та `reduced motion`: вимкнення анімацій (`data-reduced-motion="true"`, `transitionDuration <= 1 ms`) при збереженні повної працездатності дій | `desktop/e2e/studio3dAndMotion.e2e.test.ts` → *FR13: enables reduced motion, disables CSS animations, and confirms all core actions still work* (+ `src/__tests__/studioMotion.test.ts`) | **PASS** | 2026-12-12 |
| **FR14** | P1 | Пропозиції апгрейду: запуск без ліміту, запуск із жорстким лімітом (100 ₴) та чесний порожній стан | `desktop/e2e/guideBudgetPricesUpgrade.e2e.test.ts` → *FR10 & FR14* (+ `src/__tests__/upgradeSuggestions.test.tsx`) | **PASS** | 2026-12-12 |
| **Стійкість Java** | NFR | Аварійне завершення процесу Java (`SIGKILL`) → перезавантаження вікна відновлює сервіс із новим PID | `desktop/e2e/javaRecoveryAndErrors.e2e.test.ts` → *recovers automatically after killing the Java backend process and reloading the window* | **PASS** | 2026-12-12 |
| **Екран помилки API** | NFR | Невірний шлях `FORGE_JAVA` → зрозумілий екран помилки з шляхом до `desktop-api.log`, «Копіювати шлях», «Спробувати ще раз», без витоку токена | `desktop/e2e/javaRecoveryAndErrors.e2e.test.ts` → *shows actionable Ukrainian error screen with log path and retry button when FORGE_JAVA is invalid* | **PASS** | 2026-12-12 |
