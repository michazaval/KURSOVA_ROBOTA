# Guides and glossary (FR08)
`guides.json` and `glossary.json` are original Ukrainian educational texts for the offline release, versioned
(`schemaVersion: 1`) and validated strictly at startup (`ua.forge.core.guide.GuideService`): unique ids, glossary
cross-references, rule ids of the compatibility engine, bounded plain text (no markup). They contain no product specs
or prices. Served by `GET /api/v1/guides`, `/guides/{id}`, `/guides/{id}/progress?buildId=`, `/glossary`, `/glossary/{id}`.
