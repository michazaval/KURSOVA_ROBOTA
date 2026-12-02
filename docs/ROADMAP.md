# Delivery roadmap
Status: M0 planning. Milestones below are a sequence; the 96-hour plan sets time-boxes, of which hour 48 (P0) and hour 88 (freeze) are hard checkpoints.
| Stage | Owner | Exit gate |
|---|---|---|
| M0 | ChatGPT / owner | Review PRD, technical decisions, issues; no feature implementation before baseline |
| M1 | Antigravity | Approved visual concept, prototype, both layouts, 3D performance spike |
| M2 | Claude | Java OOP domain, typed catalog, JSON roundtrip, search, rule tests |
| M3 | Claude + Codex | Curated catalog and local price file (FR02, FR10); live market source = bonus B1 |
| M4 | Claude + Antigravity | API contracts, connected builder, both UI modes, offline acceptance |
| M5 | Antigravity | Basic 3D with exploded view, then 3D polish (FR13); Ultimate 3D removed |
| M6 | Claude + Codex | Beginner guides; server Qwen, grounded tools = bonus B2 |
| M7 | Team | Upgrade suggestions and value optimization over known prices (FR14); price history = B1, expanded categories removed |
| M8 | Codex | Independent review, compatibility fixtures, E2E, security and performance evidence |
| M9 | Team | Windows installer, clean-machine test, release 1.0 |
| M10 | Owner / ChatGPT | Ukrainian report, UML, presentation, user guide and live defense |
M1 and data/AI feasibility research may run in parallel with M2 after owner greenlight; agree API/schema before integration. P0 first. Advanced features may be staged, not represented as delivered. Codex independently reviews; no self-approval. Claude is the lead developer. Track concrete acceptance criteria in issues; evidence in PRs.

## 96-hour execution plan (from owner kickoff 2026-12-01 20:46 Kyiv)
Owner extended the target from 48h to 96h on 2026-12-01 and cut scope to an offline release on 2026-12-02 (PRD v1.2). Hour 48 is a hard P0 checkpoint; bonuses B1 (live prices) and B2 (Qwen + server + tunnel) start only after it, in that order.
| Hours | Claude | Antigravity | Codex | Gate |
|---|---|---|---|---|
| 0–4 | Java schema/API contract | Layout concepts, one approved design, 3D spike | Review contracts, acceptance matrix | Shared DTO/schema frozen, blockers recorded |
| 4–24 | Domain, rules, JSON, search, API; recommendations if rules land early | Shared state, Studio/Workspace, base scene; client on Claude's contract | Independent core tests, compatibility fixtures; start curated catalog research (real specs with source URLs) | Runnable offline vertical slice |
| 24–40 | Recommendations (FR09), local price file + CSV import via `PriceProvider` (FR10), guides backend, packaging script | Obsidian polish, budget/price-source UI, beginner flow, basic 3D + exploded view; remove airflow and Copilot UI | Curated catalog (≥7 real items per category, all rule-relevant fields filled or explicitly unknown) and curated price file (FR02, FR10) in one data PR by hour 30, reviewed by Claude; external reviews of PR #6 and PR #10 | P0 code-complete at hour 40; installer or portable fallback decided |
| 40–48 | Fix P0 defects, package installer | Fix P0 UI defects | Independent P0 E2E, clean-machine installer test | **P0 checkpoint:** FR01–FR10 evidence, installable offline build |
| 48–72 | P1 upgrades/value optimization (FR14); bonus B1 live adapter only if a permitted source is proven | Design polish, 3D polish (FR13), Ultra profiling | Bonus B1 source research and review; B2 deploy preparation (benchmark already done) | Go/no-go for B2 at hour 72 based on P0 health |
| 72–88 | Bonus B2 server, assistant tools, health (if go) | Copilot UI and ONLINE/OFFLINE (if go); final polish | B2 tunnel/security tests (if go), independent E2E, performance evidence | Feature freeze at hour 88; unfinished bonuses dropped |
| 88–96 | Fix defects, package and smoke test | Final UX evidence | Review release evidence, limitations | Release candidate, installer + academic materials |
Codex owns isolated deployment tasks and market-source feasibility research; Claude independently reviews Codex-authored changes. Claude retains Java server ownership; Codex independently reviews Claude-authored changes. Agree file boundaries before parallel edits. Existing M0 issues #1–4 remain starting points; owner/coordinator authorizes implementation after contracts. No paid resources. Prioritize core and honest external gate status over adding categories. No automatic merge or fabricated evidence.
