package ua.forge.core.compatibility;

import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import ua.forge.core.domain.*;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static ua.forge.core.Fixtures.*;
import static ua.forge.core.compatibility.CompatibilityStatus.*;

class CompatibilityRulesTest {

    static ResolvedBuild build(Component... parts) {
        return ResolvedBuild.of(Arrays.stream(parts).map(c -> new ResolvedBuild.Item<>(c, 1)).toList());
    }

    @SafeVarargs
    static ResolvedBuild buildQ(ResolvedBuild.Item<Component>... items) {
        return ResolvedBuild.of(List.of(items));
    }

    static ResolvedBuild.Item<Component> item(Component c, int q) {
        return new ResolvedBuild.Item<>(c, q);
    }

    @Nested
    class Socket {
        final SocketRule rule = new SocketRule();

        @Test
        void am5CpuOnLga1700BoardIsConflictWithExplanation() {
            RuleResult r = rule.evaluate(build(cpuAm5(), boardLga1700()));
            assertEquals(CONFLICT, r.status());
            assertTrue(r.message().contains("AM5") && r.message().contains("LGA1700"), r.message());
            assertEquals(List.of("t-cpu-am5", "t-mb-lga1700"), r.affectedIds());
            assertEquals("AM5", r.evidence().get("cpu.socket"));
        }

        @Test
        void matchingSocketPasses() {
            assertEquals(PASS, rule.evaluate(build(cpuAm5(), boardAm5())).status());
        }

        @Test
        void socketComparisonIsCaseInsensitive() {
            Processor lower = cpu("t-cpu-x", "am5", Set.of(MemoryType.DDR5), 65, true);
            assertEquals(PASS, rule.evaluate(build(lower, boardAm5())).status());
        }

        @Test
        void missingSocketIsUnknownNotPass() {
            Processor unknown = cpu("t-cpu-x", null, Set.of(MemoryType.DDR5), 65, true);
            assertEquals(UNKNOWN, rule.evaluate(build(unknown, boardAm5())).status());
        }

        @Test
        void notApplicableWithoutBoard() {
            assertEquals(NOT_APPLICABLE, rule.evaluate(build(cpuAm5())).status());
        }
    }

    @Nested
    class Bios {
        final BiosRule rule = new BiosRule();

        @Test
        void missingBiosDataIsUnknown() {
            Processor intel = cpuLga1700();
            RuleResult r = rule.evaluate(build(intel, boardLga1700()));
            assertEquals(UNKNOWN, r.status());
        }

        @Test
        void listedCpuPasses() {
            assertEquals(PASS, rule.evaluate(build(cpuAm5(), boardAm5())).status());
        }

        @Test
        void unlistedCpuIsWarningNotConflict() {
            Processor other = cpu("t-cpu-am5-new", "AM5", Set.of(MemoryType.DDR5), 65, true);
            assertEquals(WARNING, rule.evaluate(build(other, boardAm5())).status());
        }

        @Test
        void differentSocketsAreLeftToSocketRule() {
            assertEquals(NOT_APPLICABLE, rule.evaluate(build(cpuAm5(), boardLga1700())).status());
        }
    }

    @Nested
    class MemoryChecks {
        final MemoryRule rule = new MemoryRule();

        @Test
        void ddr4KitOnDdr5BoardIsConflict() {
            RuleResult r = rule.evaluate(build(cpuAm5(), boardAm5(), memory("t-ram-ddr4", MemoryType.DDR4, 2, 16)));
            assertEquals(CONFLICT, r.status());
            assertEquals("DDR4", r.evidence().get("memory.type"));
        }

        @Test
        void cpuNotSupportingTypeIsConflict() {
            Processor ddr4Only = cpu("t-cpu-old", "AM5", Set.of(MemoryType.DDR4), 65, true);
            assertEquals(CONFLICT, rule.evaluate(build(ddr4Only, boardAm5(), ddr5Kit())).status());
        }

        @Test
        void compatibleKitPasses() {
            RuleResult r = rule.evaluate(build(cpuAm5(), boardAm5(), ddr5Kit()));
            assertEquals(PASS, r.status());
            assertEquals("32", r.evidence().get("memory.totalGb"));
        }

        @Test
        void moreModulesThanSlotsIsConflict() {
            RuleResult r = rule.evaluate(buildQ(item(cpuAm5(), 1), item(boardAm5(), 1), item(ddr5Kit(), 3)));
            assertEquals(CONFLICT, r.status());
            assertEquals("6", r.evidence().get("memory.modules"));
        }

        @Test
        void capacityAboveBoardMaximumIsConflict() {
            Memory big = memory("t-ram-big", MemoryType.DDR5, 4, 64);
            Motherboard small = new Motherboard("t-mb-small", "Small", "T", null, null, null, "AM5", "X", FormFactor.ATX,
                    MemoryType.DDR5, 4, 128, 2, 4, 0, null);
            assertEquals(CONFLICT, rule.evaluate(build(small, big)).status());
        }

        @Test
        void unknownMemoryTypeIsUnknown() {
            assertEquals(UNKNOWN, rule.evaluate(build(cpuAm5(), boardAm5(), memory("t-ram-u", null, 2, 16))).status());
        }
    }

    @Nested
    class Physical {
        @Test
        void atxBoardInItxCaseIsConflict() {
            ComputerCase itx = pcCase("t-case-itx", Set.of(FormFactor.MINI_ITX), 300, 70, Set.of());
            assertEquals(CONFLICT, new FormFactorRule().evaluate(build(boardAm5(), itx)).status());
        }

        @Test
        void boardFormFactorPasses() {
            assertEquals(PASS, new FormFactorRule().evaluate(build(boardAm5(), caseAtx())).status());
        }

        @Test
        void unknownCaseFormFactorsIsUnknown() {
            ComputerCase unknown = pcCase("t-case-u", null, 300, 160, null);
            assertEquals(UNKNOWN, new FormFactorRule().evaluate(build(boardAm5(), unknown)).status());
        }

        @Test
        void tooLongGpuIsConflictAndExactFitPasses() {
            GpuClearanceRule rule = new GpuClearanceRule();
            assertEquals(CONFLICT, rule.evaluate(build(gpu("t-g", 331, 200, Map.of()), caseAtx())).status());
            assertEquals(PASS, rule.evaluate(build(gpu("t-g", 330, 200, Map.of()), caseAtx())).status());
        }

        @Test
        void missingGpuLengthIsUnknown() {
            assertEquals(UNKNOWN, new GpuClearanceRule().evaluate(build(gpu("t-g", null, 200, Map.of()), caseAtx())).status());
        }

        @Test
        void tallAirCoolerIsConflict() {
            Cooler tall = airCooler("t-tall", 170, Set.of("AM5"));
            RuleResult r = new CoolerRule().evaluate(build(cpuAm5(), tall, caseAtx()));
            assertEquals(CONFLICT, r.status());
            assertEquals("170", r.evidence().get("cooler.heightMm"));
        }

        @Test
        void coolerWithoutSocketMountIsConflict() {
            Cooler intelOnly = airCooler("t-c", 150, Set.of("LGA1700"));
            assertEquals(CONFLICT, new CoolerRule().evaluate(build(cpuAm5(), intelOnly, caseAtx())).status());
        }

        @Test
        void aioRadiatorNeedsCaseMount() {
            Cooler aio = new Cooler("t-aio", "AIO", "T", null, null, null, CoolerType.AIO, Set.of("AM5"), null, 280);
            assertEquals(CONFLICT, new CoolerRule().evaluate(build(cpuAm5(), aio, caseAtx())).status());
            Cooler aio360 = new Cooler("t-aio3", "AIO", "T", null, null, null, CoolerType.AIO, Set.of("AM5"), null, 360);
            assertEquals(PASS, new CoolerRule().evaluate(build(cpuAm5(), aio360, caseAtx())).status());
        }

        @Test
        void unknownCoolerHeightIsUnknown() {
            assertEquals(UNKNOWN, new CoolerRule().evaluate(build(cpuAm5(), airCooler("t-c", null, Set.of("AM5")), caseAtx())).status());
        }

        @Test
        void psuFormFactorMismatchIsConflict() {
            PowerSupply sfx = new PowerSupply("t-sfx", "SFX", "T", null, null, null, 600, PsuFormFactor.SFX, null, Map.of());
            assertEquals(CONFLICT, new PsuFormFactorRule().evaluate(build(sfx, caseAtx())).status());
            assertEquals(PASS, new PsuFormFactorRule().evaluate(build(psu750(), caseAtx())).status());
        }
    }

    @Nested
    class StorageChecks {
        final StorageRule rule = new StorageRule();

        @Test
        void tooManyNvmeDrivesIsConflict() {
            assertEquals(CONFLICT, rule.evaluate(build(boardAm5(), nvme("a1"), nvme("a2"), nvme("a3"))).status());
        }

        @Test
        void quantityCountsTowardsSlots() {
            assertEquals(CONFLICT, rule.evaluate(buildQ(item(boardAm5(), 1), item(nvme("a1"), 3))).status());
            assertEquals(PASS, rule.evaluate(buildQ(item(boardAm5(), 1), item(nvme("a1"), 2), item(sata("s1"), 4))).status());
        }

        @Test
        void tooManySataDrivesIsConflict() {
            assertEquals(CONFLICT, rule.evaluate(buildQ(item(boardAm5(), 1), item(sata("s1"), 5))).status());
        }

        @Test
        void unknownInterfaceIsUnknown() {
            Storage unknown = new Storage("t-u", "U", "T", null, null, null, null, 500);
            assertEquals(UNKNOWN, rule.evaluate(build(boardAm5(), unknown)).status());
        }
    }

    @Nested
    class Power {
        final PowerRule rule = new PowerRule();

        @Test
        void drawAbovePsuRatingIsConflict() {
            PowerSupply small = psu("t-psu-300", 300, Map.of(PowerConnector.PCIE_8PIN, 2));
            RuleResult r = rule.evaluate(build(cpuAm5(), boardAm5(), gpuMid(), small));
            // 105 CPU + 50 board + 220 GPU = 375 W > 300 W
            assertEquals(CONFLICT, r.status());
            assertEquals("375", r.evidence().get("estimatedDrawW"));
        }

        @Test
        void highLoadIsWarning() {
            PowerSupply p = psu("t-psu-450", 450, Map.of(PowerConnector.PCIE_8PIN, 2));
            // 375 / 450 = 84% > 80%
            assertEquals(WARNING, rule.evaluate(build(cpuAm5(), boardAm5(), gpuMid(), p)).status());
        }

        @Test
        void comfortableLoadPasses() {
            assertEquals(PASS, rule.evaluate(build(cpuAm5(), boardAm5(), gpuMid(), psu750())).status());
        }

        @Test
        void gpuQuantityMultipliesDraw() {
            RuleResult r = rule.evaluate(buildQ(item(cpuAm5(), 1), item(boardAm5(), 1), item(gpuMid(), 3), item(psu750(), 1)));
            // 105 + 50 + 3 * 220 = 815 W > 750 W
            assertEquals(CONFLICT, r.status());
        }

        @Test
        void unknownDrawIsUnknownNotPass() {
            Processor unknownTdp = cpu("t-cpu-u", "AM5", Set.of(MemoryType.DDR5), null, true);
            assertEquals(UNKNOWN, rule.evaluate(build(unknownTdp, boardAm5(), psu750())).status());
        }
    }

    @Nested
    class Connectors {
        final PsuConnectorRule rule = new PsuConnectorRule();

        @Test
        void missingEightPinIsConflict() {
            PowerSupply onePlug = psu("t-p", 750, Map.of(PowerConnector.PCIE_8PIN, 1));
            assertEquals(CONFLICT, rule.evaluate(build(gpuMid(), onePlug)).status());
        }

        @Test
        void enoughPlugsPass() {
            assertEquals(PASS, rule.evaluate(build(gpuMid(), psu750())).status());
        }

        @Test
        void eightPinCoversSixPin() {
            GraphicsCard sixPin = gpu("t-g6", 250, 150, Map.of(PowerConnector.PCIE_6PIN, 1));
            assertEquals(PASS, rule.evaluate(build(sixPin, psu("t-p", 600, Map.of(PowerConnector.PCIE_8PIN, 1)))).status());
        }

        @Test
        void twelveVoltViaAdapterIsWarningOtherwiseConflict() {
            GraphicsCard modern = gpu("t-g12", 330, 300, Map.of(PowerConnector.PCIE_12V_2X6, 1));
            assertEquals(WARNING, rule.evaluate(build(modern, psu750())).status());
            assertEquals(CONFLICT, rule.evaluate(build(modern, psu("t-p", 750, Map.of(PowerConnector.PCIE_8PIN, 2)))).status());
            assertEquals(PASS, rule.evaluate(build(modern, psu("t-p", 850, Map.of(PowerConnector.PCIE_12V_2X6, 1)))).status());
        }

        @Test
        void unknownConnectorsAreUnknown() {
            assertEquals(UNKNOWN, rule.evaluate(build(gpuMid(), psu("t-p", 750, null))).status());
            assertEquals(UNKNOWN, rule.evaluate(build(gpu("t-g", 300, 200, null), psu750())).status());
        }
    }

    @Nested
    class Display {
        final DisplayOutputRule rule = new DisplayOutputRule();

        @Test
        void cpuWithoutIgpuAndNoGpuIsWarningNotConflict() {
            assertEquals(WARNING, rule.evaluate(build(cpuLga1700(), boardLga1700())).status());
        }

        @Test
        void igpuPassesAndUnknownIsUnknown() {
            assertEquals(PASS, rule.evaluate(build(cpuAm5())).status());
            assertEquals(UNKNOWN, rule.evaluate(build(cpu("t-c", "AM5", Set.of(MemoryType.DDR5), 65, null))).status());
            assertEquals(NOT_APPLICABLE, rule.evaluate(build(cpuLga1700(), gpuMid())).status());
        }
    }
}
