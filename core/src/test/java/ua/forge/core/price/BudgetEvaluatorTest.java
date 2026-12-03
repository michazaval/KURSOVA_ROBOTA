package ua.forge.core.price;

import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.persistence.JsonCodec;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** Offer-based (bonus B1: LIVE/STALE) budget behaviour with TEST-ONLY prices; LOCAL cases are in LocalPriceTest. */
class BudgetEvaluatorTest {
    static final Instant T0 = Instant.parse("2026-11-20T10:00:00Z");
    static final Instant T1 = Instant.parse("2026-11-25T10:00:00Z");
    static final Instant NOW = Instant.parse("2026-12-01T20:00:00Z");

    static PriceOffer offer(String id, String price, Availability a, Instant at, String merchant) {
        return new PriceOffer(id, merchant, new BigDecimal(price), a, TestPriceBook.TEST_URL + id + "/" + merchant, at);
    }

    static PCBuild build() {
        PCBuild b = PCBuild.create("b-1", "Budget", NOW);
        b.add(Fixtures.cpuAm5(), 1, NOW);
        b.add(Fixtures.boardAm5(), 1, NOW);
        b.add(Fixtures.ddr5Kit(), 2, NOW);
        return b;
    }

    static BigDecimal uah(String v) {
        return new BigDecimal(v);
    }

    @Test
    void a_noPricesAtAllIsUnknownWithoutAnyTotal() {
        BudgetEvaluation e = new BudgetEvaluator(PriceBook.EMPTY).evaluate(build(), uah("40000"));
        assertEquals(BudgetStatus.UNKNOWN, e.status());
        assertNull(e.knownTotalUah(), "no totals presented as prices");
        assertFalse(e.pricesAvailable());
        assertEquals(3, e.unpricedLineCount());
        assertFalse(e.provenance().allLive());
    }

    @Test
    void b_staleOnlyCacheGivesQualifiedFitsOrOverWithOldestObservedAt() {
        TestPriceBook book = new TestPriceBook()
                .cached(offer("t-cpu-am5", "9000", Availability.IN_STOCK, T1, "m1"))
                .cached(offer("t-mb-am5", "7000", Availability.IN_STOCK, T0, "m1"))
                .cached(offer("t-ram-ddr5", "4000", Availability.IN_STOCK, T1, "m1"));
        BudgetEvaluation fits = new BudgetEvaluator(book).evaluate(build(), uah("24000"));
        assertEquals(BudgetStatus.FITS, fits.status());
        assertEquals(uah("24000.00"), fits.knownTotalUah(), "RAM line = 2 x 4000");
        assertTrue(fits.provenance().includesStale());
        assertEquals(T0, fits.provenance().oldestStaleObservedAt());
        assertFalse(fits.provenance().allLive());
        assertEquals(BudgetStatus.OVER, new BudgetEvaluator(book).evaluate(build(), uah("23999.99")).status());
        assertEquals(PriceSource.STALE, fits.lines().getFirst().price().source());
    }

    @Test
    void c_mixedKnownAndUnknownIsUnknownUnlessKnownAlreadyOver() {
        TestPriceBook book = new TestPriceBook().live(offer("t-cpu-am5", "9000", Availability.IN_STOCK, NOW, "m1"));
        BudgetEvaluation e = new BudgetEvaluator(book).evaluate(build(), uah("30000"));
        assertEquals(BudgetStatus.UNKNOWN, e.status());
        assertEquals(uah("9000.00"), e.knownTotalUah());
        assertEquals(2, e.unpricedLineCount());
        assertEquals(List.of("t-mb-am5", "t-ram-ddr5"), e.unpricedComponentIds());
        assertEquals(BudgetStatus.OVER, new BudgetEvaluator(book).evaluate(build(), uah("8000")).status(),
                "known prices alone exceed the budget");
    }

    @Test
    void d_manualPricesForAllPartsAreEvaluatedAndLabeled() {
        PCBuild b = build();
        b.setManualPrice("t-cpu-am5", new ManualPrice(uah("9000"), T1), NOW);
        b.setManualPrice("t-mb-am5", new ManualPrice(uah("7000"), T0), NOW);
        b.setManualPrice("t-ram-ddr5", new ManualPrice(uah("4000.50"), T1), NOW);
        BudgetEvaluation e = new BudgetEvaluator(PriceBook.EMPTY).evaluate(b, uah("25000"));
        assertEquals(BudgetStatus.FITS, e.status());
        assertEquals(uah("24001.00"), e.knownTotalUah());
        assertTrue(e.provenance().includesManual());
        assertEquals(T0, e.provenance().earliestManualEnteredAt());
        assertTrue(e.lines().stream().allMatch(l -> l.price().source() == PriceSource.MANUAL));
    }

    @Test
    void e_jsonRoundTripPreservesManualPricesAndLabels() {
        PCBuild b = build();
        b.setManualPrice("t-cpu-am5", new ManualPrice(uah("8999.99"), T1), NOW);
        JsonCodec codec = new JsonCodec();
        PCBuild loaded = codec.readBuild(codec.writeBuild(b)).build();
        assertEquals(b.getManualPrices(), loaded.getManualPrices());
        assertEquals(PriceSource.MANUAL, new BudgetEvaluator(PriceBook.EMPTY).unitPrice(loaded, "t-cpu-am5").orElseThrow().source());
        assertTrue(new String(codec.writeBuild(b)).contains("8999.99"), "plain decimal, no exponent");
    }

    @Test
    void f_manualBeatsStaleAndMixedTotalIsQualifiedByWeakestSources() {
        TestPriceBook book = new TestPriceBook()
                .live(offer("t-cpu-am5", "9000", Availability.IN_STOCK, NOW, "m1"))
                .cached(offer("t-mb-am5", "7000", Availability.IN_STOCK, T0, "m1"))
                .cached(offer("t-ram-ddr5", "3000", Availability.IN_STOCK, T0, "m1"));
        PCBuild b = build();
        b.setManualPrice("t-ram-ddr5", new ManualPrice(uah("4000"), T1), NOW);
        BudgetEvaluation e = new BudgetEvaluator(book).evaluate(b, uah("30000"));
        assertEquals(PriceSource.MANUAL, e.lines().get(2).price().source(), "manual price overrides cached snapshot");
        assertEquals(uah("24000.00"), e.knownTotalUah());
        assertEquals(BudgetStatus.FITS, e.status());
        assertTrue(e.provenance().includesStale() && e.provenance().includesManual());
        assertEquals(T0, e.provenance().oldestStaleObservedAt());
        assertFalse(e.provenance().allLive());
    }

    @Test
    void liveOfferBeatsManualAndAllLiveIsPlain() {
        TestPriceBook book = new TestPriceBook()
                .live(offer("t-cpu-am5", "9000", Availability.IN_STOCK, NOW, "m1"))
                .live(offer("t-mb-am5", "7000", Availability.IN_STOCK, NOW, "m1"))
                .live(offer("t-ram-ddr5", "4000", Availability.IN_STOCK, NOW, "m1"));
        PCBuild b = build();
        b.setManualPrice("t-cpu-am5", new ManualPrice(uah("1"), T1), NOW);
        BudgetEvaluation e = new BudgetEvaluator(book).evaluate(b, uah("24000"));
        assertEquals(PriceSource.LIVE, e.lines().getFirst().price().source());
        assertTrue(e.provenance().allLive());
        assertEquals(BudgetStatus.FITS, e.status());
    }

    @Test
    void offerSelectionPrefersInStockThenUnknownThenOutOfStock() {
        List<PriceOffer> offers = List.of(
                offer("t-cpu-am5", "8000", Availability.OUT_OF_STOCK, NOW, "a"),
                offer("t-cpu-am5", "8500", Availability.UNKNOWN, NOW, "b"),
                offer("t-cpu-am5", "9500", Availability.IN_STOCK, NOW, "c"),
                offer("t-cpu-am5", "9100", Availability.IN_STOCK, NOW, "d"));
        assertEquals("d", PriceOffer.best(offers).orElseThrow().merchant());
        assertEquals("b", PriceOffer.best(offers.subList(0, 2)).orElseThrow().merchant());
        assertEquals("a", PriceOffer.best(offers.subList(0, 1)).orElseThrow().merchant());
    }

    @Test
    void hugeExponentsAreRejectedWithoutExpandingTheNumber() { // 1e999999999 used to end in OutOfMemoryError
        for (String value : new String[]{"1e999999999", "-1e999999999", "1e-999999999", "0e-999999999"}) {
            ValidationException e = assertThrows(ValidationException.class,
                    () -> Money.uah(new BigDecimal(value), "budgetUah"), value);
            assertTrue(e.getMessage().length() < 200, value);
        }
    }

    @Test
    void manualPricesFollowBuildEntriesAndMoneyIsValidated() {
        PCBuild b = build();
        assertThrows(ValidationException.class, () -> b.setManualPrice("t-gpu-mid", new ManualPrice(uah("1"), NOW), NOW));
        b.setManualPrice("t-ram-ddr5", new ManualPrice(uah("4000"), NOW), NOW);
        b.remove("t-ram-ddr5", NOW);
        assertTrue(b.getManualPrices().isEmpty(), "removing a part removes its manual price");
        b.setManualPrice("t-cpu-am5", new ManualPrice(uah("4000"), NOW), NOW);
        b.add(Fixtures.cpuLga1700(), 1, NOW);
        assertTrue(b.getManualPrices().isEmpty(), "replacing a single-slot part removes its manual price");
        assertThrows(ValidationException.class, () -> new ManualPrice(uah("0"), NOW));
        assertThrows(ValidationException.class, () -> new ManualPrice(uah("10.001"), NOW));
        assertThrows(ValidationException.class, () -> new ManualPrice(uah("-5"), NOW));
        assertThrows(ValidationException.class, () -> new PriceOffer("t-cpu-am5", "m", uah("1"), null, "http://x.test/p", NOW));
        assertEquals(BudgetStatus.UNKNOWN, new BudgetEvaluator(PriceBook.EMPTY)
                .evaluate(PCBuild.create("b-2", "Empty", NOW), uah("1000")).status(), "empty build makes no claim");
    }
}
