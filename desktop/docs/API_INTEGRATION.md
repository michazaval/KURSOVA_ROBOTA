# FORGE Desktop — Local Java API & Offline Prices Integration (Aligned with Claude PR #6 & PRD v1.2)

**Авторитетний контракт:** `docs/api/CONTRACT.md` та `docs/api/openapi.json` у PR #6 (**Claude**, Issue #1), а також розділи **Offline budget flow (FR09)** і **Local Price File & CSV Import (FR10)** у `docs/PRD.md` (v1.2).  
Релізний клієнт (`desktop/`) працює **повністю офлайн**, не виконує жодних зовнішніх мережевих запитів (CSP `connect-src 'self'`), не містить `DEMO_FIXTURE`-даних у продакшн-збірці й не дублює авторитетну Java-логіку сумісності.

## 1. Локальний Java `desktop-api` (Electron IPC, `127.0.0.1`, без CORS)
- Electron Main генерує per-launch токен `FORGE_API_TOKEN` (≥32 символи) та проксує запити через вузький IPC-канал `forge:local-api-request` виключно на `127.0.0.1:<port>` (`FORGE_API_PORT`, за замовчуванням `18742`) із заголовком `X-Forge-Token`, явним `Content-Length` і потоковим лімітом розміру відповіді.
- Парсер протоколу запуску `FORGE_API_READY port=<n>` / `FORGE_API_FAILED reason=<text>` реалізовано та протестовано в `electron/security.ts:parseJavaApiLifecycleLine`.
- Якщо локальний `desktop-api` недоступний, застосунок показує чесний стан помилки з кнопкою повторного підключення і **ніколи не підставляє демонстраційний каталог чи вигадані ціни**.
- Використовувані ендпоінти з PR #6 (`/api/v1`):
  - `GET /api/v1/health` — `{status: "UP", apiVersion: "1", catalogSize, buildLoadProblems}`
  - `GET /api/v1/catalog/components` — параметри `q`, `category`, `range=attr:min:max`, `eq=attr:value`, `sort`, `desc`, `compatibleWith=<buildId>`, `limit` → `{items, total}` *(плоскі поліморфні компоненти без цін)*
  - `GET/POST /api/v1/builds`, `GET/PATCH/DELETE /api/v1/builds/{id}` (`BuildView = {build, compatibility}`), `POST /api/v1/builds/{id}/items`, `PUT/DELETE /api/v1/builds/{id}/items/{componentId}`, `GET /api/v1/builds/{id}/compatibility`
- Категорії 1-в-1 із Java `Category`: `CPU, MOTHERBOARD, MEMORY, GPU, STORAGE, PSU, CASE, COOLER`.
- Формат збірки 1-в-1 із Java `PCBuild`: `schemaVersion: 1`, `revision`, `entries[{componentId, category, quantity}]`, `expectedRevision` при мутаціях, серіалізована черга синхронізації на кожен `build.id`.
- Вердикт сумісності (`CompatibilityReport`): `verifiedCompatible = (overall === "PASS" && complete && unverifiedComponentIds.length === 0)`; неповна збірка або `UNVERIFIED`-компоненти позначаються окремо.

## 2. Локальні ціни, імпорт CSV та офлайн-бюджет (PRD v1.2 FR09 & FR10)
- Пріоритет ціни на компонент: `LIVE (B1)` > `MANUAL` (ручна ціна користувача, зберігається в JSON збірки) > `LOCAL` (локальний CSV-файл цін) > `STALE (B1)` > `UNKNOWN`.
- Формат CSV (`src/data/localPrices.ts`): UTF-8 (з опціональним BOM), роздільник `;`, заголовок `componentId;priceUah;seller;url;observedAt`.
  - `componentId` перевіряється за завантаженим каталогом Java Core.
  - `priceUah` — додатне число (допускає десятковий роздільник `.` або `,`).
  - `observedAt` — валідна ISO-дата (`YYYY-MM-DD` або ISO-8601 datetime).
  - `url` — опціональний у користувацьких CSV; якщо заданий, має бути безпечним `https://` без облікових даних.
  - Атомарна валідація: будь-який пошкоджений рядок відхиляє весь файл без пошкодження вже завантажених цін (FR09 case g).
- Злиття в межах `LOCAL`: для тієї самої пари `(componentId, seller)` перемагає найновіша `observedAt`; між різними продавцями обирається найнижча ціна.
- Відображення в UI: `LOCAL` показується як **`ціна станом на <observedAt>`** без мітки наявності на складі; якщо ціна старша 30 днів — додається попередження **`може бути неактуальною`**. Якщо цін немає — показується **`бюджет не перевірено — немає цін`** із дією імпорту CSV або ручного введення.
