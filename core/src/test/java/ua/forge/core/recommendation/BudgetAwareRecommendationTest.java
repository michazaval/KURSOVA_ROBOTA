package ua.forge.core.recommendation;

import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.domain.*;
import ua.forge.core.price.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** With a budget, parts with a known price are preferred and unpriced parts are used only when nothing else works. */
class BudgetAwareRecommendationTest {
    static final LocalDate OBSERVED = LocalDate.now(java.time.ZoneOffset.UTC);

    static LocalPrice price(String id, String uah) {
        return new LocalPrice(id, new BigDecimal(uah), "test-seller", "https://test.invalid/" + id, OBSERVED);
    }

    static TestPriceBook prices(Map<String, String> byId) {
        TestPriceBook book = new TestPriceBook();
        byId.forEach((id, uah) -> book.local(price(id, uah)));
        return book;
    }

    CompatibleFirstStrategy strategy(List<Component> parts) {
        return new CompatibleFirstStrategy(new InMemoryCatalog(parts), CompatibilityEngine.withDefaultRules());
    }

    static List<String> ids(RecommendationResult r) {
        return r.entries().stream().map(BuildEntry::componentId).toList();
    }

    /** Catalog where an unpriced GPU outranks the priced one by power/VRAM tie-breaks (GAMING ranks GPUs by VRAM, then power). */
    List<Component> catalogWithBetterUnpricedGpu() {
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.add(Fixtures.gpu("t-gpu-big", 300, 300, Map.of(PowerConnector.PCIE_8PIN, 2)));
        return parts;
    }

    static Map<String, String> allPricedExcept(List<Component> parts, Set<String> unpriced) {
        Map<String, String> map = new java.util.LinkedHashMap<>();
        for (Component c : parts) {
            if (!unpriced.contains(c.getId())) {
                map.put(c.getId(), "3000");
            }
        }
        return map;
    }

    @Test
    void pricedPartsAreChosenOverBetterRankedUnpricedOnesAndTheResultFits() {
        List<Component> parts = catalogWithBetterUnpricedGpu();
        TestPriceBook book = prices(allPricedExcept(parts, Set.of("t-gpu-big")));

        RecommendationResult withoutBudget = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, null), book);
        assertTrue(ids(withoutBudget).contains("t-gpu-big"), "without a budget the ranking is unchanged: " + ids(withoutBudget));

        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, new BigDecimal("50000")), book);
        assertTrue(r.compatibility().complete());
        assertTrue(ids(r).contains("t-gpu-mid") && !ids(r).contains("t-gpu-big"), ids(r).toString());
        assertEquals(BudgetStatus.FITS, r.budget().status());
        assertEquals(new BigDecimal("24000.00"), r.budget().knownTotalUah(), "8 parts x 3000");
        assertTrue(r.budgetVerified());
        assertEquals(0, r.budget().unpricedLineCount());
        assertTrue(r.notes().stream().noneMatch(n -> n.contains("частково") || n.contains("не перевірено")), r.notes().toString());
    }

    @Test
    void withoutABudgetPricesDoNotChangeTheProposal() {
        List<Component> parts = catalogWithBetterUnpricedGpu();
        TestPriceBook book = prices(allPricedExcept(parts, Set.of("t-gpu-big")));
        for (Purpose purpose : Purpose.values()) {
            RecommendationRequest request = new RecommendationRequest(purpose, null);
            assertEquals(ids(strategy(parts).recommend(request, PriceBook.EMPTY)), ids(strategy(parts).recommend(request, book)), purpose.name());
        }
    }

    @Test
    void aCategoryWithoutAnyPriceStaysUnknownWithAHint() {
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        TestPriceBook book = prices(allPricedExcept(parts, Set.of("t-psu-750"))); // the only PSU has no price
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, new BigDecimal("50000")), book);
        assertTrue(r.compatibility().complete(), ids(r).toString());
        assertEquals(BudgetStatus.UNKNOWN, r.budget().status());
        assertEquals(1, r.budget().unpricedLineCount());
        assertEquals(List.of("t-psu-750"), r.budget().unpricedComponentIds());
        assertFalse(r.budgetVerified());
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("Блок живлення") && n.contains("з відомою ціною")), r.notes().toString());
        assertEquals(new BigDecimal("21000.00"), r.budget().knownTotalUah(), "never presented as a complete total: 7 priced parts only");
    }

    @Test
    void unpricedPartsAreUsedOnlyWhenNoPricedAlternativeFitsTheBudget() {
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.add(Fixtures.psu("t-psu-850", 850, Map.of(PowerConnector.PCIE_8PIN, 4)));
        Map<String, String> priced = allPricedExcept(parts, Set.of("t-psu-850"));
        priced.put("t-psu-750", "90000"); // the only priced PSU alone exceeds the budget
        TestPriceBook book = prices(priced);

        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, new BigDecimal("40000")), book);
        assertTrue(ids(r).contains("t-psu-850"), ids(r).toString());
        assertEquals(BudgetStatus.UNKNOWN, r.budget().status());
        assertEquals(List.of("t-psu-850"), r.budget().unpricedComponentIds());

        RecommendationResult roomy = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, new BigDecimal("200000")), book);
        assertEquals(BudgetStatus.FITS, roomy.budget().status(), "with enough budget the priced PSU is used, not the unpriced one");
        assertTrue(ids(roomy).contains("t-psu-750"));
    }

    @Test
    void theCheaperPricedBuildIsFoundWhenTheBestRankedOneDoesNotFit() {
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.add(Fixtures.cpu("t-cpu-cheap", "AM5", Set.of(MemoryType.DDR5), 65, true));
        Map<String, String> priced = allPricedExcept(parts, Set.of());
        priced.put("t-cpu-am5", "20000"); // best ranked CPU (higher boost clock in GAMING), expensive
        priced.put("t-cpu-cheap", "6000");
        TestPriceBook book = prices(priced);
        // 7 other parts x 3000 = 21000: the expensive CPU build costs 41000, the cheap one 27000
        RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(Purpose.GAMING, new BigDecimal("30000")), book);
        assertEquals(BudgetStatus.FITS, r.budget().status(), r.notes().toString());
        assertEquals("t-cpu-cheap", r.entries().getFirst().componentId());
        assertEquals(new BigDecimal("27000.00"), r.budget().knownTotalUah());
    }

    @Test
    void aFullyPricedBuildWinsOverAnUnpricedOneEvenWhenItNeedsTheRetry() { // review of PR #49, P2-2
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.removeIf(c -> c.category() == ComponentCategory.CPU || c.category() == ComponentCategory.COOLER);
        parts.add(Fixtures.airCooler("t-cooler-tall", 200, Set.of("AM5")));   // priced, does not fit the 165 mm case
        parts.add(Fixtures.airCooler("t-cooler-unpriced", 150, Set.of("AM5"))); // fits, but has no price
        for (int i = 0; i < 6; i++) {
            parts.add(new Processor("t-cpu-fast-" + i, "Fast " + i, "T", null, null, null, "AM5", 12, 24, 5.6 - i * 0.01, 105,
                    Set.of(MemoryType.DDR5), true, null, false));
        }
        parts.add(new Processor("t-cpu-boxed", "Boxed", "T", null, null, null, "AM5", 6, 12, 5.0, 65,
                Set.of(MemoryType.DDR5), true, null, true));
        TestPriceBook book = prices(allPricedExcept(parts, Set.of("t-cooler-unpriced")));
        for (Purpose purpose : Purpose.values()) {
            RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(purpose, new BigDecimal("100000")), book);
            assertEquals(BudgetStatus.FITS, r.budget().status(), purpose + " " + ids(r) + " " + r.notes());
            assertEquals(0, r.budget().unpricedLineCount());
            assertEquals("t-cpu-boxed", r.entries().getFirst().componentId(), purpose.name());
        }
    }

    @Test
    void aFitThatDependsOnTheCpuIsStillFoundWhenTheSearchFailedOnlyAtThePsu() { // review of PR #49 (reviewer-2)
        List<Component> parts = new ArrayList<>(Fixtures.compatibleAm5Parts());
        parts.removeIf(c -> c.category() == ComponentCategory.CPU || c.category() == ComponentCategory.PSU);
        for (int i = 0; i < 6; i++) { // hungry CPUs: only the expensive PSU carries them
            parts.add(new Processor("t-cpu-fast-" + i, "Fast " + i, "T", null, null, null, "AM5", 12, 24, 5.6 - i * 0.01, 170,
                    Set.of(MemoryType.DDR5), true, null, false));
        }
        parts.add(new Processor("t-cpu-boxed", "Boxed", "T", null, null, null, "AM5", 6, 12, 5.0, 65,
                Set.of(MemoryType.DDR5), true, null, true));
        parts.add(Fixtures.psu("t-psu-500", 500, Map.of(PowerConnector.PCIE_8PIN, 4)));
        parts.add(Fixtures.psu("t-psu-1000", 1000, Map.of(PowerConnector.PCIE_8PIN, 4)));
        Map<String, String> priced = allPricedExcept(parts, Set.of());
        priced.put("t-psu-1000", "90000");
        for (Purpose purpose : Purpose.values()) {
            RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(purpose, new BigDecimal("40000")), prices(priced));
            assertEquals(BudgetStatus.FITS, r.budget().status(), purpose + " " + ids(r) + " " + r.notes());
            assertEquals("t-cpu-boxed", r.entries().getFirst().componentId(), purpose.name());
        }
        parts.removeIf(c -> c.getId().equals("t-psu-1000")); // no budget, and no PSU that carries the hungry CPUs
        for (Purpose purpose : Purpose.values()) {
            RecommendationResult r = strategy(parts).recommend(new RecommendationRequest(purpose, null), PriceBook.EMPTY);
            assertTrue(r.compatibility().complete(), purpose + " " + ids(r) + " " + r.notes());
            assertEquals("t-cpu-boxed", r.entries().getFirst().componentId(), purpose.name());
        }
    }

    @Test
    void noPricesAtAllStillGivesAnUnverifiedBudgetResult() {
        RecommendationResult r = strategy(Fixtures.compatibleAm5Parts())
                .recommend(new RecommendationRequest(Purpose.GAMING, new BigDecimal("50000")), PriceBook.EMPTY);
        assertTrue(r.compatibility().complete());
        assertEquals(BudgetStatus.UNKNOWN, r.budget().status());
        assertNull(r.budget().knownTotalUah());
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("немає даних про ціни")), r.notes().toString());
    }
}
