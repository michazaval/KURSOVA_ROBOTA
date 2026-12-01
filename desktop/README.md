# FORGE Desktop (`desktop/`)

Інтерактивний десктопний клієнт конфігуратора ПК **FORGE** (React 19 + TypeScript + Vite + Three.js Ultra PBR + Electron).

## Що реалізовано на етапі M1 (`feature/ui-design`)
- **Три живі візуальні концепти** в межах затвердженого напряму *Apple Premium + Cinematic / Engineering Analytics* ([DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md), [DESIGN_TOKENS.json](docs/DESIGN_TOKENS.json)):
  - `01` **Obsidian Monolith**
  - `02` **Titanium Atelier**
  - `03` **Kinetic Telemetry**
- **Два рівноправні інтерфейси зі спільним станом** (FR06):
  - **Studio (B)** — центральна інтерактивна 3D-сцена ПК, клік/вибір вузлів, анімоване встановлення, пресети камери, знімна скляна панель, Exploded View, підсвітка конфліктів, телеметрія FPS.
  - **Workspace (C)** — багатокритеріальний каталог, пошук і діапазони, порівняння до 3 компонентів, дерево діагностики та живий 3D-перегляд із розгортанням у Studio.
- **Строго Ultra 3D** (жодних пресетів Eco/Balanced/Low; доступний лише перемикач доступності **Зменшений рух**).
- **Режими Новачок / Експерт** (FR08): офлайн-майстер першої збірки з поясненнями та глосарієм термінів.
- **Межа з Java API (координація з Claude, Issue #1):** усі локальні дані каталогу, діагностики та цін у цьому прототипі явно марковані як `DEMO_FIXTURE` і підключені через адаптер `src/data/apiClient.ts` (автоматичний неблокуючий health-check із таймаутом 3 с та експоненційним backoff до 60 с, два стани `ONLINE` / `OFFLINE`).
- **Electron security baseline (NFR04):** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, allowlist зовнішніх HTTPS-посилань у `electron/main.ts` та `electron/preload.ts`.

## Локальний запуск і перевірка

```bash
cd desktop
npm install
npm run dev          # Веб-режим розробки (Vite)
npm run typecheck    # Перевірка TypeScript (renderer + electron)
npm run test         # Unit-тести (Vitest)
npm run build        # Production-збірка renderer + Electron TS
```

## Документація дизайну
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) — 3 візуальні концепти, матриця порівняння, архітектура Studio / Workspace
- [docs/DESIGN_TOKENS.json](docs/DESIGN_TOKENS.json) — дизайн-токени
- [docs/MOTION_STORYBOARD.md](docs/MOTION_STORYBOARD.md) — хореографія анімацій і політика Reduced Motion
- [docs/API_CONTRACT_PROPOSAL.md](docs/API_CONTRACT_PROPOSAL.md) — пропозиція DTO/ендпоінтів для узгодження з Claude
- [docs/PERFORMANCE_PLAN.md](docs/PERFORMANCE_PLAN.md) — план Ultra-продуктивності та реальні заміри
- [../assets/PROVENANCE.md](../assets/PROVENANCE.md) — реєстр походження і ліцензій 3D-асетів
