# Sample data (demo fixtures)
`catalog.sample.json` and `build.sample.json` are **synthetic demo fixtures** for frontend development and the
offline vertical slice. Every record is `UNVERIFIED`, ids start with `demo-` and names start with `[DEMO]`.
They describe plausible shapes, not real products; do not present them as manufacturer specifications or prices.
A verified starter catalog replaces them once sources are confirmed (see docs/DATA_AI.md).

Format: `docs/api/CONTRACT.md` (schemaVersion 1). The desktop API copies `catalog.sample.json` into an empty data
directory on first start.
