package ua.forge.core.upgrade;

import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.domain.*;
import ua.forge.core.price.*;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** FR14: upgrade suggestions with TEST-ONLY prices (test.invalid URLs). */
class UpgradeAdvisorTest {
    static final Instant NOW = Instant.parse("2026-12-03T10:00:00Z");
    static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);

    static PriceBook prices(Map<String, String> byId) {
        return id -> byId.containsKey(id)
                ? List.of(new LocalPrice(id, new BigDecimal(byId.get(id)), "shop", "https://test.invalid/" + id, LocalDate.of(2026, 12, 2)))
                : List.of();
    }

    static Processor cpu(String id, int cores, double boost, int tdp) {
        return new Processor(id, "CPU " + id, "T", null, null, null, "AM5", cores, cores * 2, boost, tdp,
                Set.of(MemoryType.DDR5), true, null, null);
    }

    /** Same chip as the {@code t-gpu-mid} fixture. */
    static GraphicsCard gpu(String id, int vram, int length, int power) {
        return gpu(id, "TGPU", vram, length, power);
    }

    static GraphicsCard gpu(String id, String chip, int vram, int length, int power) {
        return new GraphicsCard(id, "GPU " + id, "T", null, null, null, chip, vram, length, power, Map.of(PowerConnector.PCIE_8PIN, 1));
    }

    static List<Component> catalogParts(Component... extra) {
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        // same board as the fixture, with BIOS support listed for the test CPUs (t-cpu-nobios deliberately missing)
        parts.replaceAll(c -> c.getId().equals("t-mb-am5")
                ? Fixtures.board("t-mb-am5", "AM5", FormFactor.ATX, MemoryType.DDR5,
                        Set.of("t-cpu-am5", "t-cpu-12", "t-cpu-16", "t-cpu-slow", "t-cpu-unk"))
                : c);
        parts.addAll(List.of(extra));
        return parts;
    }

    static PCBuild build(List<Component> parts, String... ids) {
        PCBuild b = PCBuild.create("b-1", "B", NOW);
        for (String id : ids) {
            b.add(parts.stream().filter(c -> c.getId().equals(id)).findFirst().orElseThrow(), 1, NOW);
        }
        return b;
    }

    static final String[] BASE = {"t-cpu-am5", "t-mb-am5", "t-ram-ddr5", "t-gpu-mid", "t-ssd-1", "t-psu-750", "t-case-atx", "t-cooler"};

    UpgradeResult suggest(List<Component> parts, PCBuild b, PriceBook book, String budget) {
        return new UpgradeAdvisor(new InMemoryCatalog(parts), CompatibilityEngine.withDefaultRules(), CLOCK)
                .suggest(b, book, budget == null ? null : new BigDecimal(budget));
    }

    static List<String> replacements(UpgradeResult r) {
        return r.proposals().stream().map(UpgradeProposal::replacementComponentId).toList();
    }

    @Test
    void proposalsAreRankedByGainPerThousandAndExplainedInUkrainian() {
        // CPU fixture: 8 cores, 16 threads, 5.0 GHz. GPU fixture: 12 GB.
        List<Component> parts = catalogParts(cpu("t-cpu-12", 12, 5.0, 105), cpu("t-cpu-16", 16, 5.0, 105), gpu("t-gpu-24", 24, 300, 220));
        UpgradeResult r = suggest(parts, build(parts, BASE), prices(Map.of("t-cpu-12", "10000", "t-cpu-16", "40000", "t-gpu-24", "20000")), null);
        // t-cpu-12: cores +50 %, threads +50 %, clock 0 -> 33.3 % / 10 = 3.33; t-cpu-16: 66.7 % / 40 = 1.67;
        // t-gpu-24: VRAM +100 % / 20 = 5.00
        assertEquals(List.of("t-gpu-24", "t-cpu-12"), replacements(r), r.notes().toString());
        UpgradeProposal gpu = r.proposals().getFirst();
        assertEquals(new BigDecimal("100.0"), gpu.gainPercent());
        assertEquals(new BigDecimal("5.00"), gpu.gainPerThousandUah());
        assertEquals(new BigDecimal("20000.00"), gpu.costUah());
        assertEquals(PriceSource.LOCAL, gpu.price().source());
        assertTrue(gpu.explanationUk().contains("12 → 24") && gpu.explanationUk().contains("2026-12-02"), gpu.explanationUk());
        assertEquals(new BigDecimal("33.3"), r.proposals().get(1).gainPercent());
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("не вимірювання продуктивності")));
        assertEquals(build(parts, BASE).getRevision(), r.buildRevision());
    }

    @Test
    void atMostOneProposalPerCategoryAndAtMostThree() {
        List<Component> parts = catalogParts(cpu("t-cpu-12", 12, 5.0, 105), cpu("t-cpu-16", 16, 5.0, 105), gpu("t-gpu-24", 24, 300, 220),
                Fixtures.memory("t-ram-big", MemoryType.DDR5, 2, 48),
                new Storage("t-ssd-big", "Big SSD", "T", null, null, null, StorageInterface.NVME_M2, 4000));
        Map<String, String> p = Map.of("t-cpu-12", "10000", "t-cpu-16", "40000", "t-gpu-24", "20000", "t-ram-big", "10000", "t-ssd-big", "10000");
        UpgradeResult r = suggest(parts, build(parts, BASE), prices(p), null);
        assertEquals(UpgradeAdvisor.MAX_PROPOSALS, r.proposals().size());
        assertEquals(3, r.proposals().stream().map(UpgradeProposal::category).distinct().count());
        assertEquals(List.of("t-ssd-big", "t-ram-big", "t-gpu-24"), replacements(r),
                "per 1000 UAH: SSD 300 %/10, RAM (capacity +200 %, speed 0 -> 100 %)/10, GPU 100 %/20; CPU 33.3 %/10 is fourth");
    }

    @Test
    void extraBudgetLimitsTheCostOfOneReplacement() {
        List<Component> parts = catalogParts(cpu("t-cpu-12", 12, 5.0, 105), gpu("t-gpu-24", 24, 300, 220));
        PriceBook book = prices(Map.of("t-cpu-12", "10000", "t-gpu-24", "20000"));
        assertEquals(List.of("t-cpu-12"), replacements(suggest(parts, build(parts, BASE), book, "15000")));
        UpgradeResult none = suggest(parts, build(parts, BASE), book, "500");
        assertTrue(none.proposals().isEmpty());
        assertTrue(none.notes().stream().anyMatch(n -> n.contains("не вкладається")), none.notes().toString());
    }

    @Test
    void unpricedCandidatesAreNeverProposedAndAreCounted() {
        List<Component> parts = catalogParts(cpu("t-cpu-12", 12, 5.0, 105), gpu("t-gpu-24", 24, 300, 220));
        UpgradeResult r = suggest(parts, build(parts, BASE), PriceBook.EMPTY, null);
        assertTrue(r.proposals().isEmpty());
        assertEquals(2, r.unpricedSkipped());
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("без відомої ціни: 2")), r.notes().toString());
    }

    @Test
    void nothingBetterMeansNoProposalWithAReason() {
        List<Component> parts = catalogParts();
        UpgradeResult r = suggest(parts, build(parts, BASE), prices(Map.of("t-cpu-am5", "100")), null);
        assertTrue(r.proposals().isEmpty());
        assertEquals(0, r.unpricedSkipped());
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("Не знайдено сумісного покращення")));
        assertTrue(suggest(parts, PCBuild.create("b-2", "E", NOW), PriceBook.EMPTY, null).notes().stream().anyMatch(n -> n.contains("порожня")));
    }

    @Test
    void worseOrUnknownAttributesAreNotAnUpgrade() {
        List<Component> parts = catalogParts(cpu("t-cpu-slow", 12, 4.0, 105),           // more cores, lower clock
                new Processor("t-cpu-unk", "U", "T", null, null, null, "AM5", 16, 32, null, 105, Set.of(MemoryType.DDR5), true, null, null),
                new Storage("t-hdd", "HDD", "T", null, null, null, StorageInterface.SATA_35, 8000)); // bigger but slower interface
        UpgradeResult r = suggest(parts, build(parts, BASE), prices(Map.of("t-cpu-slow", "1", "t-cpu-unk", "1", "t-hdd", "1")), null);
        assertEquals(List.of(), replacements(r), r.notes().toString());
    }

    @Test
    void incompatibleOrWorseningReplacementsAreRejected() {
        List<Component> parts = catalogParts(
                new Processor("t-cpu-lga", "LGA", "T", null, null, null, "LGA1700", 24, 48, 6.0, 125, Set.of(MemoryType.DDR5), true, null, null),
                gpu("t-gpu-long", 48, 400, 220),                                       // does not fit the 330 mm case
                cpu("t-cpu-nobios", 12, 5.0, 105));                                    // not in the board's support list
        UpgradeResult r = suggest(parts, build(parts, BASE), prices(Map.of("t-cpu-lga", "1", "t-gpu-long", "1", "t-cpu-nobios", "1")), null);
        // the BIOS rule would turn PASS into WARNING, so that candidate is rejected too
        assertEquals(List.of(), replacements(r), r.notes().toString());
    }

    @Test
    void moreVideoMemoryOnADifferentOrUnknownChipIsNotAnUpgrade() { // e.g. RTX 5070 12 GB -> RTX 5060 Ti 16 GB
        List<Component> parts = catalogParts(gpu("t-gpu-lower", "TGPU-LOWER", 16, 300, 180), gpu("t-gpu-nochip", null, 16, 300, 180));
        UpgradeResult r = suggest(parts, build(parts, BASE), prices(Map.of("t-gpu-lower", "1", "t-gpu-nochip", "1")), null);
        assertEquals(List.of(), replacements(r), r.notes().toString());
    }

    @Test
    void whilePowerIsNotConfirmedNoReplacementMayDrawMore() {
        List<Component> parts = catalogParts(Fixtures.psu("t-psu-450", 450, Map.of(PowerConnector.PCIE_8PIN, 4)),
                new Processor("t-cpu-unk", "U", "T", null, null, null, "AM5", 8, 16, 5.0, null, Set.of(MemoryType.DDR5), true, null, null),
                gpu("t-gpu-hot", 32, 300, 235), gpu("t-gpu-cool", 24, 300, 220));
        PriceBook book = prices(Map.of("t-gpu-hot", "1000", "t-gpu-cool", "20000"));
        String[] warning = {"t-cpu-am5", "t-mb-am5", "t-ram-ddr5", "t-gpu-mid", "t-ssd-1", "t-psu-450", "t-case-atx", "t-cooler"};
        assertEquals(List.of("t-gpu-cool"), replacements(suggest(parts, build(parts, warning), book, null)), "power WARNING");
        String[] unknown = {"t-cpu-unk", "t-mb-am5", "t-ram-ddr5", "t-gpu-mid", "t-ssd-1", "t-psu-450", "t-case-atx", "t-cooler"};
        assertEquals(List.of("t-gpu-cool"), replacements(suggest(parts, build(parts, unknown), book, null)), "power UNKNOWN");
        assertEquals(List.of("t-gpu-hot"), replacements(suggest(parts, build(parts, BASE), book, null)), "power PASS on 750 W");
    }

    @Test
    void powerSupplyIsOfferedOnlyToFixAPowerWarning() {
        List<Component> parts = catalogParts(Fixtures.psu("t-psu-1000", 1000, Map.of(PowerConnector.PCIE_8PIN, 4)),
                Fixtures.psu("t-psu-450", 450, Map.of(PowerConnector.PCIE_8PIN, 4)));
        Map<String, String> p = Map.of("t-psu-1000", "5000", "t-psu-750", "4000");
        assertTrue(suggest(parts, build(parts, BASE), prices(p), null).proposals().isEmpty(), "750 W is comfortable");

        String[] weak = {"t-cpu-am5", "t-mb-am5", "t-ram-ddr5", "t-gpu-mid", "t-ssd-1", "t-psu-450", "t-case-atx", "t-cooler"};
        UpgradeResult r = suggest(parts, build(parts, weak), prices(p), null);
        assertEquals(1, r.proposals().size(), r.notes().toString());
        assertEquals(ComponentCategory.PSU, r.proposals().getFirst().category());
        assertEquals(CompatibilityStatus.PASS, r.proposals().getFirst().compatibility().results().stream()
                .filter(x -> x.ruleId().equals("power")).findFirst().orElseThrow().status());
    }

    @Test
    void powerSupplyThatKeepsTheWarningIsNotProposed() {
        List<Component> parts = catalogParts(Fixtures.psu("t-psu-450", 450, Map.of(PowerConnector.PCIE_8PIN, 4)),
                Fixtures.psu("t-psu-460", 460, Map.of(PowerConnector.PCIE_8PIN, 4)));
        String[] weak = {"t-cpu-am5", "t-mb-am5", "t-ram-ddr5", "t-gpu-mid", "t-ssd-1", "t-psu-450", "t-case-atx", "t-cooler"};
        // 460 W leaves the load above 80 %; being cheap must not make it beat the 750 W unit that fixes the warning
        UpgradeResult r = suggest(parts, build(parts, weak), prices(Map.of("t-psu-460", "1", "t-psu-750", "4000")), null);
        assertEquals(List.of("t-psu-750"), replacements(r), r.notes().toString());
    }

    @Test
    void aTooLongCardIsRejectedEvenBehindAnotherClearanceConflict() {
        List<Component> parts = catalogParts(gpu("t-gpu-owned-long", "TGPU-OTHER", 8, 400, 100), gpu("t-gpu-long", 48, 400, 100));
        PCBuild b = build(parts, "t-gpu-owned-long", "t-gpu-mid", "t-case-atx");
        UpgradeResult r = suggest(parts, b, prices(Map.of("t-gpu-long", "1")), null);
        assertEquals(List.of(), replacements(r), r.notes().toString());
    }

    @Test
    void memoryKitQuantityIsKeptAndCostMultiplied() {
        List<Component> parts = catalogParts(Fixtures.memory("t-ram-big", MemoryType.DDR5, 2, 32));
        PCBuild b = build(parts, BASE);
        b.setQuantity("t-ram-ddr5", 2, NOW);
        UpgradeResult r = suggest(parts, b, prices(Map.of("t-ram-big", "3000")), null);
        assertEquals(1, r.proposals().size(), r.notes().toString());
        assertEquals(2, r.proposals().getFirst().quantity());
        assertEquals(new BigDecimal("6000.00"), r.proposals().getFirst().costUah());
    }

    @Test
    void invalidBudgetIsRejectedAndResultIsDeterministic() {
        List<Component> parts = catalogParts(cpu("t-cpu-12", 12, 5.0, 105));
        PriceBook book = prices(Map.of("t-cpu-12", "10000"));
        assertThrows(ValidationException.class, () -> suggest(parts, build(parts, BASE), book, "0"));
        assertEquals(suggest(parts, build(parts, BASE), book, null), suggest(parts, build(parts, BASE), book, null));
    }
}
