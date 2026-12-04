# FORGE local API — contract v1 (PRD v1.2, offline release)
Status: frozen for the 0–4h gate of issue #1 once independently reviewed; changes after that are additive
or go through a versioned change. Agreement with Antigravity (#2), review by Codex (#3). Generated OpenAPI: [openapi.json](openapi.json).
Sample data for the frontend: [data/samples](../../data/samples) (demo fixtures, not real products).

## Process and lifecycle
- Electron main starts `java -jar forge-desktop-api.jar` with env `FORGE_API_TOKEN` (random, ≥ 32 chars, per launch),
  optional `FORGE_API_PORT` (default `0` = ephemeral) and `FORGE_DATA_DIR` (default `~/.forge`).
- When ready, stdout prints exactly one line `FORGE_API_READY port=<n>`; then poll `GET /api/v1/health`.
  If startup fails, stdout prints `FORGE_API_FAILED reason=<text>` and the process exits with status 1.
- `FORGE_EXIT_ON_STDIN_CLOSE=1`: the API exits when its standard input reaches end of file (set by Electron, which keeps the pipe open, so a crashed or killed shell never leaves an orphaned Java process). Any other value leaves it off.
- Binds `127.0.0.1` only. Every request needs header `X-Forge-Token`; Host must be loopback (DNS-rebinding guard).
- No CORS: the renderer calls the API through the preload/IPC bridge, never directly.
- Request bodies use the same strict JSON rules as files (unknown fields, duplicate keys, `2.9` or `"2"` for integers → 400
  `malformed-request`). Bodies: max 16 MB; chunked bodies without `Content-Length` are rejected (411), a POST with no body is allowed. Stop = terminate the process; writes are atomic, so no data loss on kill.

## Errors (RFC 9457 `application/problem+json`)
`{ "status": 409, "detail": "...", "code": "<code>", ...extra }`. Codes: `unauthorized` 401, `forbidden-host` 403,
`validation` 400, `invalid-document` 400, `malformed-request` 400, `not-found` 404, `duplicate-id` 409,
`stale-build` 409 (+`currentRevision`), `method-not-allowed` 405, `length-required` 411, `payload-too-large` 413,
`unsupported-media-type` 415, `storage` 500, `internal` 500. Framework errors (unknown path, wrong method) use the same shape.

## Endpoints (`/api/v1`)
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | local API only: `service` (`forge-desktop-api`), `status`, `apiVersion`, `catalogSize`, `catalogRecoveryNote` and `priceRecoveryNote` (non-null after backup recovery of the catalog / user price file), `buildLoadProblems` |
| GET | `/catalog/components` | `q`, `category`, repeated `range=attr:min:max` (bound may be empty), repeated `eq=attr:value`, `sort` (`name` or spec attribute), `desc`, `compatibleWith=<buildId>`, `limit` ≤ 500 → `{items, total}` |
| GET/PUT/DELETE | `/catalog/components/{id}` | PUT body id must match path; category cannot change |
| POST | `/catalog/components` | 201; strict parsing, unknown fields rejected |
| POST | `/catalog/import?mode=ADD_ONLY\|UPSERT` | catalog document; all-or-nothing |
| GET | `/catalog/export` | catalog document |
| GET/POST | `/builds` | list summaries / create `{name}` |
| GET/PATCH/DELETE | `/builds/{id}` | `BuildView` = `{build, compatibility}`; PATCH `{name, expectedRevision?}` |
| POST | `/builds/{id}/duplicate` | `{name?}` |
| POST | `/builds/{id}/items` | `{componentId, quantity?, expectedRevision?}`; single-slot categories are replaced. For an atomic same-category substitution use `replaceComponentId` and `expectedRevision` with no quantity. The existing quantity stays. Undo can supply `restoredManualPrice: {priceUah, enteredAt}` in the same write. |
| PUT / DELETE | `/builds/{id}/items/{componentId}` | `{quantity, expectedRevision?}` (0 removes) / `?expectedRevision=` |
| POST | `/builds/{id}/upgrades` | body optional `{extraBudgetUah?}` → `UpgradeResult` (FR14); read-only |
| GET | `/builds/{id}/compatibility` | `CompatibilityReport` |
| PUT / DELETE | `/builds/{id}/manual-prices/{componentId}` | `{priceUah, expectedRevision?}` user-entered unit price (UAH, ≤ 2 decimals), stored with the build and its `enteredAt` |
| GET | `/builds/{id}/budget?budgetUah=` | `BudgetEvaluation` (FR09) |
| POST | `/compatibility/check` | `{entries:[{componentId, quantity?}]}` → `CompatibilityReport` for an unsaved selection |
| POST | `/recommendations` | `{purpose: GAMING\|WORKSTATION\|BALANCED, budgetUah?, saveAsName?}` → `{recommendation, savedBuildId}` |
| GET | `/guides`, `/guides/{id}` | offline guides (FR08): summaries `{id,title,summary,audience BEGINNER\|EXPERT,stepCount}` / full guide with `steps[{id,title,category|null,why,whatToCheck[],ruleIds[],glossaryIds[]}]` |
| GET | `/guides/{id}/progress?buildId=` | `{guideId, buildId, steps[{stepId, done}]}`: `done` = the build has a part of the step's category; `null` for general steps |
| GET | `/glossary?q=`, `/glossary/{id}` | ≥ 20 terms `{id,term,shortText,detail,aliases[],related[]}`, sorted by Ukrainian collation; `q` = all tokens match term/aliases/shortText (≤ 100 chars) |
| GET | `/prices` | best LOCAL price per priced component `{rows, pricedComponents, best{componentId: ResolvedPrice}}` |
| GET | `/prices/{componentId}` | `{componentId, best, rows[LocalPrice]}` |
| POST | `/prices/import` | `text/csv` price file (FR10 format below); all-or-nothing, errors name the line |
| any | `/offers/**`, `/assistant/**` | reserved for bonuses B1/B2: always `501 not-implemented` |
| GET / POST | `/builds/{id}/export`, `/builds/import` | build document; import always gets a new id |

## Data model (JSON, `schemaVersion: 1`)
- **Component**: `category` discriminator (`CPU, MOTHERBOARD, MEMORY, GPU, STORAGE, PSU, CASE, COOLER`), `id` (`^[a-z0-9][a-z0-9-]{1,63}$`),
  `name`, `manufacturer`, `mpn?`, `verification` (`UNVERIFIED|VERIFIED`, VERIFIED requires https `sourceUrl`) + typed fields
  (see `core/src/main/java/ua/forge/core/domain`). **Omitted field = unknown**, never assumed compatible.
  Units: mm, W, GB, MT/s, GHz. JSON is strict: integers must be JSON integers (no `330.9`, `"331"` or `""`),
  booleans must be `true/false`, enums must be names, duplicate keys and unknown fields are rejected.
  Notable optional fields: CPU `maxPowerW` (PPT/PL2, preferred over `tdpW` for power), CPU `boxCoolerIncluded`,
  motherboard `m2SataSlots` (M.2 slots accepting SATA drives; unknown → SATA M.2 drives are UNKNOWN).
- **PCBuild**: `id, name, revision, createdAt, updatedAt, entries[{componentId, category, quantity}],
  manualPrices{componentId:{priceUah, enteredAt}}` (keys must be entries; removing/replacing a part drops its manual price). Limits: CPU/board/PSU/case/cooler 1,
  memory kits 8, GPU 4, storage 16. Every change increments `revision`; send `expectedRevision` to reject stale edits
  (required for assistant-proposed changes).
- **CompatibilityReport**: `overall` (`CONFLICT > UNKNOWN > WARNING > PASS > NOT_APPLICABLE`), `complete`, `missingCategories`,
  `results[{ruleId, status, message (uk), affectedIds, evidence}]`, `unverifiedComponentIds`, `verifiedCompatible`.
  **Show a build as compatible only when `verifiedCompatible` is true** (`overall == PASS && complete`); `PASS` with `complete=false`
  only means no problems among the chosen parts. If `unverifiedComponentIds` is non-empty, qualify the verdict
  ("based on unverified specifications"). Rules: socket, bios, memory, form-factor,
  psu-form-factor, gpu-clearance, cooler (incl. missing cooler vs box cooler), storage, power (estimate; >80 % warning;
  evidence `cpu.estimateBasis`), psu-connectors, display-output, catalog-reference.
- **Compatible alternatives**: obtained with `GET /catalog/components?category=…&compatibleWith=<buildId>`. A candidate is
  hidden if adding it creates a conflict that the build without it does not have (single-slot categories are judged
  as a replacement), or if it conflicts on its own with the rest of the build (checked without the other parts of
  its category, e.g. a DDR4 kit for a DDR5 board even when memory slots are already over-filled).
  Known limitation: a candidate that only worsens a conflict a cumulative rule already reports (power, PSU connectors,
  slot counts) and fits on its own is not hidden; the build's own report keeps showing that conflict.

## Guides and glossary (FR08)
Original Ukrainian educational content in `data/guides/{guides,glossary}.json` (`schemaVersion: 1`), packaged as a resource and
validated at startup (invalid or inconsistent content stops the app; it is a packaging defect): unique ids, bounded plain text
(no `<`, `>` or control characters), glossary `related` and step `glossaryIds` must exist, step `ruleIds` must be rule ids of the
compatibility engine, steps in array order. Shipped: `beginner-first-build` (a step for each of the 8 categories, "why it
matters", what to check) and `expert-compatibility-checklist`. No product specs or prices in the content.

## Prices and budget (PRD v1.2 FR09, FR10)
- Sources in this release: **MANUAL** (user-entered per build, with `enteredAt`) and **LOCAL** (curated file shipped with the release
  plus user CSV imports, with `observedAt`). `LIVE`/`STALE` exist in the enum for bonus B1 and never occur in the offline release.
  Precedence: LIVE > MANUAL > LOCAL > STALE > unknown. LOCAL rows carry no availability (`availability` is `null`).
- LOCAL rows are keyed by (componentId, seller): the latest `observedAt` wins (an import replaces an equally dated or older row,
  an older imported row is ignored); then the lowest price across sellers is used (ties: seller name).
- `ResolvedPrice`: `unitPriceUah, source, asOf (LOCAL: start of observedAt day UTC), availability|null, merchant (seller)|null,
  productUrl|null, possiblyOutdated`. `possiblyOutdated` = LOCAL price older than 30 days; show "ціна станом на <date>" always and
  "може бути неактуальною" when the flag is set.
- **CSV format** (`POST /prices/import`, body `text/csv`): UTF-8 (BOM allowed), header exactly `componentId;priceUah;seller;url;observedAt`,
  `;` separator, `.` or `,` decimal separator (≤ 2 decimals, positive), `observedAt` ISO date, `componentId` must exist in the catalog,
  `url` optional (https only; required in the shipped file), `observedAt` of a new import not later than tomorrow (UTC, time-zone tolerance; stored and shipped files are loaded without a clock check). Seller names are case-sensitive and quotes are literal (no CSV quoting). Content-Type must be `text/csv`. Max 4 MB / 20 000 rows. Any bad row rejects the whole file (400
  `invalid-document`, message names the line) and leaves memory and `<dataDir>/prices-user.csv` untouched.
- Shipped price file: optional classpath resource `seed/prices.csv` built from `data/prices/prices.csv` (data PR by Codex);
  without it the app starts with zero price records (budget UNKNOWN, no totals).
- `BudgetEvaluation`: `budgetUah, status (FITS|OVER|UNKNOWN), knownTotalUah (null when nothing is priced), unpricedLineCount,
  unpricedComponentIds, pricesAvailable, provenance{allLive, includesLocal, oldestLocalObservedAt, anyPossiblyOutdated,
  includesStale, oldestStaleObservedAt, includesManual, earliestManualEnteredAt}, lines[{componentId, category, quantity,
  price|null, lineTotalUah|null}]`. FITS only if every line is priced and total ≤ budget; OVER if known prices alone exceed it;
  else UNKNOWN. Unknown price is never zero. Qualify FITS/OVER by the weakest source: LOCAL "ціни станом на <oldestLocalObservedAt>",
  MANUAL "includes manual prices, entered <date>"; unqualified only when `allLive` (B1).
  Money is a JSON number with ≤ 2 decimals (`8999.50`), never a string.
- `RecommendationResult`: `purpose, entries (proposal, unsaved unless saveAsName), candidates{category:[ids, chosen first]}
  (enum key order), compatibility, budget, budgetVerified, unpricedCandidateIds, notes[uk]`. Deterministic bounded depth-first
  search: categories in assembly order (CPU, board, memory, storage, case, GPU, cooler, PSU); per category only candidates that
  introduce no conflict, ordered compatibility-first (worst rule status involving the candidate), then documented purpose
  attributes, then id; up to 5 affordable alternatives per category, 4000 placements; backtracks when a later required category
  cannot be filled. A CPU without integrated graphics is fine (the display rule only warns until a GPU is added; GPU is added
  for GAMING/WORKSTATION always and for BALANCED unless the CPU is known to have iGPU). `budget` is present whenever `budgetUah`
  is given (UNKNOWN with `knownTotalUah=null` when nothing is priced), never FITS for an incomplete proposal; a candidate is
  skipped only if its known price plus the cheapest known price of each still-needed later category exceeds the budget; unpriced
  candidates are never excluded. **Budget-aware ranking** (only when `budgetUah` is given): a first search considers only parts
  with a known price, so a fully priced proposal (FITS/OVER) is found whenever one exists within the budget and the search
  bounds; only if none exists, a second search allows unpriced parts, ranked after the priced ones, so they appear only where
  a category cannot otherwise be filled (status UNKNOWN, unpriced lines listed, and a hint when a category has no priced part
  at all). Without a budget the ranking is unchanged by prices. For GAMING and WORKSTATION a "no cooler / no graphics card
  yet" verdict does not rank candidates (those steps follow); BALANCED keeps preferring integrated graphics and a bundled
  cooler. If that ranking finds no complete build, the same tier (priced-only first, then all)
  is repeated with those verdicts kept, so a fully priced build still wins over one with unpriced parts. A candidate with
  nothing to check ranks equal to PASS. The budget is spent greedily in assembly order, so the proposal is a valid choice, not "the best within budget". `budgetVerified` only when every proposed part is priced. Notes explain empty catalog / budget /
  no fit with the other choices, and a capped search.

## Upgrade suggestions (FR14)
- `UpgradeResult`: `buildId, buildRevision, extraBudgetUah|null, proposals[≤3], unpricedSkipped, notes[uk]`. `UpgradeProposal`:
  `currentComponentId, replacementComponentId, category, quantity, price (ResolvedPrice), costUah (unit price × quantity; resale of
  the old part is never assumed), gains[{attribute, labelUk, from, to, percent}], gainPercent, gainPerThousandUah, compatibility,
  explanationUk`. Nothing is applied: change the item with `expectedRevision = buildRevision`.
- Compared attributes (higher is better; none may get worse or become unknown, at least one must rise): CPU cores, threads,
  boost clock; GPU VRAM, only between cards on the same `gpuChip`; memory total capacity, speed; storage capacity (interface may not get slower); PSU wattage, offered only
  when the power rule is WARNING or CONFLICT and only if the replacement improves that status. Motherboard, case and cooler get no proposals. This is a comparison of catalog
  specifications, **not** measured performance.
- Ranking: `gainPercent` (average relative gain of the compared attributes) per 1000 UAH, ties by cost then id; at most one
  proposal per category. Every proposal is revalidated: no rule may get worse than in the current build and the replacement may
  not take part in a conflict. While the `power` rule is WARNING, UNKNOWN or CONFLICT, a replacement must either make it PASS
  or be known not to raise the part's estimated draw. Parts without a known price are never proposed (`unpricedSkipped`). `extraBudgetUah` limits the
  cost of one replacement.

## Remote connectivity (bonus B2, not in the offline release)
The release makes no outgoing network calls. `ua.forge.core.network` (frozen `ServerHealth` DTO, pure `HealthClassifier` per PRD
"Connectivity validation", tested, network-free) stays in core as the B2 contract. The nonblocking `NetworkMonitor` client and
`GET/POST /network` live on branch `feature/b2-network-client`, to be revived only after the hour-72 go/no-go.

## Mapping for the UI proposal (PR #10 `desktop/docs/API_CONTRACT_PROPOSAL.md`)
| UI proposal | Contract v1 |
|---|---|
| `slots: {CPU, …}` single id per category | `entries[{componentId, category, quantity}]` (quantities, multi-drive, multi-GPU); a single-slot category is replaced on add |
| category `RAM` | `MEMORY` |
| `schemaVersion: "1.0"` (string) | `schemaVersion: 1` (integer) in documents |
| `POST /builds/validate` | `POST /compatibility/check` (unsaved) or `GET /builds/{id}/compatibility` |
| `overallStatus`, `issues[]`, `affectedSlots` | `overall`, `results[]` (`ruleId`, `status`, `message`, `affectedIds`, `evidence`), `verifiedCompatible` |
| `estimatedPowerW` | `estimatedPowerDrawW` (null if any draw unknown); power rule evidence gives the basis |
| `NA` | `NOT_APPLICABLE` |
| `offer` inside component, `freshness` | separate price model: `GET /prices`, `BudgetLine.price.source` LOCAL/MANUAL, `possiblyOutdated`; unpriced = null; no DEMO prices are ever served |
| price filters `minPriceUah`/`sort=price_asc` | not in v1; the UI can join `GET /prices` client-side (planned server-side after the price file lands) |
| `suggestedFilter` | `GET /catalog/components?category=…&compatibleWith=<buildId>` |
| health `remoteStatus`, `services.copilot` | not in the offline release (bonus B2); the UI shows OFFLINE/local-only; `GET /health` is the local API only |
| component `brand`, nested `specs{…}` | `manufacturer`; typed fields are flat on the component (see data model) |
| `wattageW`, `coolerMaxHeightMm`, `maxRadiatorMm` | `wattage`, `maxCoolerHeightMm`, `radiatorSizesMm` (set of supported lengths) |
| `PUT /builds/{id}` (full replace) | `PATCH /builds/{id}` (name) + item endpoints with `expectedRevision` |
| `totalPriceUah`, `missingPriceCount` | `GET /builds/{id}/budget` → `knownTotalUah`, `unpricedLineCount` |
| `recommendedPsuW` | no equivalent in v1 (power rule result + `estimatedPowerDrawW`) |
| query `compatibleWithBuildId` | `compatibleWith` |
| `/recommendations/build` (`gaming`, `workstation`, `balanced`) | `POST /recommendations` with `GAMING`/`WORKSTATION`/`BALANCED` |
| fixed port 18742, no token | `FORGE_API_PORT` (or 0 + `FORGE_API_READY port=`), header `X-Forge-Token` from main process |
| assistant chat/apply | bonus B2 (not in the offline release): `/assistant/**` answers 501; apply will require `expectedRevision` |
| `model3d`, `tierUk`, `summaryUk` | UI-side presentation data, derived from category/specs; not part of the Java contract |

## Storage
`<dataDir>/catalog.json` (+`.bak` last good copy; corrupted file quarantined as `.corrupt-<ts>` and restored from backup)
and `<dataDir>/builds/<id>.json`. Writes are temp-file + fsync + atomic rename.

## Not in this slice
Server module, live offers and the assistant (bonuses B1/B2), Windows packaging. Price fields are intentionally absent
from Component: offers are a separate model (ARCHITECTURE.md).
