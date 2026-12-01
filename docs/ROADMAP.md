# Delivery roadmap
Status: M0 planning. Milestones below are a sequence; the 96-hour plan sets time-boxes, of which hour 48 (P0) and hour 88 (freeze) are hard checkpoints.
| Stage | Owner | Exit gate |
|---|---|---|
| M0 | ChatGPT / owner | Review PRD, technical decisions, issues; no feature implementation before baseline |
| M1 | Antigravity | Approved visual concept, prototype, both layouts, 3D performance spike |
| M2 | Claude | Java OOP domain, typed catalog, JSON roundtrip, search, rule tests |
| M3 | Claude + Codex (source research) | Permitted market source proof, normalization, cache, real URLs and timestamps |
| M4 | Claude + Antigravity | API contracts, connected builder, both UI modes, offline acceptance |
| M5 | Antigravity | Basic → Advanced → Ultimate 3D stages with measured performance |
| M6 | Claude + Codex (runtime/deployment) | Server Qwen benchmark, grounded tools, RAG, beginner guides, safe fallback |
| M7 | Team | Compare, price history, optimization, expanded categories |
| M8 | Codex | Independent review, compatibility fixtures, E2E, security and performance evidence |
| M9 | Team | Windows installer, clean-machine test, release 1.0 |
| M10 | Owner / ChatGPT | Ukrainian report, UML, presentation, user guide and live defense |
M1 and data/AI feasibility research may run in parallel with M2 after owner greenlight; agree API/schema before integration. P0 first. Advanced features may be staged, not represented as delivered. Codex independently reviews; no self-approval. Claude is the lead developer. Track concrete acceptance criteria in issues; evidence in PRs.

## 96-hour execution plan (from owner kickoff)
Owner extended the target from 48h to 96h on 2026-12-01. Hour 48 is a hard P0 checkpoint: the offline coursework must be defendable even if nothing after it lands.
| Hours | Claude | Antigravity | Codex | Gate |
|---|---|---|---|---|
| 0–4 | Java schema/API contract, source proof spike | Layout concepts, one approved design, 3D spike | Review contracts, acceptance matrix, market-source and server feasibility | Shared DTO/schema frozen (health DTO = PRD "Connectivity validation"), blockers recorded |
| 4–24 | Domain, rules, JSON, seed catalog, search, API; recommendations and guides backend if rules land early | Shared state, Studio/Workspace shells, base scene | Independent core tests, compatibility fixtures, synthetic connectivity fixtures; Qwen/GPU benchmark only as non-blocking side work (stops at hour 40) | Runnable offline vertical slice |
| 24–40 | Recommendations (FR09), guides backend, error cases, nonblocking health client (FR12a), packaging script | Connected UI in both layouts, basic 3D, beginner flow, OFFLINE state | Review non-self-authored changes, FR12a tests | P0 code-complete at hour 40 |
| 40–48 | Fix P0 defects, package installer | Fix P0 UI defects | Independent P0 E2E, clean-machine installer test (no deployment work) | **P0 checkpoint:** FR01–FR09 + FR12a evidence, installable offline build |
| 48–72 | Freeze snapshot DTO first; permitted market adapter, server API and `/api/v1/health`, snapshot swap (FR12c), assistant tools | ONLINE indicator and per-service status (FR12c), offers UI, Copilot UI | FR12c tests on mock server, Qwen runtime and tool tests, tunnel with owner access, outage/security tests | FR12c evidence; external gates FR10, FR11, FR12b proven or disclosed as blocked by hour 72 |
| 72–88 | Comparison, history, optimization, extra categories | Advanced/Ultimate 3D, animations, Ultra profiling | Independent E2E, gate hardening, performance evidence on reference and lower-end hardware | Feature freeze at hour 88 |
| 88–96 | Fix defects, package and smoke test | Final UX evidence | Review release evidence, limitations | Release candidate, installer + academic materials |
Codex owns isolated deployment tasks and market-source feasibility research; Claude independently reviews Codex-authored changes. Claude retains Java server ownership; Codex independently reviews Claude-authored changes. Agree file boundaries before parallel edits. Existing M0 issues #1–4 remain starting points; owner/coordinator authorizes implementation after contracts. No paid resources. Prioritize core and honest external gate status over adding categories. No automatic merge or fabricated evidence.
