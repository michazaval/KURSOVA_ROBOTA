package ua.forge.core.compatibility;

import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.domain.*;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static ua.forge.core.compatibility.CompatibilityStatus.*;

class CompatibilityEngineTest {
    final CompatibilityEngine engine = CompatibilityEngine.withDefaultRules();
    final Instant now = Instant.parse("2026-12-01T10:00:00Z");

    ResolvedBuild resolved(List<Component> parts, InMemoryCatalog catalog) {
        PCBuild build = PCBuild.create("b-1", "Test", now);
        parts.forEach(p -> build.add(p, 1, now));
        return ResolvedBuild.resolve(build, catalog);
    }

    @Test
    void compatibleCompleteBuildPasses() {
        List<Component> parts = Fixtures.compatibleAm5Parts();
        CompatibilityReport report = engine.check(resolved(parts, new InMemoryCatalog(parts)));
        assertEquals(PASS, report.overall(), () -> report.results().toString());
        assertTrue(report.complete());
        assertEquals(engine.rules().size(), report.results().size());
    }

    @Test
    void conflictDominatesAndIsExplained() {
        List<Component> parts = List.of(Fixtures.cpuAm5(), Fixtures.boardLga1700(), Fixtures.ddr5Kit());
        CompatibilityReport report = engine.check(resolved(parts, new InMemoryCatalog(parts)));
        assertEquals(CONFLICT, report.overall());
        RuleResult socket = report.results().stream().filter(r -> r.ruleId().equals(SocketRule.ID)).findFirst().orElseThrow();
        assertEquals(CONFLICT, socket.status());
        assertFalse(report.complete());
        assertTrue(report.missingCategories().contains(ComponentCategory.PSU));
    }

    @Test
    void missingBiosDataMakesOtherwiseValidBuildUnknownNotPass() {
        Processor intel = Fixtures.cpu("t-cpu-i", "LGA1700", java.util.Set.of(MemoryType.DDR5), 65, true);
        List<Component> parts = List.of(intel, Fixtures.boardLga1700(), Fixtures.ddr5Kit(), Fixtures.nvme("t-ssd-1"),
                Fixtures.psu750(), Fixtures.caseAtx());
        CompatibilityReport report = engine.check(resolved(parts, new InMemoryCatalog(parts)));
        assertEquals(UNKNOWN, report.overall(), () -> report.results().toString());
    }

    @Test
    void referenceMissingFromCatalogIsUnknown() {
        List<Component> parts = Fixtures.compatibleAm5Parts();
        InMemoryCatalog catalog = new InMemoryCatalog(parts.subList(1, parts.size()));
        CompatibilityReport report = engine.check(resolved(parts, catalog));
        assertEquals(UNKNOWN, report.overall());
        assertEquals(CompatibilityEngine.CATALOG_REFERENCE_RULE, report.results().getFirst().ruleId());
        assertTrue(report.missingCategories().contains(ComponentCategory.CPU));
    }

    @Test
    void emptyBuildIsNotApplicableAndIncomplete() {
        CompatibilityReport report = engine.check(resolved(List.of(), new InMemoryCatalog(List.of())));
        assertEquals(NOT_APPLICABLE, report.overall());
        assertFalse(report.complete());
    }

    @Test
    void reportIsDeterministic() {
        List<Component> parts = Fixtures.compatibleAm5Parts();
        InMemoryCatalog catalog = new InMemoryCatalog(parts);
        assertEquals(engine.check(resolved(parts, catalog)), engine.check(resolved(parts, catalog)));
    }
}
