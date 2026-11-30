# FORGE — agent operating instructions
Read README, docs/PRD.md, ARCHITECTURE.md, DESIGN.md, DATA_AI.md, ROADMAP.md and ACADEMIC.md before work. Owner decisions override proposals. Ask coordinator for material scope/architecture changes. Do not fabricate completed work, prices, specs, test results or performance.
- ChatGPT: advisor/architect, specifications, task allocation and final evaluation; owner approves major decisions.
- Codex: Java core, API, server, integration and tests. Own core/, desktop-api/, server/, data/ schemas.
- Antigravity: UI/UX, React/Electron presentation, 3D, animation, asset provenance. Own desktop/ and assets/; agree interface/lifecycle with Codex.
- Claude: independent review, reproducible tests, security/performance; may implement explicitly assigned tasks on a separate branch but cannot independently approve own changes.
Use feature branches from develop, small reviewable PRs to develop, release PR to main. No force pushes, direct commits to shared branches after bootstrap, secrets, model weights, generated binaries or unlicensed assets. Coordinate overlapping files. Do not start implementation without a task/owner greenlight. No hosted CI automatically for initial docs-only bootstrap; future CI policy TBD, prefer local tests and deliberate checkpoints.
PR report: task, changed paths, architecture impact, actual commands/results, screenshots for UI, limitations, security/data implications, next action. Review blocking defects with severity and reproduction. No automatic merge by agents.

## Sprint constraints
Owner approved EUR 0 new spend, 48h target, Ultra only, automatic ONLINE/OFFLINE via Cloudflare Tunnel, server-only Qwen. Follow PRD v1.0 and time-boxed roadmap after integration. Do not buy, subscribe, bypass provider restrictions, or substitute fake live data. Protect P0 and record all blockers. No independent review of own code.
