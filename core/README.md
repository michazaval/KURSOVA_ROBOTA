# Java Core
Framework-free Java 21: typed component hierarchy (`domain`), `PCBuild` aggregate, `CompatibilityRule` implementations and
`CompatibilityEngine` (`compatibility`), multi-criteria `SearchService` (`search`), repositories (`catalog`) and strict
JSON persistence with atomic writes and backup recovery (`persistence`). Only dependency: Jackson databind.
Tests: `mvn -pl core test` (fixtures in `src/test/.../Fixtures.java` are synthetic).
