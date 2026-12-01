# FORGE local API — contract v1
Status: frozen for the 0–4h gate of issue #1 (PRD v1.1) once independently reviewed; changes after that are additive
or go through a versioned change. Agreement with Antigravity (#2), review by Codex (#3). Generated OpenAPI: [openapi.json](openapi.json).
Sample data for the frontend: [data/samples](../../data/samples) (demo fixtures, not real products).

## Process and lifecycle
- Electron main starts `java -jar forge-desktop-api.jar` with env `FORGE_API_TOKEN` (random, ≥ 32 chars, per launch),
  optional `FORGE_API_PORT` (default `0` = ephemeral) and `FORGE_DATA_DIR` (default `~/.forge`).
- When ready, stdout prints exactly one line `FORGE_API_READY port=<n>`; then poll `GET /api/v1/health`.
  If startup fails, stdout prints `FORGE_API_FAILED reason=<text>` and the process exits with status 1.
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
| GET | `/health` | local API only: `service` (`forge-desktop-api`), `status`, `apiVersion`, `catalogSize`, `catalogRecoveryNote` (non-null after backup recovery), `buildLoadProblems` |
| GET | `/catalog/components` | `q`, `category`, repeated `range=attr:min:max` (bound may be empty), repeated `eq=attr:value`, `sort` (`name` or spec attribute), `desc`, `compatibleWith=<buildId>`, `limit` ≤ 500 → `{items, total}` |
| GET/PUT/DELETE | `/catalog/components/{id}` | PUT body id must match path; category cannot change |
| POST | `/catalog/components` | 201; strict parsing, unknown fields rejected |
| POST | `/catalog/import?mode=ADD_ONLY\|UPSERT` | catalog document; all-or-nothing |
| GET | `/catalog/export` | catalog document |
| GET/POST | `/builds` | list summaries / create `{name}` |
| GET/PATCH/DELETE | `/builds/{id}` | `BuildView` = `{build, compatibility}`; PATCH `{name, expectedRevision?}` |
| POST | `/builds/{id}/duplicate` | `{name?}` |
| POST | `/builds/{id}/items` | `{componentId, quantity?, expectedRevision?}`; single-slot categories are replaced |
| PUT / DELETE | `/builds/{id}/items/{componentId}` | `{quantity, expectedRevision?}` (0 removes) / `?expectedRevision=` |
| GET | `/builds/{id}/compatibility` | `CompatibilityReport` |
| PUT / DELETE | `/builds/{id}/manual-prices/{componentId}` | `{priceUah, expectedRevision?}` user-entered unit price (UAH, ≤ 2 decimals), stored with the build and its `enteredAt` |
| GET | `/builds/{id}/budget?budgetUah=` | `BudgetEvaluation` (FR09) |
| POST | `/compatibility/check` | `{entries:[{componentId, quantity?}]}` → `CompatibilityReport` for an unsaved selection |
| POST | `/recommendations` | `{purpose: GAMING\|WORKSTATION\|BALANCED, budgetUah?, saveAsName?}` → `{recommendation, savedBuildId}` |
| GET / POST | `/network`, `/network/check` | remote connectivity status (FR12a); POST schedules an immediate re-check and returns at once; re-checks within 2 s of the last one (or while one runs) are coalesced |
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

## Prices and budget (PRD v1.1 "Offline budget flow")
- Unit price precedence per component: **LIVE offer > MANUAL (user-entered) > STALE (cached snapshot) > unknown**.
  Several offers: lowest IN_STOCK, else lowest UNKNOWN availability, else lowest OUT_OF_STOCK.
- `BudgetEvaluation`: `budgetUah, status (FITS|OVER|UNKNOWN), knownTotalUah (null when nothing is priced), unpricedLineCount,
  unpricedComponentIds, pricesAvailable, provenance{allLive, includesStale, oldestStaleObservedAt, includesManual,
  earliestManualEnteredAt}, lines[{componentId, category, quantity, price{unitPriceUah, source, asOf, availability, merchant,
  productUrl}|null, lineTotalUah|null}]`. FITS only if every line is priced and total ≤ budget; OVER if known prices alone
  exceed it; else UNKNOWN. Unknown price is never zero. Show FITS/OVER plain only when `provenance.allLive`, otherwise
  qualify it ("stale, oldest observedAt …" / "includes manual prices, entered …").
- Market offers are not available yet (`PriceBook.EMPTY` until FR10/FR12c snapshots); manual prices work offline.
  Money is JSON number with ≤ 2 decimals (`8999.50`), never a string.
- `RecommendationResult`: `purpose, entries (proposal, unsaved unless saveAsName), candidates{category:[ids ranked, chosen
  first]} (keys in category enum order), compatibility, budget, budgetVerified, unpricedCandidateIds, notes[uk]`.
  Deterministic bounded depth-first search: categories in assembly order (CPU, board, memory, storage, case, GPU, cooler,
  PSU); per category only candidates introducing no conflict, ordered compatibility-first (worst rule status involving the
  candidate PASS < WARNING < UNKNOWN), then documented purpose attributes, then id; up to 5 alternatives per category and
  4000 placements; backtracks when a later required category cannot be filled. PSU must give a PASS/UNKNOWN power result.
  `budget` is present whenever `budgetUah` is given (UNKNOWN with `knownTotalUah=null` when nothing is priced) and is never
  FITS for an incomplete proposal. With known prices a candidate is skipped only if its known price plus the cheapest known
  price reserved for each later category exceeds the budget; unpriced candidates are never excluded. `budgetVerified` is true
  only when every proposed part is priced; otherwise a note says the budget is not (or only partly) verified. Notes for an
  unfilled category say whether the catalog has none, none fits the budget, or none fits with the other choices.

## Remote connectivity (PRD v1.1 "Connectivity validation", FR12a)
- Server endpoint from configuration only: `forge.network.server-url` / env `FORGE_SERVER_URL`, default
  `https://api.zalupagriz.dev` (Cloudflare Tunnel). `FORGE_NETWORK_ENABLED=false` disables polling.
- The local API polls `GET <server>/api/v1/health?_=<cache-buster>` on a background thread: 3 s timeout, no redirects,
  retry backoff 3 s → 60 s (doubling), 30 s while ONLINE; an unsupported `apiVersion` stops retries until restart.
- ONLINE only for HTTP 200 + `application/json` + body `{"service":"forge-server","apiVersion":1,"status":"ok"|"degraded",
  "serverTime":ISO-8601,"services":{"market":"ok"|"down","assistant":"ok"|"down"}}` with `status` consistent with services.
  Everything else is OFFLINE (Cloudflare 52x/1xxx pages, challenges, 3xx, 429, timeouts, TLS errors, non-JSON, wrong service).
- `NetworkStatus`: `mode (ONLINE|OFFLINE), reason (NOT_CHECKED, UNREACHABLE, TIMEOUT, TLS_ERROR, REDIRECT, HTTP_STATUS,
  NOT_JSON, INVALID_BODY, WRONG_SERVICE, INCOMPATIBLE)|null, reasonGroup (UNREACHABLE|INVALID_RESPONSE|INCOMPATIBLE)|null,
  degraded, services{market, assistant: OK|DOWN|UNKNOWN}, lastCheckedAt, nextCheckAt, retrying, serverUrl`.
  Reading it never waits for the network. A `serverTime` more than 5 min off is logged as `clock_skew` only.
- `ua.forge.core.network.ServerHealth` is the frozen server health DTO for the Java server (FR12b, hour 48–72).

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
| `offer` inside component, `freshness` | separate price model: `BudgetLine.price.source` LIVE/MANUAL/STALE, unpriced = null; no DEMO prices are ever served |
| price filters `minPriceUah`/`sort=price_asc` | not in v1 (no market data yet); planned with FR10 snapshot |
| `suggestedFilter` | `GET /catalog/components?category=…&compatibleWith=<buildId>` |
| health `remoteStatus`, `services.copilot` `UP/UNAVAILABLE` | `GET /network` (`mode`, `services.assistant` `OK/DOWN/UNKNOWN`); `/health` is the local API only |
| component `brand`, nested `specs{…}` | `manufacturer`; typed fields are flat on the component (see data model) |
| `wattageW`, `coolerMaxHeightMm`, `maxRadiatorMm` | `wattage`, `maxCoolerHeightMm`, `radiatorSizesMm` (set of supported lengths) |
| `PUT /builds/{id}` (full replace) | `PATCH /builds/{id}` (name) + item endpoints with `expectedRevision` |
| `totalPriceUah`, `missingPriceCount` | `GET /builds/{id}/budget` → `knownTotalUah`, `unpricedLineCount` |
| `recommendedPsuW` | no equivalent in v1 (power rule result + `estimatedPowerDrawW`) |
| query `compatibleWithBuildId` | `compatibleWith` |
| `/recommendations/build` (`gaming`, `workstation`, `balanced`) | `POST /recommendations` with `GAMING`/`WORKSTATION`/`BALANCED` |
| fixed port 18742, no token | `FORGE_API_PORT` (or 0 + `FORGE_API_READY port=`), header `X-Forge-Token` from main process |
| assistant chat/apply | FR11, planned (hour 48–72); apply will require `expectedRevision` |
| `model3d`, `tierUk`, `summaryUk` | UI-side presentation data, derived from category/specs; not part of the Java contract |

## Storage
`<dataDir>/catalog.json` (+`.bak` last good copy; corrupted file quarantined as `.corrupt-<ts>` and restored from backup)
and `<dataDir>/builds/<id>.json`. Writes are temp-file + fsync + atomic rename.

## Not in this slice
Market offers/snapshots (FR10, FR12c), server module and health endpoint (FR12b), assistant tools (FR11), guides and
Windows packaging. Price fields are intentionally absent
from Component: offers are a separate model (ARCHITECTURE.md).
