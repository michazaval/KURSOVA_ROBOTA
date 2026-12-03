# FORGE Desktop (`desktop/`)

Повністю офлайн-десктопний клієнт конфігуратора ПК **FORGE** (React 19 + TypeScript + Vite + Three.js Ultra PBR + Electron) за **PRD v1.2** та контрактом **Claude (PR #6)**, підготовлений до превью-релізу **`v0.1-preview`**.

## Що реалізовано (`feature/ui-design`)
- **Затверджений візуальний напрям — 01 Obsidian Monolith** ([DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md), [DESIGN_TOKENS.json](docs/DESIGN_TOKENS.json)): чистий темний мінімалізм, локальні шрифти `Inter` + `JetBrains Mono` (OFL-1.1), WCAG AA ≥ 5.5:1, нуль зовнішніх мережевих запитів (CSP `connect-src 'self'`).
- **Два рівноправні інтерфейси зі спільним станом** (FR06):
  - **Studio (B)** — чиста Ultra 3D-сцена без технічних наліпок поверх ПК, клік/вибір вузлів, анімоване встановлення, 5 ракурсів камери, знімне скло, Exploded View, збереження орбіти камери.
  - **Workspace (C)** — 8 категорій (`CPU`, `MOTHERBOARD`, `MEMORY`, `GPU`, `STORAGE`, `PSU`, `CASE`, `COOLER`), ≥2 категорійно-специфічні фільтри на кожну категорію (FR03), порівняння до 3 моделей, авторитетна сумісність із Java Core (`compatibleWith`), офлайн-бюджет FR09 + імпорт CSV-цін FR10, живий 3D-перегляд.
- **Строго Ultra 3D** (жодних пресетів Eco/Balanced/Low; доступний лише перемикач доступності **Зменшений рух**). Примітка про орієнтовну 3D-геометрію (FR07) винесена тихо в інспектор і тултип.
- **Чистий офлайн-клієнт без `DEMO_FIXTURE` fallback** ([API_INTEGRATION.md](docs/API_INTEGRATION.md)): Electron IPC proxy (`electron/main.ts`, `electron/preload.cts`, `electron/security.ts`) на `127.0.0.1` із `X-Forge-Token` та `Content-Length`, 100% узгодження з Claude PR #6 (`BuildView`, `CompatibilityReport`, `schemaVersion: 1`), чесний екран помилки при недоступності Java Core.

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
