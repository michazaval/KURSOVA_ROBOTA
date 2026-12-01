# FORGE Desktop (`desktop/`)

Десктопний клієнт конфігуратора ПК **FORGE** (React 19 + TypeScript + Vite + Three.js Ultra PBR + Electron) за **PRD v1.1** та контрактом **Claude (PR #6)**.

## Що реалізовано (`feature/ui-design`)
- **Затверджений візуальний напрям — 01 Obsidian Monolith** ([DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md), [DESIGN_TOKENS.json](docs/DESIGN_TOKENS.json)): чистий темний Apple-мінімалізм, локальні шрифти `Inter` + `JetBrains Mono` (OFL-1.1), WCAG AA ≥ 5.5:1.
- **Два рівноправні інтерфейси зі спільним станом** (FR06):
  - **Studio (B)** — чиста Ultra 3D-сцена без технічних наліпок поверх ПК, клік/вибір вузлів, анімоване встановлення, 5 ракурсів камери, знімне скло, Exploded View, збереження орбіти камери.
  - **Workspace (C)** — 8 категорій (`CPU`, `MOTHERBOARD`, `MEMORY`, `GPU`, `STORAGE`, `PSU`, `CASE`, `COOLER`), ≥2 категорійно-специфічні фільтри на кожну категорію (FR03), порівняння до 3 моделей, точні 4 статуси (`PASS` / `WARNING` / `UNKNOWN` / `CONFLICT`), офлайн-бюджет FR09 із ручними цінами та мітками джерел, живий 3D-перегляд.
- **Строго Ultra 3D** (жодних пресетів Eco/Balanced/Low; доступний лише перемикач доступності **Зменшений рух**). Примітка про орієнтовну 3D-геометрію (FR07) винесена тихо в інспектор і тултип.
- **Узгодження з Java API (Claude, PR #6) та FR12a/FR12c** ([API_INTEGRATION.md](docs/API_INTEGRATION.md)): Electron IPC proxy (`electron/main.ts`, `electron/preload.cts`, `electron/security.ts`) із `X-Forge-Token` та парсером `FORGE_API_READY`, сувора валідація `/api/v1/health` (PRD v1.1), `schemaVersion: 1` (`entries[]`, `revision`).

## Локальний запуск і перевірка

```bash
cd desktop
npm install
npm run dev            # Веб-режим розробки (Vite)
npm run typecheck      # Перевірка TypeScript (renderer + electron)
npm run test           # Unit & integration тести (Vitest + jsdom)
npm run build          # Production-збірка (dist/ + out/electron/)
npm run smoke:electron # Реальний запуск Electron у sandbox:true
```
