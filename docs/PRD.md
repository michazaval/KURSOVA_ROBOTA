# FORGE — Product Requirements v1.2
Status: requirements baseline, v1.0 2026-11-30; v1.1 2026-12-01; v1.2 2026-12-02 scope cut (changelog at end). Owner-approved product decisions are binding; proposed quantitative acceptance targets below are engineering defaults, subject to measured feasibility.

## Goal
A standalone Windows PC configurator for the coursework «Конфігуратор персонального комп’ютера з перевіркою сумісності комплектуючих». Ukrainian-only UI, prices in UAH. Beginners and enthusiasts; no account required for offline core.

## Scope decision v1.2 (owner, 2026-12-02)
The coursework release is fully offline. In scope: two layouts, basic real 3D with exploded view, 8 standard categories (CPU, motherboard, RAM, GPU, storage, PSU, case, air/AIO cooling), Java compatibility engine, search, JSON persistence, guided/expert flows, budget recommendation over local prices, Windows installer (portable archive as fallback), Ukrainian only.
Deferred bonuses (not release requirements; added only after the hour-48 P0 checkpoint, in this order, each through full test and independent review before the hour-88 freeze): B1 live market prices from a permitted source; B2 server-only Qwen Copilot with Cloudflare Tunnel connectivity (FR11, FR12). Removed from this project: Hybrid Data Engine automation, Ultimate catalog categories (custom loops, server hardware, monitors, peripherals, cables, RGB/fan controllers, multi-GPU), cable and airflow visualization, English localization.
Extension points built now so bonuses do not require contract changes: prices go through `PriceProvider` with a local-file implementation and every price carries its source label; the API reserves `/api/v1/offers` and `/api/v1/assistant` namespaces (unimplemented, not exposed in UI). The original vision below is kept for context; where it conflicts with this section, this section wins.

## Original approved scope (context)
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

## Binding constraints
- New project spending: EUR 0. Existing hardware, domain and already available agent access only; no paid feeds, subscriptions, assets or infrastructure purchases. Free resources must permit intended use and redistribution; avoid trial dependencies. Electricity/existing subscriptions are not new project purchases.
- Target: 96 elapsed hours of intensive parallel development from kickoff (owner-approved extension from 48h, 2026-12-01), not a guaranteed deadline for the entire Ultimate vision. Hour 48 is a mandatory P0 checkpoint: a defendable offline coursework build must exist by then.
- Graphics: Ultra only; no Eco/Balanced presets or manual quality switching. Optimize assets, rendering and interaction without introducing lower-quality modes; reduced motion is an accessibility option, not a graphics preset.
- Applies only to bonus B2: automatic HTTPS connection through Cloudflare Tunnel using owner-controlled domain; only ONLINE/OFFLINE user-visible network modes. No manual IP setup or account registration. Exact subdomain/deployment credential strategy TBD. No embedded shared secret in distributed client.
- Applies only to bonus B2: ONLINE when server is reachable; per-service failures shown inline without additional global network modes. OFFLINE when the server is unreachable or its response is invalid (reason shown: unreachable, invalid response, incompatible). Retry asynchronously and sync snapshots automatically on reconnect; preserve build state. No client inference. Local catalog, rules, guides, 3D and builds independent of server. Prices show observation time and stale state; no fabricated live prices.

## Release gates
P0: install and launch without IDE (portable archive accepted as fallback, disclosed); curated offline catalog of the 8 standard categories; search by multiple criteria/ranges; add/edit/delete/import catalog with validation; local prices with source and date; create/edit/save/load builds; deterministic compatibility explanations; budget recommendation; guided and expert flow; both UI layouts; basic real 3D with exploded view.
P1: upgrade suggestions and value optimization over known prices; 3D polish (panels, camera, assembly animation).
Bonus (deferred, optional): B1 live market prices, B2 Qwen Copilot via server and Cloudflare Tunnel.
All are target scope, not claims of implemented functionality. P0 first; do not sacrifice a defendable product for breadth.

## Acceptance examples
AM5 CPU + LGA1700 board yields conflict, not a generic score. Missing BIOS or dimensions yields unknown, not pass. Build JSON roundtrip preserves component identities and quantities. A stale price shows timestamp; failed source never invents offers. Switching Studio ↔ Workspace retains selections. Visual preview discloses approximate geometry.

## Functional requirements and acceptance matrix
| ID | Priority | Requirement / acceptance |
|---|---|---|
| FR01 | P0 | Install and launch Windows app with bundled Java runtime; no IDE or separate Java install; clean-machine smoke test. If the installer is not working by hour 40, ship a portable archive (double-click launcher, bundled runtime) and disclose it. |
| FR02 | P0 | Curated catalog of 60–100 real components across the 8 standard categories, each record with a manufacturer/source URL and verification status; no invented records or specs (unknown fields stay unknown); CRUD/import validates typed fields, units and unique IDs; malformed input is rejected without damaging prior data. |
| FR03 | P0 | Search by text plus at least two category-specific filters/ranges; sorting and compatible-only filter; test combined filters and empty results. |
| FR04 | P0 | Create/edit/remove/duplicate/save/load builds; JSON versioning; restart preserves IDs, quantities and selections; corrupted import is handled safely. |
| FR05 | P0 | Java OOP hierarchy with behavior, encapsulation, polymorphic rules; unit tests for compatible, conflict and unknown cases for socket, memory, clearance, PSU/connectors and storage; missing BIOS data remains UNKNOWN. |
| FR06 | P0 | Studio B and Workspace C share state, filters where applicable and selected build. Switch repeatedly without data loss. |
| FR07 | P0 | Real interactive 3D scene: orbit/zoom, component selection, visible assembly changes and exploded view; representative models marked approximate; Ultra-only presentation (no presets). Hour-48 P0 checkpoint requires basic real 3D (orbit/zoom/pick/assembly) in Ultra; "polished" presentation and NFR01 frame-time evidence are verified by hour 88. |
| FR08 | P0 | Guided beginner and expert modes; at least one complete beginner build flow with explanations; core guides available offline. |
| FR09 | P0 | Java budget recommendation uses known local prices and compatible candidates; explain missing data or no feasible result; never imply unknown compatibility is guaranteed. Must work offline per "Offline budget flow" below, including a fresh install with zero price records. |
| FR10 | P0 | Local prices: a versioned price file and CSV import with UAH price, seller, optional product URL, `observedAt` and source label, plus per-build manual prices; validated like catalog imports; shown as "price as of <date>", never as live. Bonus B1: a live adapter for a proven permitted source implements the same `PriceProvider`. |
| FR11 | Bonus B2 | Qwen server on RTX 2070; grounded Java tool outputs, streamed reply/cancel, mutation confirmation and outage handling; benchmark real GPU when available. |
| FR12a | Bonus B2 | Offline-safe client, verifiable locally: offline cold start without server, nonblocking health client (UI and editing stay responsive during timeouts), every non-FORGE response classified OFFLINE, user build preserved. See "Connectivity validation". |
| FR12c | Bonus B2 | Online transitions against a local mock server: ONLINE indicator with per-service status, server loss while editing, automatic reconnect with backoff, safe snapshot swap keeping the previous good snapshot and the user build. |
| FR12b | Bonus B2 | Deployed automatic Cloudflare Tunnel endpoint on the owner domain with real HTTPS evidence. See "Connectivity validation". |
| FR13 | P1 | 3D polish: removable panels, camera presets, assembly animation. Cables and airflow are out of scope. |
| FR14 | P1 | Upgrade suggestions and value optimization over known prices; evidence-based estimates only. Price history and multi-store comparison only with bonus B1. |
| FR15 | Removed | Ultimate catalog categories and FPS estimates are out of scope for this project. |

## Offline budget flow (FR09, journey 1)
In the release, "live offer" exists only with bonus B1; the local price file counts as a snapshot (labeled with its `observedAt`). Price precedence per component: live offer (bonus B1 only) > user-entered manual price (labeled manual, stored with the build together with `enteredAt`; an explicit user entry overrides any cached snapshot) > cached snapshot (labeled stale with observedAt) > unknown. The source of the price used is always visible per component. When several live offers exist, use the lowest in-stock UAH offer; otherwise the lowest offer with unknown availability, labeled "availability unknown"; otherwise the lowest offer labeled out of stock. Line totals multiply by quantity; unpriced counts are per line item. Fixture prices are test-only and never shipped or shown as market data.
Budget fit is computed by Java only over known prices: FITS only when every selected component has a known price and the total is within budget; OVER when known prices alone exceed it; otherwise UNKNOWN with the count of unpriced components. Unknown price is never treated as zero or as within budget. Every FITS/OVER result carries the provenance of its weakest source: plain only if all prices are live; otherwise e.g. "FITS (stale, oldest observedAt <date>)" or "FITS (includes manual prices, entered <date>)". With partially known prices the budget may exclude candidates only by their known price; unpriced candidates are never excluded by budget and are listed as unpriced.
With zero price records (fresh install, never online) the beginner flow still works: budget and purpose are accepted, Java ranks compatible candidates by deterministic purpose rules (`RecommendationStrategy`: required categories, compatibility, then performance/tier attributes from the catalog; ties by ID); without prices the budget does not filter or rank candidates and no UAH thresholds are inferred, the result is labeled "budget not verified — no prices available", and the UI offers to enter manual prices or connect. It never shows invented totals.
Acceptance cases: (a) empty price cache, offline cold start → compatible build, budget status UNKNOWN, no totals presented as prices; (b) stale-only cache → totals and FITS/OVER shown with stale qualifier and oldest observedAt; (c) mixed known/unknown → partial total plus unpriced count, status UNKNOWN unless known total already exceeds budget (OVER); (d) manual prices for all parts → FITS/OVER evaluated, labeled manual; (e) JSON roundtrip preserves manual prices and their labels; (f) a component with both a stale snapshot and a manual price uses the manual price, and a build mixing live, stale and manual prices shows a total qualified by the weakest source.

## Connectivity validation (FR12, bonus B2 only)
This section applies only if bonus B2 is built; the release client makes no network calls.
Health contract: `GET https://<owner-host>/api/v1/health`, no redirects followed, 3 s timeout. The server is ONLINE only if the response is HTTP 200, its media type is `application/json` (parameters such as `charset` ignored) and the body parses as `{"service":"forge-server","apiVersion":<int>,"status":"ok"|"degraded","serverTime":"<ISO-8601>","services":{"market":"ok"|"down","assistant":"ok"|"down"}}` with the expected service name and a supported apiVersion. `status` is `ok` only when every service is `ok`, otherwise `degraded`; the client renders per-service state from `services`, and `degraded` stays ONLINE. The server sends `Cache-Control: no-store`; the client adds a cache-busting query parameter and logs a `serverTime` far from the local clock as `clock_skew` without changing the network state (client clocks may be wrong). Rule: anything other than the valid response above is OFFLINE — for example Cloudflare error pages (Cloudflare 1xxx/52x error codes delivered with HTTP 4xx/5xx and HTML bodies), Access or bot challenges, 3xx redirects, timeouts, TLS errors, non-JSON bodies and a wrong service name. An unsupported apiVersion is OFFLINE with reason `incompatible`: retries stop until restart and the UI asks to update the app (update delivery is out of scope).
Deployment requirement: `/api/v1/health` is anonymous, excluded from Cloudflare Access and bot challenges, rate-limited with headroom for several clients behind one NAT (a 429 counts as OFFLINE, so limits must not trip under normal polling) and free of secrets or internal details; Copilot and other protected endpoints are secured on their own routes.
FR12a (hour 48) — passes locally without any server or against fixtures: offline cold start, nonblocking health client, build preservation, and each non-FORGE response above classified as OFFLINE. FR12c (hour 72) — passes locally against a mock server once health and snapshot DTOs are frozen: ONLINE indicator, server loss while editing, reconnect with backoff, safe snapshot swap. Fixtures may be synthetic, built from documented Cloudflare formats and labeled `synthetic`; replace them with recorded responses once the tunnel exists. Test fixtures are never market data.
FR12b — deployed endpoint, external gate: evidence from the real owner-domain HTTPS hostname through Cloudflare Tunnel (request log or screenshot with timestamp, health body, tunnel up/down transition observed by the client). Local checks never count as FR12b; if not achieved, release notes list it as blocked.

## Non-functional requirements
- NFR01: target 60 FPS ordinary interaction on agreed Windows reference hardware; log actual 3D frame times/FPS with hardware, resolution and scene. Ultra only; define supported minimum after profiling. No universal FPS promise.
- NFR02: proposed targets: local filter response under 200 ms and validation under 300 ms for seed catalog on reference system (p95 over 30 representative operations); measure before claiming. Startup target under 10 seconds on reference SSD, excluding first installation.
- NFR03: remote requests never block UI thread; proposed health timeout 3 seconds, capped exponential retry up to 60 seconds; cancel stale operations. Distinguish stale offers, missing price and offline.
- NFR04: no credentials in Git, no raw inference endpoint, HTTPS, narrow IPC, request limits, safe links, validate external JSON/LLM tools, no arbitrary execution, least data disclosure.
- NFR05: keyboard/focus, readable contrast and reduced motion; no compulsory cinematic delay. Ukrainian-only UI.
- NFR06: licensed assets with provenance, no generated binaries/model weights in Git; reproducible build instructions; tests and screenshots with actual evidence.

## Critical user journeys
1. Beginner starts offline, selects budget and purpose, receives guided compatible candidate choices, sees explanation and 3D assembly, saves JSON and reloads after restart.
2. Expert selects incompatible CPU/board; Java reports exact conflict and compatible alternatives; switch layout without losing state.
3. (Bonus B1) Online shopper views a timestamped real offer, opens exact merchant product URL; server outage leaves cached data explicitly stale; reconnect updates snapshot without overwriting local build.
4. (Bonus B2) Copilot explains a Java rule and proposes a change; cancel/decline leaves build unchanged, confirm revalidates; unavailable assistant leaves local core usable.

## Scope and evidence at 96h
By hour 48 all P0 requirements (FR01–FR10) must have test evidence and an installable build (or the disclosed portable fallback). Hours 48–88: design polish, P1, then bonuses B1 and B2 in that order, each only if P0 stays green and it passes full test and independent review before the hour-88 freeze. A bonus not finished by then is dropped from the release, not shipped partially, and the report presents it as architecture ready for a next stage. Do not spend or fake a feature to meet the deadline. Remaining hours after freeze: verification, installer and academic materials. Release candidate requires actual P0 test evidence and independent review.

## Changelog
- v1.2 (2026-12-02): owner scope cut — offline release; local prices (FR10) replace live market; Copilot, server and connectivity (FR11, FR12) become deferred bonuses B1/B2 with extension points; curated 8-category catalog; basic 3D with exploded view; cables/airflow, Ultimate categories and English removed; portable fallback for FR01.
- v1.1 (2026-12-01): 96h target with hard P0 checkpoint at hour 48; offline budget flow (FR09) and connectivity validation (FR12a/FR12b/FR12c) from Codex review of PR #5 and independent review of PR #8; FR07 checkpoint scope clarified.
- v1.0 (2026-11-30): baseline.
