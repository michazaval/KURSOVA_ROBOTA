# Architecture v1.0 baseline
Status: proposed technical baseline. Approved constraints: Java OOP authority, Windows desktop; central market and server-only Qwen are deferred bonuses B1/B2 (PRD v1.2).
> PRD v1.2 (2026-12-02): server/, market ingestion, assistant and Cloudflare Tunnel are deferred bonuses B1/B2; the release ships core/, desktop-api/ and desktop/ only, with `PriceProvider` backed by a local price file.

## Modules (planned)
- core/: Java 21 domain models, rules, services, repositories and tests; no UI/network dependency.
- desktop-api/: Spring Boot local API consuming core; bind loopback only, per-launch token, lifecycle controlled by Electron.
- desktop/: Electron main/preload + React/TypeScript renderer, shared state and design components, two layout shells, Three.js/R3F scene. No Node integration in renderer; context isolation, narrow IPC, external HTTP(S) product URLs validated.
- server/: modular Spring Boot application for market ingestion, catalog snapshots, assistant orchestration, authentication, rate limiting, SQLite and caches. One deployment; llama.cpp or Ollama separate inference process on RTX 2070 (choice after benchmark). No public raw inference endpoint.
- data/: licensed seed JSON, schemas and fixtures; assets/: licensed images/GLB with attribution; tests/: cross-layer acceptance; docs/: source of project decisions.
Use Maven multi-module or equivalent after spike; do not introduce parallel frameworks without approval.

## OOP domain
abstract Component: immutable identity, name, manufacturer; validated typed subclasses Processor, GraphicsCard, Motherboard, Memory, Storage, PowerSupply, ComputerCase, Cooling; later categories added deliberately. PCBuild aggregates components with slot/quantity constraints. ProductVariant distinguishes exact MPN/SKU, revision, kit and condition. PriceOffer is separate from component; money BigDecimal + currency, observedAt, availability, merchant and exact URL.
CompatibilityRule interface -> SocketRule, MemoryRule, BiosRule, ClearanceRule, LaneRule, ConnectorRule, PowerRule etc. CompatibilityEngine executes applicable rules; result PASS / CONFLICT / WARNING / UNKNOWN / NOT_APPLICABLE, explanation, affected IDs, evidence and suggested alternatives. Do not equate PCIe generation difference with incompatibility. Unknown facts cannot become PASS. Separate heuristic optimization from hard rules; no universal bottleneck percentage.
Repository interfaces: CatalogRepository, BuildRepository, OfferRepository; JSON implementations for catalog/builds, SQLite offer cache (bonus B1 only)/history. JSON schema version, atomic write, validation, migration, corruption handling and import/export.
PriceProvider adapters return normalized offers via permitted sources; provenance recorded. RecommendationStrategy ranks only validated candidates with transparent budget/usage rules. GuideStep and GuideService provide educational content. AssistantTool and AIProvider interfaces isolate inference.
Use encapsulation, inheritance, abstraction and polymorphism with behavior, not empty subclasses. Prefer composition for rules, builds and strategies.

## API proposal
Versioned DTOs and OpenAPI before integration. Catalog search, build CRUD/validate, recommendations, guides, market offers/snapshots, assistant stream/cancel. Java validates inputs and owns calculations. UI may render pending state but never duplicates authoritative rules. Persist build IDs/version; reject stale assistant changes. Use explicit error/status contracts.

## Packaging and quality
Windows installer bundles Java runtime and desktop API; local startup/health/shutdown handled automatically. Secrets outside Git; TLS/auth for remote server, request size/time limits, redacted logs, no shell tools for LLM. JUnit domain and serialization tests, frontend unit tests, Playwright/Electron E2E and low-end GPU profiling. All architecture decisions reviewed before production code.

## Network and deployment
Cloudflare Tunnel (outbound cloudflared) routes configured HTTPS API hostname to server loopback; actual hostname supplied by owner at deployment. Server and Qwen run on same dedicated host, inference stays loopback-only. No port forwarding; tunnel is not authorization. Public client cannot safely hold shared permanent secret; design narrowly scoped anonymous read API and abuse controls or short-lived access credentials for private Copilot, no user registration. Deployment gate: verify auth/rate limits, timeout and request size; never expose raw model. Client starts local core first, checks remote asynchronously, two user-visible network states ONLINE/OFFLINE; partial service health inline. Versioned snapshots validated and atomically swapped on reconnect; keep previous good snapshot and local builds. No local inference. Zero new paid dependencies.
