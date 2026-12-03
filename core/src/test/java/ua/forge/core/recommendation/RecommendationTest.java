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
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class RecommendationTest {
    final InMemoryCatalog catalog = new InMemoryCatalog(Fixtures.catalog());
    final CompatibleFirstStrategy strategy = new CompatibleFirstStrategy(catalog, CompatibilityEngine.withDefaultRules());
    final Instant now = Instant.parse("2026-12-01T20:00:00Z");

    List<String> ids(RecommendationResult r) {
        return r.entries().stream().map(BuildEntry::componentId).toList();
    }

    @Test
    void zeroPriceRecordsStillGiveACompatibleBuildLabeledNotVerified() { // budget case (a), journey 1
        RecommendationResult r = strategy.recommend(new RecommendationRequest(Purpose.GAMING, new BigDecimal("40000")), PriceBook.EMPTY);
        assertFalse(r.budgetVerified());
        assertEquals(BudgetStatus.UNKNOWN, r.budget().status(), "PRD case (a): budget status UNKNOWN");
        assertNull(r.budget().knownTotalUah(), "no totals presented as prices");
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("Бюджет не перевірено")));
        assertNotEquals(CompatibilityStatus.CONFLICT, r.compatibility().overall(), r.compatibility().results().toString());
        assertTrue(r.compatibility().complete(), r.compatibility().missingCategories().toString());
        assertEquals(List.of("t-cpu-am5", "t-mb-am5", "t-ram-ddr5", "t-ssd-1", "t-case-atx", "t-gpu-mid", "t-cooler", "t-psu-750"), ids(r));
        assertEquals(List.of("t-gpu-mid"), r.candidates().get(ComponentCategory.GPU), "case is chosen first; the 360 mm GPU does not fit it");
    }

    @Test
    void deterministic() {
        RecommendationRequest req = new RecommendationRequest(Purpose.WORKSTATION, null);
        assertEquals(strategy.recommend(req, PriceBook.EMPTY), strategy.recommend(req, PriceBook.EMPTY));
    }

    @Test
    void knownPricesExcludeOnlyByKnownPriceAndUnpricedAreListed() {
        TestPriceBook book = new TestPriceBook()
                .live(new PriceOffer("t-cpu-am5", "m", new BigDecimal("9000"), Availability.IN_STOCK, TestPriceBook.TEST_URL + "a", now))
                .live(new PriceOffer("t-cpu-lga1700", "m", new BigDecimal("50000"), Availability.IN_STOCK, TestPriceBook.TEST_URL + "b", now));
        RecommendationResult r = strategy.recommend(new RecommendationRequest(Purpose.GAMING, new BigDecimal("20000")), book);
        assertFalse(r.budgetVerified(), "only the CPU is priced");
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("частково")), r.notes().toString());
        assertEquals(List.of("t-cpu-am5"), r.candidates().get(ComponentCategory.CPU), "50 000 UAH CPU excluded by its known price");
        assertTrue(r.unpricedCandidateIds().contains("t-mb-am5"), "unpriced candidates are kept and listed");
        assertNotNull(r.budget());
        assertEquals(BudgetStatus.UNKNOWN, r.budget().status(), "most parts unpriced");
        assertEquals(new BigDecimal("9000.00"), r.budget().knownTotalUah());
    }

    @Test
    void noFeasibleCandidateIsExplained() {
        InMemoryCatalog noBoards = new InMemoryCatalog(Fixtures.catalog().stream()
                .filter(c -> !(c instanceof Motherboard m && "AM5".equals(m.getSocket()))).toList());
        noBoards.delete("t-cpu-lga1700");
        RecommendationResult r = new CompatibleFirstStrategy(noBoards, CompatibilityEngine.withDefaultRules())
                .recommend(new RecommendationRequest(Purpose.BALANCED, null), PriceBook.EMPTY);
        assertTrue(r.notes().stream().anyMatch(n -> n.contains("Материнська плата")), r.notes().toString());
        assertFalse(r.compatibility().complete());
    }

    @Test
    void balancedBuildUsesIntegratedGraphicsWhenKnown() {
        RecommendationResult r = strategy.recommend(new RecommendationRequest(Purpose.BALANCED, null), PriceBook.EMPTY);
        assertTrue(r.entries().stream().noneMatch(e -> e.category() == ComponentCategory.GPU), ids(r).toString());
        assertEquals(CompatibilityStatus.PASS, r.compatibility().results().stream()
                .filter(x -> x.ruleId().equals("display-output")).findFirst().orElseThrow().status());
    }

    @Test
    void boxedCpuSkipsSeparateCooler() {
        Processor boxed = new Processor("t-cpu-boxed", "Boxed", "T", null, null, null, "AM5", 16, 32, 5.9, 65,
                Set.of(MemoryType.DDR5), true, null, true);
        catalog.add(boxed);
        RecommendationResult r = strategy.recommend(new RecommendationRequest(Purpose.WORKSTATION, null), PriceBook.EMPTY);
        assertEquals("t-cpu-boxed", r.entries().getFirst().componentId());
        assertTrue(r.entries().stream().noneMatch(e -> e.category() == ComponentCategory.COOLER));
    }

    @Test
    void purposeIsRequired() {
        assertThrows(ValidationException.class, () -> new RecommendationRequest(null, null));
    }
}
