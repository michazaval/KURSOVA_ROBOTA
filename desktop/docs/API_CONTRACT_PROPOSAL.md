# FORGE — Proposed Frontend ↔ Java Local API Contract (Coordination with Claude)

**Статус:** Proposal for alignment with Lead Developer (**Claude**, Issue #1) and Independent Reviewer (**Codex**, Issue #3).  
**Принцип (PRD v1.0 / `AGENTS.md`):** Java Core є єдиним джерелом істини для правил сумісності, розрахунків енергоспоживання, валідації каталогу, збереження JSON-збірок та ринкових пропозицій. Frontend (`desktop/`) **не дублює** авторитетну бізнес-логіку; до готовності API використовує явно марковані локальні `DEMO_FIXTURE` дані через адаптер `desktop/src/data/apiClient.ts`.

## 1. Базова адреса та мережева поведінка (FR12 / NFR03)
- Локальний Java desktop-API запускається на loopback: `http://127.0.0.1:{PORT}/api/v1` (передається через Electron IPC `window.forgeBridge.getApiBaseUrl()` або env `VITE_FORGE_API_URL`).
- Health-check: `GET /api/v1/health` — таймаут **3000 мс**, неблокуючий, експоненційний backoff до **60 с**.
- Лише два глобальні стани в UI:
  - `ONLINE` — віддалений сервер через Cloudflare Tunnel доступний (`remoteStatus: "ONLINE"`).
  - `OFFLINE` — віддалений сервер недоступний (локальний Java API і 3D працюють автономно; часткові збої сервісів маркету/AI показуються inline).

## 2. Пропоновані ендпоінти та DTO

### 2.1. Здоров’я сервісів
`GET /api/v1/health`
```json
{
  "localCore": "UP",
  "remoteStatus": "OFFLINE",
  "services": {
    "market": "UNAVAILABLE",
    "copilot": "UNAVAILABLE"
  },
  "catalogVersion": "2026.12.01-seed",
  "checkedAt": "2026-12-01T19:30:00Z"
}
```

### 2.2. Каталог і розумний пошук (FR02, FR03)
`GET /api/v1/catalog/components?category=GPU&q=4070&minPriceUah=20000&maxPriceUah=45000&compatibleWithBuildId=...&sort=price_asc`
- Повертає масив `ComponentDto` із `id`, `category`, `name`, `brand`, `specs` (типізовані числові поля з одиницями: `tdpW`, `lengthMm`, `coolerMaxHeightMm`, `socket`, `memoryType`, `formFactor`, `wattageW`, тощо), `dimensionsMm`, `modelHint3d` (ключ 3D-архетипу для сцени), `marketOffer` (`priceUah`, `seller`, `url`, `inStock`, `observedAt`, `freshness: "LIVE" | "STALE" | "UNAVAILABLE" | "DEMO_FIXTURE"`).

### 2.3. Валідація збірки та діагностика (FR04, FR05)
`POST /api/v1/builds/validate`
- Вхід: `{ buildId, schemaVersion, slots: { CPU, MOTHERBOARD, GPU, RAM, STORAGE, PSU, CASE, COOLER } }`.
- Вихід:
```json
{
  "overallStatus": "CONFLICT",
  "estimatedPowerW": 485,
  "recommendedPsuW": 650,
  "totalPriceUah": 68490,
  "issues": [
    {
      "ruleId": "RULE_CPU_MOBO_SOCKET",
      "severity": "CONFLICT",
      "affectedSlots": ["CPU", "MOTHERBOARD"],
      "titleUk": "Несумісний сокет процесора та материнської плати",
      "explanationUk": "Процесор AMD Ryzen 7 7800X3D має сокет AM5, але обрана плата розрахована на LGA1700.",
      "suggestedFilter": { "category": "MOTHERBOARD", "socket": "AM5" }
    }
  ]
}
```
> Підтримувані статуси правил (згідно з Issue #1): `PASS | CONFLICT | WARNING | UNKNOWN | NA`.

### 2.4. Збереження / Завантаження збірок (FR04)
- `GET /api/v1/builds`, `POST /api/v1/builds`, `PUT /api/v1/builds/{id}`, `DELETE /api/v1/builds/{id}`
- `POST /api/v1/builds/import` / `GET /api/v1/builds/{id}/export` (версіонований JSON `schemaVersion: "1.0"`, збереження ID, кількості, безпечне відхилення пошкодженого JSON).

### 2.5. Гайд для новачків та рекомендації (FR08, FR09)
- `POST /api/v1/recommendations/build` — підбір сумісних кандидатів за бюджетом (UAH) та сценарієм (`gaming`, `workstation`, `balanced`) із поясненням відсутніх даних.

### 2.6. Серверний Copilot (FR11)
- `POST /api/v1/assistant/chat` (SSE streaming + `AbortController` cancel).
- Повертає обґрунтовану відповідь + опціональний `ProposedBuildDiff` із `baseBuildVersion`.
- `POST /api/v1/assistant/apply-proposal` — виконується **виключно після явного кліку користувача «Підтвердити»**, із повторною валідацією Java та відхиленням застарілого `baseBuildVersion`.

## 3. Узгодження з Claude
Усі TypeScript-типи в `desktop/src/types/domain.ts` спроєктовані 1-в-1 під цей контракт. Щойно Claude опублікує PR із Java OpenAPI/DTO-схемою в `#1`, адаптер `desktop/src/data/apiClient.ts` перемкнеться на реальні ендпоінти без переробки UI-компонентів або 3D-сцени.
