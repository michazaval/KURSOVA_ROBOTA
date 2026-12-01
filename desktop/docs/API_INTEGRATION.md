# FORGE Desktop — Java API & Connectivity Integration (Aligned with Claude PR #6 & PRD v1.1)

**Авторитетний контракт:** `docs/api/CONTRACT.md` та `docs/api/openapi.json` у PR #6 (**Claude**, Issue #1), а також розділи **Offline budget flow (FR09)** і **Connectivity validation (FR12)** у `docs/PRD.md` (v1.1).  
Frontend (`desktop/`) не підтримує паралельний контракт і не дублює авторитетну Java-логіку.

## 1. Локальний Java desktop-api (Electron IPC, без CORS)
- Electron Main генерує per-launch токен `FORGE_API_TOKEN` (≥32 символи), очікує рядок `FORGE_API_READY port=<n>` (парсер `electron/security.ts:parseJavaApiLifecycleLine`) та проксує запити через вузький IPC-канал `forge:local-api-request` на `127.0.0.1:<port>` із заголовком `X-Forge-Token` і явним `Content-Length`.
- Використовувані ендпоінти з PR #6 (`/api/v1`):
  - `GET /api/v1/health` — `{status, apiVersion, catalogSize, catalogRecoveryNote, buildLoadProblems}`
  - `GET /api/v1/catalog/components` — параметри `q`, `category`, `range=attr:min:max`, `eq=attr:value`, `sort`, `desc`, `compatibleWith=<buildId>`, `limit` → `{items, total}` *(компоненти не містять цін; пропозиції є окремою моделлю)*
  - `GET/POST /api/v1/builds`, `GET/PATCH/DELETE /api/v1/builds/{id}` (`BuildView = {build, compatibility}`), `POST /api/v1/builds/{id}/items`, `PUT/DELETE /api/v1/builds/{id}/items/{componentId}`, `GET /api/v1/builds/{id}/compatibility`, `GET /api/v1/builds/{id}/export`, `POST /api/v1/builds/import`
- Категорії 1-в-1 із Java `Category`: `CPU, MOTHERBOARD, MEMORY, GPU, STORAGE, PSU, CASE, COOLER`.
- Формат збірки 1-в-1 із Java `PCBuild`: `schemaVersion: 1`, `revision`, `entries[{componentId, category, quantity}]`, `expectedRevision` при мутаціях.
- Вердикт сумісності (`CompatibilityReport`): збірка показується сумісною **лише при `verifiedCompatible === true` (`overall === "PASS" && complete`)**; при непорожньому `unverifiedComponentIds` додається кваліфікатор про неперевірені специфікації.

## 2. Віддалений сервер і FR12a / FR12c (`src/data/connectivity.ts`)
- Ендпоінт: `GET https://api.zalupagriz.dev/api/v1/health?_t=<ts>`, `redirect: 'manual'`, `cache: 'no-store'`, таймаут `3000 мс`.
- Статус `ONLINE` виставляється **виключно** при HTTP `200`, `Content-Type` = `application/json` (без урахування параметрів на кшталт `charset`) та точному JSON `{"service":"forge-server","apiVersion":1,"status":"ok"|"degraded","serverTime":"<ISO-8601>","services":{"market":"ok"|"down","assistant":"ok"|"down"}}`.
- `status: "degraded"` залишається `ONLINE` із показом стану сервісів inline.
- Будь-які Cloudflare 502/530/1xxx HTML/text-помилки, 3xx редиректи, HTTP 429, невалідний JSON або сторонній `service` класифікуються як `OFFLINE` (`unreachable` / `invalid_response`).
- Непідтримуваний `apiVersion` → `OFFLINE (incompatible)`, повторні запити зупиняються до перезапуску, UI просить оновити застосунок.

## 3. Офлайн-бюджет і джерела цін (PRD v1.1 FR09)
- Пріоритет ціни на компонент: `LIVE` (лише ONLINE) > `MANUAL` (внесена користувачем разом із `enteredAt`, зберігається у JSON збірки) > `STALE` (кешований знімок з `observedAt`) > `UNKNOWN`.
- Демо-фікстури M1 явно марковані `DEMO_FIXTURE` / `UNVERIFIED` і не видаються за живі або кешовані ринкові ціни.
