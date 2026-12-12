# FORGE — Ultra-Only 3D Performance Plan & Profiling Report (NFR01)

**Обмеження PRD v1.2 (NFR01 / `docs/DESIGN.md`):**
- Рендеринг **строго Ultra** — жодних пресетів Eco/Balanced/Low або ручного перемикача якості.
- Цільовий орієнтир: **60 FPS** на узгодженому еталонному Windows-обладнанні (не універсальна обіцянка на будь-якому ПК).
- Профілювання та чесна фіксація реальних показників: FPS, frame time (avg / p95 мс), draw calls, кількість трикутників, GPU renderer, роздільна здатність, стан сцени.

## 1. Архітектурні оптимізації Ultra без втрати якості
1. **Процедурний PMREM Studio Environment:** одноразово згенерований `PMREMGenerator` з 6 студійними софтбоксами (фізично коректні відблиски на анодованому алюмінії та загартованому склі, ~0.4 МБ VRAM).
2. **`THREE.InstancedMesh` для повторюваної мікрогеометрії:** лопаті вентиляторів, ребра радіатора GPU, VRM-ребра/дроселі/конденсатори, фронтальні рейки корпусу.
3. **Статичний draw-call batching per-slot (`batchStaticMeshes` / `mergeGeometries`, #32):** усередині кожного вузла збірки (`CASE`, `MOTHERBOARD`, `CPU`, `MEMORY`, `STORAGE`, `GPU`, `COOLER`, `PSU`) та окремо для знімного скла (`glassPanel`) усі статичні меші з однаковим матеріалом і shadow-прапорцями об’єднуються в єдину `BufferGeometry`. Зберігається 100% Ultra-деталізація (включно з новими FR13 елементами: верхній I/O-кластер USB-C/USB-A, кабельні заглушки, 8-pin EPS, M.2-щиток, SATA-порти, 12V-2x6 конектор та PCIe edge), індивідуальна підсвітка слотів, Exploded View і обертання роторів вентиляторів.
4. **Керований DPR:** `Math.min(window.devicePixelRatio, 2)` — бритвена чіткість без надмірного overdraw.
5. **Акуратні тіні та телеметрія без пропусків:** `PCFSoftShadowMap` 2048×2048 від ключового студійного світла; вікно телеметрії приймає кадри до `2000 мс` (відсікає лише паузи згорнутої вкладки, але чесно фіксує повільні iGPU/програмні кадри).
6. **Чисте звільнення ресурсів:** повний `dispose()` геометрій/матеріалів/текстур/render target при заміні вузла або демонтажі сцени.

## 2. Еволюція Draw Calls у повній 8-компонентній Ultra-сцені
| Етап | Hero Draw Calls (вкл. shadow + bloom) | Exploded / Interior Draw Calls | Зміна vs старт |
|---|---:|---:|---:|
| M1 початковий прототип (до інстансингу) | 964 | 609 | — |
| M1 після `InstancedMesh` (2026-12-01) | 559 | — | −42.0% |
| **#32 після `batchStaticMeshes` + FR13 polish (2026-12-02)** | **246** | **216** | **−74.5% (Hero) / −64.5% (Interior)** |

*(У 246 draw calls входить повний кадр: 2048×2048 shadow pass + HalfFloat 4× MSAA main pass + UnrealBloomPass + OutputPass; кількість статичних/динамічних мешів у самій збірці ПК — <85 замість >165.)*

## 3. Зафіксовані реальні виміри (#32, Electron 45, 2026-12-02)

- **Тестовий хост:** Ubuntu Linux (`x86_64`), AMD Ryzen 7 5800X (8C/16T), **NVIDIA GeForce RTX 2070 8GB**, 15 GiB RAM.
- **Середовище:** Electron 45.5.0 (`dist/` production bundle, **строго ULTRA**: HalfFloat 4× MSAA + `UnrealBloomPass` + 2048×2048 `PCFSoftShadowMap` + PMREM Studio HDRI), повна флагманська 8-компонентна збірка (Ryzen 9 7950X + ROG Strix RTX 4090 + Lian Li O11 EVO + ARCTIC AIO 360 + 64GB DDR5).
- **Увага:** CPU, GPU та корпус цієї сцени є лише в тестових фікстурах (`src/__tests__/testFixtures.ts`), у поставляємому каталозі їх немає. Числа таблиць 3.1–3.2 і розділу 2 стосуються тестової сцени; заміри на релізному каталозі — нижче.

### 3.1 Дискретний GPU (NVIDIA GeForce RTX 2070 8GB, OpenGL 4.5.0)
| Сцена | Viewport / Canvas | Режим VSync | Середній FPS | Frame Time (avg) | Frame Time (p95) | Draw Calls | Трикутники | Помилки консолі |
|---|---|---|---:|---:|---:|---:|---:|---:|
| Studio — Hero (`01 Obsidian`) | 1440×900 (`1440×815 @1x`) | 144 Hz | **142 FPS** | **7.1 ms** | **7.0 ms** | **246** | 94 328 | 0 |
| Studio — Exploded + Interior (скло знято) | 1440×900 (`1440×815 @1x`) | 144 Hz | **139 FPS** | **7.2 ms** | **7.0 ms** | **216** | 91 592 | 0 |
| Studio — Hero (`01 Obsidian`, Full HD) | 1920×1080 (`1920×995 @1x`) | 144 Hz | **144 FPS** | **7.0 ms** | **7.0 ms** | **246** | 94 328 | 0 |
| Studio — Exploded + Interior (Full HD) | 1920×1080 (`1920×995 @1x`) | 144 Hz | **144 FPS** | **6.9 ms** | **7.0 ms** | **216** | 91 592 | 0 |
| Studio — Continuous Orbit + Exploded View | 1440×900 (`1440×815 @1x`) | 60 Hz X11 | **60.1 FPS** | **16.65 ms** | **16.80 ms** | **190** | 85 128 | 0 |
| Workspace — Split View (перемикання категорій) | 1440×900 (`1440×815 @1x`) | 60 Hz X11 | **60.1 FPS** | **16.65 ms** | **16.80 ms** | **232** | 91 968 | 0 |
| Studio — Continuous Orbit + Exploded (Full HD) | 1920×1080 (`1853×926 @1x`) | 60 Hz X11 | **60.1 FPS** | **16.65 ms** | **16.80 ms** | **238** | 93 392 | 0 |
| Workspace — Split View (Full HD) | 1920×1080 (`1853×926 @1x`) | 60 Hz X11 | **60.3 FPS** | **16.58 ms** | **16.80 ms** | **232** | 91 968 | 0 |

### 3.1а Релізний каталог (незалежний замір reviewer-2, 2026-12-03)
Та сама машина (RTX 2070, Ryzen 7 5800X, Linux), Electron із production-збіркою та справжнім Java API; гілка зі злитим `develop` `7453b29`. Збірка — результат підбору «GAMING» без цін: Ryzen 9 7900X Box, ROG STRIX B650E-E, 64 GB DDR5, 990 PRO 4 TB, Torrent Black Solid, RTX 5080 VENTUS 3X, Arctic Freezer 36, RM850e. Значення з телеметрії застосунку, дисплей 60 Hz; розмір вікна задано емуляцією.

| Сцена | Вікно / Canvas | FPS | Frame Time (avg) | Frame Time (p95) | Draw Calls | Трикутники |
|---|---|---:|---:|---:|---:|---:|
| Studio — Hero | 1440×900 / 1440×844 | 60 | 16.7 ms | 16.7 ms | 234 | 98 444 |
| Studio — Exploded | 1440×900 / 1440×844 | 60 | 16.7 ms | 16.8 ms | 226 | 97 508 |
| Studio — Hero | 1920×1080 / 1920×1024 | 59 | 16.9 ms | 16.8 ms | 234 | 98 444 |
| Studio — Exploded | 1920×1080 / 1920×1024 | 60 | 16.7 ms | 16.8 ms | 226 | 97 508 |

### 3.2 Нижня межа / Програмний CPU fallback без GPU (`SwiftShader Vulkan 1.3.0`)
| Сцена | Viewport / Canvas | Середній FPS | Frame Time (avg) | Frame Time (p95) | Draw Calls | Трикутники | Помилки консолі |
|---|---|---:|---:|---:|---:|---:|---:|
| Studio — Hero (CPU SwiftShader) | 1280×720 (`1280×635 @1x`) | **2 FPS** | **584.7 ms** | **766.6 ms** | **246** | 94 328 | 0 |
| Studio — Exploded + Interior (CPU SwiftShader) | 1280×720 (`1280×635 @1x`) | **2 FPS** | **606.9 ms** | **866.7 ms** | **216** | 91 592 | 0 |

### 3.3 Висновки та перевірка доступності (NFR01 + NFR05)
- На дискретному GPU класу RTX 2070 (1080p, 144 Hz / 60 Hz VSync) Ultra-сцена стабільно тримає частоту оновлення дисплея (**144 FPS / p95 7.0 ms** у 144 Hz; **60.1–60.3 FPS / p95 16.80 ms** під час безперервного Orbit + Exploded та Workspace Split View у 60 Hz) із нулем помилок консолі.
- На чисто програмному рендері без апаратного GPU (SwiftShader CPU) Ultra 4× MSAA + Bloom очікувано дає **~2 FPS** (~585–607 ms/кадр), проте інтерфейс не падає, телеметрія коректно звітує фактичний час кадру, а перемикач доступності **«Зменшений рух»** (`reducedMotion`) переводить 3D-рендер у режим on-demand (перемальовування лише при взаємодії) без зміни Ultra-якості.
- **NFR05 (живий аудит Electron 45.5.0, 2026-12-03):** нативні клавіатурні події (`Alt+1/2`, `Escape`, `Enter`, `Tab`/`Shift+Tab` — 18/18 унікальних елементів у Studio та 20/20 у Workspace, 0 пасток фокуса, 100% `:focus-visible` мають `outline: 2px solid`), WCAG 2.1 AA контраст перевірено на **248** видимих текстових вузлах (Studio min `5.72:1`, Workspace/Guide min `4.72:1`, **0 порушень** < 4.5:1).
- Окремі виміри на еталонному Windows-обладнанні з інтегрованим GPU (Intel Iris Xe / AMD Radeon iGPU) мають бути доповнені після збірки Windows portable zip на цільовій машині Windows — дані для Windows iGPU **не фабрикуються**.
