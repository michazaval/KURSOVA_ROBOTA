# Delivery roadmap
Status: M0 planning. Sequence, not calendar commitments.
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
| 0–4 | Java schema/API contract, source proof spike | Layout concepts, one approved design, 3D spike | Review contracts, acceptance matrix, market-source and server feasibility | Shared DTO/schema frozen, blockers recorded |
| 4–24 | Domain, rules, JSON, seed catalog, search, API | Shared state, Studio/Workspace shells, base scene | Independent core tests, compatibility fixtures | Runnable offline vertical slice |
| 24–48 | Recommendations, guides backend, error cases, packaging | Connected UI in both layouts, basic 3D, beginner flow | Review non-self-authored changes, installer clean-machine test | **P0 checkpoint:** FR01–FR09 evidence, installable offline build |
| 48–72 | Permitted market adapter, server API, assistant tools | Offers UI, ONLINE/OFFLINE states, Copilot UI | Qwen runtime and tool tests, tunnel with owner access, outage/security tests | External gates FR10–FR12 proven or disclosed as blocked |
| 72–88 | Comparison, history, optimization, extra categories | Advanced/Ultimate 3D, animations, Ultra profiling | Independent E2E, performance evidence on reference and lower-end hardware | Feature freeze at hour 88 |
| 88–96 | Fix defects, package and smoke test | Final UX evidence | Review release evidence, limitations | Release candidate, installer + academic materials |
Codex owns isolated deployment tasks and market-source feasibility research; Claude independently reviews Codex-authored changes. Claude retains Java server ownership; Codex independently reviews Claude-authored changes. Agree file boundaries before parallel edits. Existing M0 issues #1–4 remain starting points; owner/coordinator authorizes implementation after contracts. No paid resources. Prioritize core and honest external gate status over adding categories. No automatic merge or fabricated evidence.
