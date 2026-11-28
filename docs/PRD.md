# FORGE — Product Requirements v0.1
Status: planning baseline, 2026-11-28. Approved directions are recorded here; detailed thresholds and implementation choices remain subject to review.

## Goal
A standalone Windows PC configurator for the coursework «Конфігуратор персонального комп’ютера з перевіркою сумісності комплектуючих». Ukrainian-first UI (proposed), UAH market. Beginners and enthusiasts; no account required for offline core.

## Approved scope
- Two interchangeable interfaces: B Immersive Studio (central interactive 3D PC) and C Workspace (catalog, comparison, analytics and 3D preview). Same build and state; switching loses nothing.
- Premium Apple-inspired minimalism + Cinematic; Engineering for analytical views. Ultimate 3D delivered Basic → Advanced → Ultimate.
- Easy and Expert experiences: guided assembly, glossary, explanations, filters, manual configuration.
- Ultimate catalog: CPU, GPU, motherboard, RAM, storage, PSU, cases, air/AIO cooling, fans, PCIe cards, multi-GPU; later custom water cooling, server hardware, monitors, peripherals, cables/adapters, RGB/fan controllers.
- Compatibility C: hardware, physical, power/thermal estimates, optimization, upgrades, value and conflict resolution. Java authoritative.
- Hybrid Data Engine C: local versioned catalog, permitted external imports, normalization, deduplication, provenance, validation and manual corrections.
- Central Market Server: actual Ukrainian offers, UAH, stock, exact product URLs, timestamps, history and basket comparison where delivery data is known. TELEMART, ROZETKA, Brain, ITbox, COMPX, ARTLINE, Hotline/E-Katalog are candidates, not confirmed integrations.
- Hybrid Intelligence C, server-only Qwen on dedicated RTX 2070. Java tools determine facts; model explains. No local client LLM.
- One physical server for market and assistant, no unnecessary microservices.
- Offline builds, catalog, filtering, compatibility, guides and JSON roundtrip. Cached offers marked stale; live offers and AI gracefully unavailable without server.

## Release gates
P0: install and launch without IDE; usable offline catalog covering standard PC categories; search by multiple criteria/ranges; add/edit/delete/import catalog with validation; create/edit/save/load builds; deterministic compatibility explanations; guided and expert flow; both UI layouts; basic real 3D interaction; at least one proven lawful live Ukrainian source with direct links and timestamps, second source targeted for comparison; AI server demonstration with grounded tools, fallback.
P1: advanced/ultimate 3D, history, optimization, price comparison, multi-GPU, additional categories.
P2: remaining Ultimate catalog, advanced cable/airflow educational visualization and optional benchmarks/FPS only with trustworthy data.
All are target scope, not claims of implemented functionality. P0 first; do not sacrifice a defendable product for breadth.

## Acceptance examples
AM5 CPU + LGA1700 board yields conflict, not a generic score. Missing BIOS or dimensions yields unknown, not pass. Build JSON roundtrip preserves component identities and quantities. A stale price shows timestamp; failed source never invents offers. Switching Studio ↔ Workspace retains selections. Model proposals require confirmation and validation. Visual preview labels approximate geometry and airflow; no CFD claims.
