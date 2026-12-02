package ua.forge.core.compatibility;

import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;
import ua.forge.core.domain.*;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static ua.forge.core.Fixtures.*;
import static ua.forge.core.compatibility.CompatibilityRulesTest.build;
import static ua.forge.core.compatibility.CompatibilityStatus.*;

/** Regression tests for findings of the independent review of PR #6 (round 1). */
class ReviewRegressionTest {

    static Motherboard boardWith(Integer memorySlots, Integer maxMemoryGb, Integer m2Slots, Integer sataPorts, Integer m2SataSlots) {
        return new Motherboard("t-mb-x", "Board", "T", null, null, null, "AM5", "X", FormFactor.ATX, MemoryType.DDR5,
                memorySlots, maxMemoryGb, m2Slots, sataPorts, m2SataSlots, Set.of("t-cpu-am5"));
    }

    static Storage sataM2(String id) {
        return new Storage(id, "M.2 SATA " + id, "T", null, null, null, StorageInterface.SATA_M2, 500);
    }

    @Nested
    class SataM2 { // P1-2
        final StorageRule rule = new StorageRule();

        @Test
        void unknownSataSupportInM2SlotsIsUnknownNotPass() {
            assertEquals(UNKNOWN, rule.evaluate(build(boardWith(4, 192, 2, 4, null), sataM2("s1"))).status());
        }

        @Test
        void nvmeOnlyM2SlotsConflict() {
            RuleResult r = rule.evaluate(build(boardAm5(), sataM2("s1"))); // fixture board: m2SataSlots = 0
            assertEquals(CONFLICT, r.status());
            assertEquals("0", r.evidence().get("motherboard.m2SataSlots"));
        }

        @Test
        void sataCapableSlotPasses() {
            assertEquals(PASS, rule.evaluate(build(boardWith(4, 192, 2, 4, 1), sataM2("s1"), nvme("n1"))).status());
        }

        @Test
        void nvmeDoesNotNeedSataSupportData() {
            assertEquals(PASS, rule.evaluate(build(boardWith(4, 192, 2, 4, null), nvme("n1"))).status());
        }

        @Test
        void sataSlotsCannotExceedM2Slots() {
            assertThrows(ValidationException.class, () -> boardWith(4, 192, 1, 4, 2));
        }
    }

    @Nested
    class UnknownBoardFacts { // P2-10: per-rule unknown cases
        @Test
        void unknownM2SlotsOrSataPortsAreUnknown() {
            assertEquals(UNKNOWN, new StorageRule().evaluate(build(boardWith(4, 192, null, 4, 0), nvme("n1"))).status());
            assertEquals(UNKNOWN, new StorageRule().evaluate(build(boardWith(4, 192, 2, null, 0), sata("s1"))).status());
        }

        @Test
        void unknownMemorySlotsOrMaximumAreUnknown() {
            assertEquals(UNKNOWN, new MemoryRule().evaluate(build(cpuAm5(), boardWith(null, 192, 2, 4, 0), ddr5Kit())).status());
            assertEquals(UNKNOWN, new MemoryRule().evaluate(build(cpuAm5(), boardWith(4, null, 2, 4, 0), ddr5Kit())).status());
        }

        @Test
        void unknownPsuWattageIsUnknown() {
            PowerSupply unknown = psu("t-psu-u", null, Map.of());
            assertEquals(UNKNOWN, new PowerRule().evaluate(build(cpuAm5(), boardAm5(), unknown)).status());
        }
    }

    @Nested
    class Connectors { // P2-1
        final PsuConnectorRule rule = new PsuConnectorRule();
        final GraphicsCard unknownGpu = gpu("t-g-unknown", 300, 200, null);
        final GraphicsCard hungryGpu = gpu("t-g-hungry", 300, 300, Map.of(PowerConnector.PCIE_8PIN, 3));
        final PowerSupply noPlugs = psu("t-p", 1000, Map.of());

        @Test
        void knownShortageIsConflictEvenWithUnknownGpuInEitherOrder() {
            assertEquals(CONFLICT, rule.evaluate(build(unknownGpu, hungryGpu, noPlugs)).status());
            assertEquals(CONFLICT, rule.evaluate(build(hungryGpu, unknownGpu, noPlugs)).status());
        }

        @Test
        void unknownGpuWithEnoughPlugsForKnownOnesIsUnknown() {
            PowerSupply plenty = psu("t-p", 1000, Map.of(PowerConnector.PCIE_8PIN, 6));
            assertEquals(UNKNOWN, rule.evaluate(build(unknownGpu, hungryGpu, plenty)).status());
        }
    }

    @Nested
    class CoolerPresence { // P2-4
        final CoolerRule rule = new CoolerRule();

        Processor cpuWithBox(Boolean box) {
            return new Processor("t-cpu-b", "CPU", "T", null, null, null, "AM5", 6, 12, null, 65,
                    Set.of(MemoryType.DDR5), true, null, box);
        }

        @Test
        void missingCoolerDependsOnBoxCooler() {
            assertEquals(UNKNOWN, rule.evaluate(build(cpuWithBox(null), boardAm5())).status());
            assertEquals(WARNING, rule.evaluate(build(cpuWithBox(false), boardAm5())).status());
            assertEquals(PASS, rule.evaluate(build(cpuWithBox(true), boardAm5())).status());
        }

        @Test
        void completeBuildWithoutCoolerIsNotVerifiedCompatible() {
            List<Component> parts = Fixtures.compatibleAm5Parts().stream().filter(c -> c.category() != ComponentCategory.COOLER).toList();
            CompatibilityReport report = CompatibilityEngine.withDefaultRules().check(ResolvedBuild.of(
                    parts.stream().map(c -> new ResolvedBuild.Item<>(c, 1)).toList()));
            assertEquals(UNKNOWN, report.overall(), "fixture CPU has unknown box-cooler bundling");
            assertFalse(report.verifiedCompatible());
        }
    }

    @Nested
    class PowerBasis { // P2-8
        @Test
        void packagePowerLimitIsPreferredOverTdpAndDisclosed() {
            Processor cpu = new Processor("t-cpu-p", "CPU", "T", null, null, null, "AM5", 8, 16, null, 125,
                    Set.of(MemoryType.DDR5), true, 253, null);
            assertEquals(253, cpu.estimatedPowerDrawW().orElseThrow());
            RuleResult r = new PowerRule().evaluate(build(cpu, boardAm5(), psu750()));
            assertEquals("maxPowerW", r.evidence().get("cpu.estimateBasis"));
            assertEquals("303", r.evidence().get("estimatedDrawW"));
            assertEquals("tdpW", new PowerRule().evaluate(build(cpuAm5(), boardAm5(), psu750())).evidence().get("cpu.estimateBasis"));
            assertThrows(ValidationException.class, () -> new Processor("t-c", "C", "T", null, null, null, "AM5", 8, 16, null, 125,
                    null, null, 100, null));
        }
    }

    @Nested
    class ReportQualification { // P2-10: unverified inputs are surfaced
        @Test
        void reportListsUnverifiedComponentsAndCompleteness() {
            List<Component> parts = Fixtures.compatibleAm5Parts();
            CompatibilityReport report = CompatibilityEngine.withDefaultRules().check(ResolvedBuild.of(
                    parts.stream().map(c -> new ResolvedBuild.Item<>(c, 1)).toList()));
            assertTrue(report.verifiedCompatible());
            assertEquals(parts.size(), report.unverifiedComponentIds().size());

            Processor boxed = new Processor("t-cpu-am5", "CPU", "T", null, null, null, "AM5", 6, 12, null, 65,
                    Set.of(MemoryType.DDR5), true, null, true);
            CompatibilityReport partial = CompatibilityEngine.withDefaultRules().check(build(boxed, boardAm5()));
            assertEquals(PASS, partial.overall());
            assertFalse(partial.verifiedCompatible(), "PASS among chosen parts is not a compatible PC");
        }
    }
}
