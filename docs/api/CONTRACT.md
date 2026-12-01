# FORGE local API — contract v1 (proposed)
Status: proposal for agreement with Antigravity (#2) and review by Codex (#3). Generated OpenAPI: [openapi.json](openapi.json).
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
| GET | `/health` | `status`, `apiVersion`, `catalogSize`, `catalogRecoveryNote` (non-null after backup recovery), `buildLoadProblems` |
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
| GET / POST | `/builds/{id}/export`, `/builds/import` | build document; import always gets a new id |

## Data model (JSON, `schemaVersion: 1`)
- **Component**: `category` discriminator (`CPU, MOTHERBOARD, MEMORY, GPU, STORAGE, PSU, CASE, COOLER`), `id` (`^[a-z0-9][a-z0-9-]{1,63}$`),
  `name`, `manufacturer`, `mpn?`, `verification` (`UNVERIFIED|VERIFIED`, VERIFIED requires https `sourceUrl`) + typed fields
  (see `core/src/main/java/ua/forge/core/domain`). **Omitted field = unknown**, never assumed compatible.
  Units: mm, W, GB, MT/s, GHz. JSON is strict: integers must be JSON integers (no `330.9`, `"331"` or `""`),
  booleans must be `true/false`, enums must be names, duplicate keys and unknown fields are rejected.
  Notable optional fields: CPU `maxPowerW` (PPT/PL2, preferred over `tdpW` for power), CPU `boxCoolerIncluded`,
  motherboard `m2SataSlots` (M.2 slots accepting SATA drives; unknown → SATA M.2 drives are UNKNOWN).
- **PCBuild**: `id, name, revision, createdAt, updatedAt, entries[{componentId, category, quantity}]`. Limits: CPU/board/PSU/case/cooler 1,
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

## Storage
`<dataDir>/catalog.json` (+`.bak` last good copy; corrupted file quarantined as `.corrupt-<ts>` and restored from backup)
and `<dataDir>/builds/<id>.json`. Writes are temp-file + fsync + atomic rename.

## Not in this slice
Recommendations / budget (FR09, incl. issue #1 budget and no-result tests — next PR), alternatives embedded in
rule results (provided via compatible-only search instead), guides, market offers, assistant tools, server module, packaging. Price fields are intentionally absent
from Component: offers are a separate model (ARCHITECTURE.md).
