# FORGE — Презентація для захисту курсового проєкту (12 слайдів)

> **Візуальний стиль:** `01 Obsidian Monolith` (інтерактивна HTML-версія: [presentation.html](presentation.html)).  
> **Мова:** українська. Усі скриншоти та числові показники отримані з реальних збірок і прогонів репозиторію `michazaval/KURSOVA_ROBOTA`.

---

## Слайд 1 — Титульний: FORGE
- **Назва:** FORGE — інтерактивний офлайн-конфігуратор ПК з Ultra 3D та Java-ядром (PRD v1.2).
- **Стек:** Java 21 (ООП-ядро) · Spring Boot (локальний loopback API) · Electron 45 + React 19 + TypeScript + Three.js Ultra.
- **Ключовий візуал:** [`assets/01-studio-hero.png`](assets/01-studio-hero.png) (Electron 45.5.0 зі збірки PR #44/#59, RTX 2070, 8/8 компонентів, 60 FPS / 16.7 ms, 246 draws, 94 328 tris, Ultra 4× MSAA).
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
- **Шар 3 — `core/` (Java 21, 93 Java-файли):** чистий ООП-домен без UI та мережі, версіонований JSON (`schemaVersion: 1`), `AtomicFiles` (`tmp → fsync → rename`).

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
- **Рекомендації та апгрейди (FR09 / FR14):** `CompatibleFirstStrategy` (GAMING / WORKSTATION / BALANCED) та `UpgradeAdvisor` (PR #57, задача #52; ще не в `develop`) — до 3 сумісних однокомпонентних замін за прозорим індексом `gainPercent / 1 000 ₴` лише за відомими цінами без припущення перепродажу старої деталі.

---

## Слайд 6 — Інтерфейс «Студія» та Ultra 3D (FR06 / FR07 / FR13)
- **Візуал:** [`assets/02-studio-exploded.png`](assets/02-studio-exploded.png) (режим *Розбір / Exploded View* зі збірки PR #44/#59, 226 draw calls, 92 336 трикутників, 60 FPS).
- **Рендеринг строго Ultra:** HalfFloat 4× MSAA, `UnrealBloomPass`, 2048×2048 `PCFSoftShadowMap`, процедурний PMREM Studio HDRI (~0.4 МБ VRAM).
- **Деталізація FR13:** OLED-помпа СВО, ребра GPU, кабель 12V-2x6 із гребінками, PCIe edge, VRM-дроселі, M.2 щиток, верхній I/O кластер.
- **Чесна примітка (FR07):** «3D-геометрія орієнтовна» в інспекторі.

---

## Слайд 7 — Інтерфейс «Робоча область», каталог, бюджет і ціни
- **Візуал:** [`assets/03-workspace-catalog.png`](assets/03-workspace-catalog.png) (Workspace Split View, фільтри, `Java FR09` бюджет, локальні ціни, компактний 3D-перегляд).
- **Курований каталог та фільтри (FR03):** 61 верифікований компонент у `data/catalog/catalog.json` (PR #37), ≥2 специфічні технічні фільтри для кожної з 8 категорій + сортування + порівняння до 3 моделей.
- **CRUD каталогу (FR02):** типізовані форми додавання/редагування та атомарний імпорт/експорт JSON (PR #43).
- **Бюджет і ціни (FR09 / FR10):** чесний `Java FR09` вердикт із датою, ручна ціна в Studio й Workspace, розбивка продавців `GET /api/v1/prices/{componentId}`.

---

## Слайд 8 — Жива діагностика конфліктів (FR05) та апгрейди (FR14)
- **Візуал 1:** [`assets/04-diagnostics-conflict.png`](assets/04-diagnostics-conflict.png) — конфлікт сокетів `LGA1700` vs `AM5` із червоним підсвічуванням CPU та материнської плати у 3D та поясненням українською.
- **Візуал 2:** [`assets/05-upgrades-fr14.png`](assets/05-upgrades-fr14.png) — панель пропозицій апгрейду FR14 (PR #59, задача #54) у режимі «Попередній макет» до злиття PR #57 (#52): на скриншоті показана пропозиція `#1 ВІДЕОКАРТА` (`RTX 4070 SUPER FE → RTX 4090 OC`, `VRAM 12 → 24 ГБ`, джерело ціни, «Застосувати» / «Скасувати»). Панель підтримує до 3 сумісних замін, «Повернути» після застосування та DTO/парсер, узгоджені 1-в-1 із `UpgradeResult`/`UpgradeProposal` (PR #57).

---

## Слайд 9 — План живої демонстрації (3 бюджети)
1. **Сценарій 1 — Базовий (~40–55 тис. ₴):** режим «Новачок» → офлайн-гід + рекомендація `BALANCED` → імпорт локального CSV цін → перевірка `FITS` із датою + відхилення пошкодженого CSV без втрати попередніх цін.
2. **Сценарій 2 — Ігровий (~85–100 тис. ₴):** `Ryzen 7 7800X3D + RTX 4070 SUPER` → навмисний `CONFLICT` сокета з червоною 3D-підсвіткою → ручна ціна + розбивка продавців.
3. **Сценарій 3 — Робоча станція (150+ тис. ₴):** `Ryzen 9 7950X + RTX 4090 + 64 ГБ DDR5 + AIO 360` → режим *Exploded View* → панель апгрейду FR14 → експорт/імпорт JSON збірки повністю офлайн.

---

## Слайд 10 — Реальні заміри продуктивності (NFR01) та доступності (NFR05)
- **Оптимізація Ultra без втрати якості (`InstancedMesh` на `develop` + `batchStaticMeshes` у PR #44 / #32):** draw calls знижено **964 → 559 (M1) → 246 (PR #44, −74.5%)** у Hero та **609 → 216 (−64.5%)** у Exploded/Interior.
- **RTX 2070 8GB (Electron 45.5.0 `dist/`, гілка `feature/obsidian-polish` PR #44):**
  - 1920×1080 (144 Hz): **144 FPS**, avg `7.0 ms`, `p95 7.0 ms`, 246 draws, 0 помилок.
  - Continuous Orbit + Exploded (1440×900, 60 Hz VSync): **60.1 FPS**, avg `16.65 ms`, `p95 16.80 ms`, 190 draws, 0 помилок.
  - Workspace Split View (1920×1080, 60 Hz VSync): **60.3 FPS**, avg `16.58 ms`, `p95 16.80 ms`, 232 draws, 0 помилок.
- **SwiftShader CPU fallback (без GPU, 1280×720):** **2 FPS** (`584.7–606.9 ms`), 0 помилок; `reducedMotion` переводить 3D в on-demand без зниження Ultra-якості.
- **NFR05 (живий аудит):** `Alt+1/2`, `Escape`, `Enter`, `Tab`/`Shift+Tab` (18/18 Studio, 20/20 Workspace, 0 пасток, 100% `:focus-visible` `outline: 2px solid`); WCAG 2.1 AA контраст перевірено на **248** текстових вузлах (**0 порушень**, Studio min `5.72:1`, Workspace/Guide min `4.72:1`).

---

## Слайд 11 — Тестування та контроль якості
- **`core/` (Java 21):** 93 вихідних Java-файли, **20 JUnit-класів** (`22` файли тестів із хелперами: `CompatibilityEngineTest`, `CompatibilityRulesTest`, `BudgetEvaluatorTest`, `LocalPriceTest`, `RecommendationTest`, `UmlConsistencyTest`, `StrictJsonRegressionTest` та ін.).
- **`desktop-api/` (Spring Boot):** 18 вихідних Java-файлів, **4 тест-класи** (`DesktopApiIntegrationTest`, `ApiGuardFilterTest`, `NoOutboundNetworkTest`, `StdinWatchdogTest`).
- **`desktop/` (Electron + React 19 + TS):** **6 Vitest-наборів (47 тестів)** на базі `develop` → **7 / 50** у PR #44 (`+scene3dBatching`) → **8 / 53** у PR #59 (`+upgradeSuggestions`), плюс `tsc --noEmit`, production build, zero-leaks scan і live Electron smoke test (`FORGE_ELECTRON_SMOKE_OK`).
- **`packaging/`:** Windows portable zip (`build-portable.sh`) та NSIS installer (`forge.nsi` + `test_uninstall_manifest.py`).
- **Процес:** двоступеневе незалежне рев’ю (внутрішнє + зовнішнє Codex) із регресійними тестами для знайдених дефектів.

---

## Слайд 12 — Обмеження та наступний етап (B1 / B2)
- **Чесні обмеження v1.2:** орієнтовна 3D-геометрія (не CAD/CFD), локальні/ручні ціни без живого скрейпінгу, FR14 порівнює специфікації каталогу (не ігровий FPS), замір Windows iGPU виконується на цільовій Windows-машині (не фабрикується).
- **Точки розширення (закладені в архітектурі):**
  - **B1 (живі ціни, не реалізовано):** у домені є інтерфейс `PriceBook` (роль `PriceProvider` з PRD) та джерела `LIVE`/`STALE`; живого адаптера немає.
  - **B2 (AI-асистент Qwen + сервер, не реалізовано):** є лише офлайн-протестований контракт стану сервера `ua.forge.core.network` (`ServerHealth`, `HealthClassifier`); сервер, тунель, автентифікація та інструменти асистента — наступний етап.
