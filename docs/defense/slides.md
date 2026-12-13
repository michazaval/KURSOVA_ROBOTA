# FORGE — Презентація для захисту курсового проєкту (12 слайдів)

> **Візуальний стиль:** `01 Obsidian Monolith` (інтерактивна HTML-версія: [presentation.html](presentation.html)).
> **Мова:** українська. Усі скриншоти та числові показники отримані з реальних збірок і прогонів репозиторію `michazaval/KURSOVA_ROBOTA`.

---

## Слайд 1 — Титульний: FORGE
- **Назва:** FORGE — інтерактивний офлайн-конфігуратор ПК з Ultra 3D та Java-ядром (PRD v1.2).
- **Стек:** Java 21 (ООП-ядро) · Spring Boot (локальний loopback API) · Electron 45 + React 19 + TypeScript + Three.js Ultra.
- **Ключовий візуал:** [`assets/01-studio-hero.png`](assets/01-studio-hero.png) (реальний скриншот релізу v1.0 `1792758` + живий Java `desktop-api`, каталог 61 комп.: `Ryzen 5 7600 Box` + `ASUS ROG STRIX B650E-E` + `MSI RTX 5080 16G` + `Meshify 2 Compact` + `Arctic LF III 240`, 8/8 `PASS`, 236 616 ₴ за локальними цінами).
- *Нотатка доповідача:* коротко представити ідею — чесний офлайн-інструмент інженерного рівня, де Java-ядро є єдиним джерелом істини, а 3D допомагає зрозуміти фізичне компонування.

---

## Слайд 2 — Проблематика та цілі проєкту
- **Проблеми наявних рішень:** прихована логіка сумісності (відсутні поля мовчки стають «ок»), залежність від хмари/інтернету, відрив від реальних габаритів вузлів, слабкі пояснення конфліктів.
- **Цілі FORGE (PRD v1.2):**
  1. Єдиний ООП-рушій сумісності, бюджету та рекомендацій у Java 21.
  2. Чесні вердикти (`CONFLICT > UNKNOWN > WARNING > PASS > N/A`); невідомі дані ніколи не стають `PASS`, невідомі ціни ніколи не стають `0 ₴`.
  3. Дворежимний інтерфейс (*Студія* + *Робоча область*) в єдиному стилі `01 Obsidian` + суворо Ultra 3D.
  4. Повністю офлайн-реліз для Windows (`portable zip` + NSIS-інсталятор, ₴0 зовнішньої інфраструктури).

---

## Слайд 3 — Архітектура системи (Java Core + Local API + Electron UI)
- **Шар 1 — `desktop/` (Electron + React + Three.js):** `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, CSP `connect-src 'self'`, вузький `window.forgeBridge` IPC.
- **Шар 2 — `desktop-api/` (Spring Boot, 18 Java-файлів):** прив’язка суто до `127.0.0.1` на вільному порту, 256-бітний `X-Forge-Token` на кожен запуск, `StdinWatchdog` (автоматично завершує JVM при закритті Electron), RFC 9457 `ProblemDetail`.
- **Шар 3 — `core/` (Java 21, 98 Java-файлів):** чистий ООП-домен без UI та мережі, версіонований JSON (`schemaVersion: 1`), `AtomicFiles` (`tmp → fsync → rename`).

---

## Слайд 4 — ООП-дизайн та UML (`docs/UML.md`)
- **Успадкування та поліморфізм:** незмінний (`immutable`) `abstract Component` → 8 типізованих підкласів (`Processor`, `Motherboard`, `Memory`, `GraphicsCard`, `Storage`, `PowerSupply`, `ComputerCase`, `Cooler`) із власною поведінкою (`estimatedPowerDrawW`, `specs`).
- **Композиція:** `PCBuild *-- BuildEntry` та `PCBuild *-- ManualPrice` з оптимістичним блокуванням (`revision` / `expectedRevision`).
- **Патерн «Стратегія» (`CompatibilityRule`):** 11 незалежних правил без стану (`SocketRule`, `BiosRule`, `MemoryRule`, `FormFactorRule`, `PsuFormFactorRule`, `GpuClearanceRule`, `CoolerRule`, `StorageRule`, `PowerRule`, `PsuConnectorRule`, `DisplayOutputRule`).
- **Абстракція репозиторіїв і провайдерів:** `CatalogRepository`, `BuildRepository`, `PriceBook`, `RecommendationStrategy`.
- **Верифікація UML кодом:** `UmlConsistencyTest` перевіряє існування класів, зв’язків і сигнатур методів.

---

## Слайд 5 — Ключові алгоритми
- **Перевірка сумісності (FR05):** агрегування найгіршого статусу (`CONFLICT > UNKNOWN > WARNING > PASS > N/A`), What-If фільтр `compatibleWith` (виключає лише нові `CONFLICT`), докази та пояснення українською.
- **Оцінка бюджету та цін (FR09 / FR10):** пріоритет `MANUAL > LOCAL (CSV) > UNKNOWN`; `BigDecimal` (до 2 знаків після коми); атомарний CSV-імпорт (`;`, ≤4 МБ, без майбутніх дат); маркування `>30 UTC днів` як «може бути неактуальною».
- **Рекомендації та апгрейди (FR09 / FR14):** `CompatibleFirstStrategy` (GAMING / WORKSTATION / BALANCED) та `UpgradeAdvisor` (PR #57, задача #52; у `develop`) — до 3 сумісних однокомпонентних замін за прозорим індексом `gainPercent × 1 000 / вартість заміни (₴)` лише за відомими цінами без припущення перепродажу старої деталі.

---

## Слайд 6 — Інтерфейс «Студія» та Ultra 3D (FR06 / FR07 / FR13)
- **Візуал:** [`assets/02-studio-exploded.png`](assets/02-studio-exploded.png) (режим *Розбір / Exploded View* на релізі v1.0 `1792758` + Java `desktop-api`; статичне пакетування `batchStaticMeshes`, < 85 мешів на збірку).
- **Рендеринг строго Ultra:** HalfFloat 4× MSAA, `UnrealBloomPass`, 2048×2048 `PCFSoftShadowMap`, процедурний PMREM Studio HDRI (~0.4 МБ VRAM).
- **Деталізація FR13:** OLED-помпа СВО, ребра GPU, кабель 12V-2x6 із гребінками, PCIe edge, VRM-дроселі, M.2 щиток, верхній I/O кластер.
- **Чесна примітка (FR07):** «3D-геометрія орієнтовна» в інспекторі.

---

## Слайд 7 — Інтерфейс «Робоча область», каталог, бюджет і ціни
- **Візуал:** [`assets/03-workspace-catalog.png`](assets/03-workspace-catalog.png) (реліз v1.0 `1792758`: Workspace Split View, каталог процесорів із цінами та датою спостереження, What-If-статуси, діагностика `PASS`, компактний 3D-перегляд).
- **Курований каталог та фільтри (FR03):** 61 верифікований компонент у `data/catalog/catalog.json` (PR #37), ≥2 специфічні технічні фільтри для кожної з 8 категорій + сортування + порівняння до 3 моделей.
- **CRUD каталогу (FR02):** типізовані форми додавання/редагування та атомарний імпорт/експорт JSON (PR #43).
- **Бюджет і ціни (FR09 / FR10):** чесний `Java FR09` вердикт із датою, ручна ціна в Studio й Workspace, розбивка продавців `GET /api/v1/prices/{componentId}`.

---

## Слайд 8 — Жива діагностика конфліктів (FR05) та офлайн-гід Java Core (FR08 / FR09)
- **Візуал 1:** [`assets/04-diagnostics-conflict.png`](assets/04-diagnostics-conflict.png) — реальний `CONFLICT` від Java `FormFactorRule`: ATX-плата `ASUS ROG STRIX B650E-E GAMING WIFI` у Micro-ATX корпусі `Fractal Design Pop Mini Air RGB` → дослівне повідомлення «Корпус не підтримує плати формату ATX.» із червоним підсвічуванням плати у 3D та тегами `ПЛАТА` / `КОРПУС`.
- **Візуал 2:** [`assets/05-beginner-guide.png`](assets/05-beginner-guide.png) — реальний офлайн-гід `BeginnerGuide` на релізі v1.0 із живим викликом `POST /api/v1/recommendations` (`BALANCED`, бюджет 85 000 ₴) на 61-компонентному каталозі з поставленими цінами: `FITS`, 79 074 ₴ із датою спостереження.

---

## Слайд 9 — План живої демонстрації на релізному каталозі з поставленим знімком цін
1. **Сценарій 1 — Новачок (`BALANCED`) + CSV цін:** режим «Новачок» → панель «Гід» → бюджет 85 000 ₴ → жива рекомендація `BALANCED` (`Ryzen 5 7600 Box + ROG STRIX B650E-E + 990 PRO`): із поставленим знімком цін (PR #88, 59 із 61 моделі) — `FITS`, 79 074 ₴ із датою спостереження. FITS можливий лише за відомої ціни всіх деталей. Якщо сума відомих цін вже вища за ліміт, буде OVER навіть із пропусками, інакше неповне покриття дає UNKNOWN. Некоректний CSV відхиляється без втрати цін.
2. **Сценарій 2 — Ігровий AM5 + живий `CONFLICT`:** `Ryzen 7 7800X3D Tray + ASUS ROG STRIX B650E-F (ATX) + MSI RTX 5070 12G` → вибір Micro-ATX корпусу `Fractal Design Pop Mini Air RGB` (до зміни корпусу очікуваний `WARNING` по BIOS і кулеру) → миттєвий `CONFLICT` від `FormFactorRule` + червона 3D-підсвітка → введення ручної ціни (FR09).
3. **Сценарій 3 — Флагман AM5 + 3D-розбір + JSON:** `Ryzen 9 7900X Box + MSI RTX 5080 16G + Kingston FURY 32/64 GB + Corsair RM850x + Define 7 Compact + Arctic LF III` → режим «Розбір» (`Exploded View`) + загальний `PASS` → експорт/імпорт JSON збірки (`schemaVersion: 1`) та CRUD каталогу (FR02) повністю офлайн.

---

## Слайд 10 — Заміри продуктивності NFR01 та доступності NFR05 (PR #44)
- **Примітка про набір даних:** нижченаведені заміри NFR01/NFR05 взяті з `desktop/docs/PERFORMANCE_PLAN.md` з **PR #44 (`feature/obsidian-polish`)** на синтетичному 8-компонентному стенді (`InstancedMesh` + `batchStaticMeshes`: **964 → 559 → 246 (−74.5%)** у Hero та **609 → 216 (−64.5%)** у Exploded/Interior, `91 592` tris). Ілюстрації знято на релізі v1.0.
- **Релізний каталог (той самий звіт, §3.1а; develop `7453b29`, RTX 2070, 60 Hz):** Studio Hero / Exploded — **59–60 FPS**, 226–234 draws.
- **RTX 2070 8GB (Electron 45.5.0 `dist/`, синтетичний стенд):**
  - 1920×1080 (144 Hz): **144 FPS**, avg `7.0 ms`, `p95 7.0 ms`, 246 draws, 0 помилок.
  - Continuous Orbit + Exploded (1440×900, 60 Hz VSync): **60.1 FPS**, avg `16.65 ms`, `p95 16.80 ms`, 190 draws, 0 помилок.
  - Workspace Split View (1920×1080, 60 Hz VSync): **60.3 FPS**, avg `16.58 ms`, `p95 16.80 ms`, 232 draws, 0 помилок.
- **Реліз v1.0 після фінальних правок 3D (13.12, замір Codex у PR #136):** Define 7 Compact + RTX 5080 + LF III 240, «Ізометрія», 1440 px, RTX 2070 — `p95 16.7 ms`, 76 мешів у збірці.
- **SwiftShader CPU fallback (без GPU, 1280×720):** **2 FPS** (`584.7–606.9 ms`), 0 помилок; `reducedMotion` переводить 3D в on-demand без зниження Ultra-якості.
- **NFR05 (живий аудит):** `Alt+1/2`, `Escape`, `Enter`, `Tab`/`Shift+Tab` (18/18 Studio, 20/20 Workspace, 0 пасток, 100% `:focus-visible` `outline: 2px solid`); WCAG 2.1 AA контраст перевірено на **248** текстових вузлах (**0 порушень**, Studio min `5.72:1`, Workspace/Guide min `4.72:1`). Пізніший аудит axe (PR #82) не визначив фон для частини елементів на багатошарових поверхнях — їх треба перевірити вручну.

---

## Слайд 11 — Тестування та контроль якості
- **`core/` (Java 21):** 98 вихідних Java-файлів, **22 тест-класи**, **200 тестів** (`CompatibilityEngineTest`, `CompatibilityRulesTest`, `BudgetEvaluatorTest`, `LocalPriceTest`, `RecommendationTest`, `UmlConsistencyTest`, `StrictJsonRegressionTest` та ін.).
- **`desktop-api/` (Spring Boot):** 18 вихідних Java-файлів, **5 тест-класів**, **27 тестів** (`DesktopApiIntegrationTest`, `ApiGuardFilterTest`, `NoOutboundNetworkTest`, `StdinWatchdogTest`).
- **`desktop/` (Electron + React 19 + TS):** **16 наборів Vitest (146 тестів)**, зокрема матриця 3D-зіткнень на 180 збірок, та **12 наскрізних сценаріїв** на справжніх Electron + Java за вимогами PRD. Усі числа — прогін на релізному коміті `1792758` 13.12.2026, 0 збоїв. Скріншоти на слайдах 1, 6–8 отримано з production-збірки релізу v1.0.
- **`packaging/`:** Windows portable zip (`build-portable.sh`) та NSIS installer (`forge.nsi` + `test_uninstall_manifest.py`).
- **Процес:** двоступеневе незалежне рев’ю (внутрішнє + зовнішнє іншим агентом: Codex або Claude) із регресійними тестами для знайдених дефектів.

---

## Слайд 12 — Обмеження та наступний етап (B1 / B2)
- **Чесні обмеження v1.2:** орієнтовна 3D-геометрія (не CAD/CFD), локальні/ручні ціни без живого скрейпінгу, FR14 порівнює специфікації каталогу (не ігровий FPS), замір Windows iGPU виконується на цільовій Windows-машині (не фабрикується).
- **Точки розширення (закладені в архітектурі):**
  - **B1 (живі ціни, не реалізовано):** у домені є інтерфейс `PriceBook` (роль `PriceProvider` з PRD) та джерела `LIVE`/`STALE`; живого адаптера немає.
  - **B2 (AI-асистент Qwen + сервер, не реалізовано):** є лише офлайн-протестований контракт стану сервера `ua.forge.core.network` (`ServerHealth`, `HealthClassifier`); сервер, тунель, автентифікація та інструменти асистента — наступний етап.
