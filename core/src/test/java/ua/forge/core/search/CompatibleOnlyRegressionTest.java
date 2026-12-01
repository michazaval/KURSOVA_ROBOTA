package ua.forge.core.search;

import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.domain.*;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** P1-1 of the PR #6 review: existing conflicts must not empty unrelated categories in compatible-only search. */
class CompatibleOnlyRegressionTest {
    final InMemoryCatalog catalog = new InMemoryCatalog(Fixtures.catalog());
    final SearchService search = new SearchService(catalog, CompatibilityEngine.withDefaultRules());
    final Instant now = Instant.parse("2026-12-01T10:00:00Z");

    List<String> compatible(PCBuild build, ComponentCategory category) {
        return search.search(new SearchQuery(null, category, List.of(), null, false, true, 100), build)
                .items().stream().map(Component::getId).toList();
    }

    PCBuild build(Component... parts) {
        PCBuild b = PCBuild.create("b-1", "B", now);
        for (Component p : parts) {
            b.add(p, 1, now);
        }
        return b;
    }

    @Test
    void existingPowerConflictDoesNotHideCasesDrivesOrCoolers() {
        // 105 CPU + 50 board + 320 GPU = 475 W > 450 W PSU: an existing power conflict.
        PCBuild b = build(Fixtures.cpuAm5(), Fixtures.boardAm5(), catalog.findById("t-gpu-long").orElseThrow(),
                catalog.findById("t-psu-450").orElseThrow());
        // The 360 mm GPU genuinely fits no fixture case (330 / 300 mm), so cases are correctly hidden by gpu-clearance,
        // not by the pre-existing power conflict; unrelated categories stay available.
        assertEquals(List.of(), compatible(b, ComponentCategory.CASE));
        assertEquals(List.of("t-ssd-1", "t-ssd-sata"), compatible(b, ComponentCategory.STORAGE));
        assertEquals(List.of("t-cooler"), compatible(b, ComponentCategory.COOLER));
    }

    @Test
    void existingPowerConflictDoesNotHideAFittingCase() {
        // 105 CPU + 50 board + 3 x 220 GPU = 815 W > 750 W PSU; the 300 mm GPUs fit the ATX case.
        PCBuild b = build(Fixtures.cpuAm5(), Fixtures.boardAm5(), Fixtures.psu750());
        b.add(Fixtures.gpuMid(), 3, now);
        assertEquals(List.of("t-case-atx"), compatible(b, ComponentCategory.CASE));
    }

    @Test
    void existingMemoryConflictDoesNotHideMatchingCpu() {
        PCBuild b = build(Fixtures.boardAm5(), catalog.findById("t-ram-ddr4").orElseThrow());
        assertTrue(compatible(b, ComponentCategory.CPU).contains("t-cpu-am5"));
    }

    @Test
    void singleSlotReplacementIsJudgedWithoutTheReplacedPart() {
        // Current CPU conflicts with the board; searching CPUs must offer the one that fits and hide the one that does not.
        PCBuild b = build(Fixtures.cpuLga1700(), Fixtures.boardAm5());
        assertEquals(List.of("t-cpu-am5"), compatible(b, ComponentCategory.CPU));
    }

    @Test
    void incompatibleKitIsHiddenEvenWhenMemoryRuleAlreadyConflicts() { // round 2, P2-B
        // 3 x 2 modules on a 4-slot DDR5 board: the memory rule already conflicts (slots).
        PCBuild b = build(Fixtures.cpuAm5(), Fixtures.boardAm5());
        b.add(Fixtures.ddr5Kit(), 3, now);
        assertEquals(List.of("t-ram-ddr5"), compatible(b, ComponentCategory.MEMORY), "DDR4 kit must not be offered for a DDR5 board");
    }

    @Test
    void tooLongGpuIsHiddenEvenWhenClearanceAlreadyConflicts() { // round 2, P2-B
        PCBuild b = build(Fixtures.caseAtx(), catalog.findById("t-gpu-long").orElseThrow());
        assertEquals(List.of("t-gpu-mid"), compatible(b, ComponentCategory.GPU));
    }

    @Test
    void candidateThatIntroducesANewConflictIsStillHidden() {
        PCBuild b = build(Fixtures.cpuAm5(), Fixtures.caseAtx(), Fixtures.psu750());
        assertEquals(List.of("t-gpu-mid"), compatible(b, ComponentCategory.GPU));
    }
}
