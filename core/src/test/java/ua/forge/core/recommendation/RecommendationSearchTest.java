package ua.forge.core.recommendation;

import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.domain.*;
import ua.forge.core.price.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** Round-5 review of PR #6: dead-ends, compatibility-first ranking, budget verification, stable order. */
class RecommendationSearchTest {
    final Instant now = Instant.parse("2026-12-01T20:00:00Z");

    CompatibleFirstStrategy strategy(List<Component> parts) {
        return new CompatibleFirstStrategy(new InMemoryCatalog(parts), CompatibilityEngine.withDefaultRules());
    }

    static List<String> ids(RecommendationResult r) {
        return r.entries().stream().map(BuildEntry::componentId).toList();
    }

    PriceOffer stale(String id, String price) {
        return new PriceOffer(id, "m", new BigDecimal(price), Availability.IN_STOCK, TestPriceBook.TEST_URL + id, now);
    }

    @Test
    void backtracksFromACpuWithoutAnyBoard() { // P1-1 socket dead-end
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.add(new Processor("t-cpu-am4-fast", "Fast AM4", "T", null, null, null, "AM4", 8, 16, 9.0, 105,
                Set.of(MemoryType.DDR4, MemoryType.DDR5), true, null, null));
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, null), PriceBook.EMPTY);
        assertTrue(r.compatibility().complete(), ids(r).toString());
        assertEquals("t-cpu-am5", r.entries().getFirst().componentId());
        assertTrue(r.notes().stream().noneMatch(n -> n.contains("Не вдалося") || n.contains("немає")), r.notes().toString());
    }

    @Test
    void reservesBudgetForLaterCategoriesAndNeverReportsFitsForPartialBuild() { // P1-1 budget dead-end
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        Processor fast = new Processor("t-cpu-fast", "Fast", "T", null, null, null, "AM5", 16, 32, 9.0, 105,
                Set.of(MemoryType.DDR5), true, null, null);
        parts.add(fast);
        TestPriceBook book = new TestPriceBook().cached(stale("t-cpu-fast", "20000")).cached(stale("t-cpu-am5", "6000"));
        for (Component c : Fixtures.compatibleAm5Parts()) {
            if (c.category() != ComponentCategory.CPU) {
                book.cached(stale(c.getId(), "3000"));
            }
        }
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.BALANCED, new BigDecimal("30000")), book);
        assertTrue(r.compatibility().complete(), ids(r).toString());
        assertEquals("t-cpu-am5", r.entries().getFirst().componentId(), "the 20 000 CPU leaves no room for the rest");
        assertEquals(BudgetStatus.FITS, r.budget().status());
        assertTrue(r.budgetVerified());

        RecommendationResult tight = strategy(parts).recommend(new RecommendationRequest(Purpose.BALANCED, new BigDecimal("10000")), book);
        assertFalse(tight.compatibility().complete());
        assertNotEquals(BudgetStatus.FITS, tight.budget().status(), "never FITS for an incomplete proposal");
        assertTrue(tight.notes().stream().anyMatch(n -> n.contains("бюджет")), tight.notes().toString());
    }

    @Test
    void prefersCandidatesWithKnownCompatibility() { // P2-1
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.add(new Motherboard("t-mb-am5-big", "Big board", "T", null, null, null, "AM5", "X", FormFactor.ATX,
                MemoryType.DDR5, 4, 192, 5, 6, 0, null));
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, null), PriceBook.EMPTY);
        assertEquals(List.of("t-mb-am5", "t-mb-am5-big"), r.candidates().get(ComponentCategory.MOTHERBOARD));
        assertEquals(CompatibilityStatus.PASS, r.compatibility().overall(), r.compatibility().results().toString());
    }

    @Test
    void budgetIsVerifiedOnlyWhenEveryProposedPartIsPriced() { // P2-2
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.add(Fixtures.cpuLga1700());
        TestPriceBook book = new TestPriceBook().cached(stale("t-cpu-lga1700", "9000"));
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, new BigDecimal("50000")), book);
        assertFalse(r.budgetVerified());
        assertEquals(BudgetStatus.UNKNOWN, r.budget().status());
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("Бюджет не перевірено")), r.notes().toString());
    }

    @Test
    void reserveIgnoresCategoriesThatWillBeSkipped() { // round-6 P1
        List<Component> parts = new ArrayList<>();
        parts.add(new Processor("t-cpu-igpu", "iGPU CPU", "T", null, null, null, "AM5", 6, 12, 5.0, 65,
                Set.of(MemoryType.DDR5), true, null, null));
        for (Component c : Fixtures.compatibleAm5Parts()) {
            if (c.category() != ComponentCategory.CPU) {
                parts.add(c);
            }
        }
        TestPriceBook book = new TestPriceBook().cached(stale("t-cpu-igpu", "6000")).cached(stale("t-gpu-mid", "20000"));
        for (Component c : parts) {
            if (c.category() != ComponentCategory.CPU && c.category() != ComponentCategory.GPU) {
                book.cached(stale(c.getId(), "3000"));
            }
        }
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.BALANCED, new BigDecimal("30000")), book);
        assertTrue(r.compatibility().complete(), ids(r) + " " + r.notes());
        assertTrue(r.entries().stream().noneMatch(e -> e.category() == ComponentCategory.GPU));
        assertEquals(BudgetStatus.FITS, r.budget().status());
        assertEquals(new BigDecimal("24000.00"), r.budget().knownTotalUah());
        assertTrue(r.notes().stream().noneMatch(n -> n.contains("немає даних про ціни")), r.notes().toString());
    }

    @Test
    void deadEndCpusDoNotExhaustTheAlternativeCap() { // round-6 P2
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        for (int i = 0; i < 6; i++) {
            parts.add(new Processor("t-cpu-am4-" + i, "AM4 " + i, "T", null, null, null, "AM4", 8, 16, 9.0 - i * 0.1, 105,
                    Set.of(MemoryType.DDR4, MemoryType.DDR5), true, null, null));
        }
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, null), PriceBook.EMPTY);
        assertTrue(r.compatibility().complete(), ids(r) + " " + r.notes());
        assertEquals("t-cpu-am5", r.entries().getFirst().componentId());
    }

    @Test
    void missingCategoryIsExplainedAndSearchStaysBounded() {
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.removeIf(c -> c.category() == ComponentCategory.PSU);
        for (int i = 0; i < 7; i++) {
            parts.add(new Motherboard("t-mb-x" + i, "Board " + i, "T", null, null, null, "AM5", "X", FormFactor.ATX,
                    MemoryType.DDR5, 4, 192, 2, 4, 0, Set.of("t-cpu-am5")));
        }
        long t0 = System.nanoTime();
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, null), PriceBook.EMPTY);
        long ms = (System.nanoTime() - t0) / 1_000_000;
        assertFalse(r.compatibility().complete());
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("немає компонентів категорії «Блок живлення»")), r.notes().toString());
        assertTrue(ms < 10_000, "bounded search took " + ms + " ms");
    }

    @Test
    void cpuWithoutIntegratedGraphicsIsRecommendedTogetherWithAGpu() { // round-7 P1
        List<Component> parts = new ArrayList<>();
        parts.add(new Processor("t-cpu-f", "No iGPU", "T", null, null, null, "AM5", 8, 16, 5.0, 105,
                Set.of(MemoryType.DDR5), false, null, null));
        Fixtures.compatibleAm5Parts().stream().filter(c -> c.category() != ComponentCategory.CPU).forEach(parts::add);
        for (Purpose purpose : Purpose.values()) {
            RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(purpose, null), PriceBook.EMPTY);
            assertTrue(r.compatibility().complete(), purpose + " " + ids(r) + " " + r.notes());
            assertEquals("t-cpu-f", r.entries().getFirst().componentId());
            assertTrue(r.entries().stream().anyMatch(e -> e.category() == ComponentCategory.GPU), purpose + " needs a GPU");
            assertNotEquals(CompatibilityStatus.CONFLICT, r.compatibility().overall(), r.compatibility().results().toString());
        }
    }

    @Test
    void emptyBuildCompatibleOnlyKeepsCpusWithoutIgpu() { // round-7 P1
        InMemoryCatalog catalog = new InMemoryCatalog(Fixtures.catalog());
        catalog.add(new Processor("t-cpu-noigpu", "No iGPU", "T", null, null, null, "AM5", 8, 16, 5.0, 105,
                Set.of(MemoryType.DDR5), false, null, null));
        var service = new ua.forge.core.search.SearchService(catalog, CompatibilityEngine.withDefaultRules());
        var result = service.search(new ua.forge.core.search.SearchQuery(null, ComponentCategory.CPU, List.of(), null, false, true, 100),
                PCBuild.create("b-1", "Empty", now));
        assertTrue(result.items().stream().anyMatch(c -> c.getId().equals("t-cpu-noigpu")),
                result.items().stream().map(Component::getId).toList().toString());
    }

    @Test
    void searchLimitedNoteIsNotShownWhenACategoryIsSimplyEmpty() { // round-7 P2
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.removeIf(c -> c.category() == ComponentCategory.PSU);
        for (int i = 0; i < 7; i++) {
            parts.add(new Motherboard("t-mb-y" + i, "Board " + i, "T", null, null, null, "AM5", "X", FormFactor.ATX,
                    MemoryType.DDR5, 4, 192, 2, 4, 0, Set.of("t-cpu-am5")));
        }
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, null), PriceBook.EMPTY);
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("немає компонентів категорії «Блок живлення»")));
        assertTrue(r.notes().stream().noneMatch(n -> n.contains("Пошук обмежено")), r.notes().toString());
    }

    @Test
    void aBoxedCoolerDoesNotDecideTheCpuChoice() { // review of PR #46, pre-existing P1
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.removeIf(c -> c.category() == ComponentCategory.CPU);
        parts.add(new Processor("t-cpu-boxed-6", "Boxed 6-core", "T", null, null, null, "AM5", 6, 12, 5.0, 65,
                Set.of(MemoryType.DDR5), true, null, true));
        parts.add(new Processor("t-cpu-tray-12", "Tray 12-core", "T", null, null, null, "AM5", 12, 24, 5.6, 105,
                Set.of(MemoryType.DDR5), true, null, false));
        parts.add(new Motherboard("t-mb-both", "Board", "T", null, null, null, "AM5", "X", FormFactor.ATX, MemoryType.DDR5,
                4, 192, 2, 4, 0, Set.of("t-cpu-boxed-6", "t-cpu-tray-12")));
        parts.removeIf(c -> c.getId().equals("t-mb-am5"));
        for (Purpose purpose : new Purpose[]{Purpose.WORKSTATION, Purpose.GAMING}) {
            RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(purpose, null), PriceBook.EMPTY);
            assertEquals("t-cpu-tray-12", r.entries().getFirst().componentId(), purpose + " " + ids(r));
            assertTrue(r.entries().stream().anyMatch(e -> e.category() == ComponentCategory.COOLER), "a cooler is added");
            assertEquals(CompatibilityStatus.PASS, r.compatibility().overall(), r.compatibility().results().toString());
        }
    }

    @Test
    void theOnlyBoxedCpuIsStillFoundWhenNoCoolerFitsTheCase() { // review of PR #49, P2-1
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.removeIf(c -> c.category() == ComponentCategory.CPU || c.category() == ComponentCategory.COOLER);
        parts.add(Fixtures.airCooler("t-cooler-tall", 200, Set.of("AM5"))); // the case allows 165 mm
        for (int i = 0; i < 6; i++) {
            parts.add(new Processor("t-cpu-fast-" + i, "Fast " + i, "T", null, null, null, "AM5", 12, 24, 5.6 - i * 0.01, 105,
                    Set.of(MemoryType.DDR5), true, null, false));
        }
        parts.add(new Processor("t-cpu-boxed", "Boxed", "T", null, null, null, "AM5", 6, 12, 5.0, 65,
                Set.of(MemoryType.DDR5), true, null, true));
        for (Purpose purpose : Purpose.values()) {
            RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(purpose, null), PriceBook.EMPTY);
            assertTrue(r.compatibility().complete(), purpose + " " + ids(r) + " " + r.notes());
            assertEquals("t-cpu-boxed", r.entries().getFirst().componentId(), purpose.name());
            assertTrue(r.entries().stream().noneMatch(e -> e.category() == ComponentCategory.COOLER));
        }
    }

    @Test
    void candidateOrderIsStable() { // P2-5
        RecommendationResult r = strategy(Fixtures.catalog()).recommend(new RecommendationRequest(Purpose.GAMING, null), PriceBook.EMPTY);
        List<ComponentCategory> keys = List.copyOf(r.candidates().keySet());
        List<ComponentCategory> sorted = new ArrayList<>(keys);
        sorted.sort(null);
        assertEquals(sorted, keys, "enum order, identical across JVM runs");
    }
}
