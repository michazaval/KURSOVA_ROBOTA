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

## 48-hour execution plan (from owner kickoff)
| Hours | Claude | Antigravity | Codex | Gate |
|---|---|---|---|---|
| 0–4 | Java schema/API contract, source proof spike | Layout concepts, one approved design, 3D spike | Review contracts, acceptance matrix, market-source and server feasibility | Shared DTO/schema frozen, blockers recorded |
| 4–12 | Domain, rules, JSON, seed catalog, API | Shared state, Studio/Workspace, scene | Independent core tests, scoped server setup plan | Runnable offline vertical slice |
| 12–24 | Integrate catalog/diagnostics and permitted market adapter | Connected UI, animations, offers | Qwen runtime benchmark/tool tests, tunnel setup with owner access | End-to-end offline build; online proof if available |
| 24–36 | Recommendations, error cases, integration fixes | Beginner guides, 3D polish, comparison | Review non-self-authored changes, outage/security tests | Feature freeze; P0 evidence |
| 36–44 | Fix P0 defects | Profile and polish Ultra | Independent E2E and installer tests | Release candidate |
| 44–48 | Package and smoke test | Final UX evidence | Review release evidence, limitations | Installer + academic materials |
Codex owns isolated deployment tasks and market-source feasibility research; Claude independently reviews Codex-authored changes. Claude retains Java server ownership; Codex independently reviews Claude-authored changes. Agree file boundaries before parallel edits. Existing M0 issues #1–4 remain starting points; owner/coordinator authorizes implementation after contracts. No paid resources. Prioritize core and honest external gate status over adding categories. No automatic merge or fabricated evidence.
