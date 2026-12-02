package ua.forge.core.price;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import ua.forge.core.Fixtures;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.persistence.DataFormatException;
import ua.forge.core.persistence.JsonCodec;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** PRD v1.2 FR10 and "Offline budget flow" cases (a)-(g) with TEST-ONLY prices (test.invalid URLs). */
class LocalPriceTest {
    static final Instant NOW = Instant.parse("2026-12-02T10:00:00Z");
    static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    static final Set<String> IDS = Set.of("t-cpu-am5", "t-mb-am5", "t-ram-ddr5");

    static LocalPrice row(String id, String price, String seller, String date) {
        return new LocalPrice(id, new BigDecimal(price), seller, "https://test.invalid/" + id + "/" + seller, LocalDate.parse(date));
    }

    static PCBuild build() {
        PCBuild b = PCBuild.create("b-1", "Budget", NOW);
        b.add(Fixtures.cpuAm5(), 1, NOW);
        b.add(Fixtures.boardAm5(), 1, NOW);
        b.add(Fixtures.ddr5Kit(), 2, NOW);
        return b;
    }

    static byte[] csv(String... lines) {
        return ("﻿" + PriceCsv.HEADER + "\n" + String.join("\n", lines) + "\n").getBytes(StandardCharsets.UTF_8);
    }

    BudgetEvaluation eval(PriceBook book, PCBuild b, String budget) {
        return new BudgetEvaluator(book, CLOCK).evaluate(b, new BigDecimal(budget));
    }

    @Test
    void a_noPriceFileGivesUnknownWithoutTotals() {
        BudgetEvaluation e = eval(PriceBook.EMPTY, build(), "40000");
        assertEquals(BudgetStatus.UNKNOWN, e.status());
        assertNull(e.knownTotalUah());
        assertFalse(e.pricesAvailable());
    }

    @Test
    void b_shippedFileOnlyIsQualifiedByOldestDateAndFlagsOldPrices() {
        LocalPriceStore store = LocalPriceStore.inMemory(List.of(
                row("t-cpu-am5", "9000", "shop-a", "2026-11-30"),
                row("t-mb-am5", "7000", "shop-a", "2026-10-01"), // 62 days old
                row("t-ram-ddr5", "4000", "shop-a", "2026-11-30")));
        BudgetEvaluation e = eval(store, build(), "24000");
        assertEquals(BudgetStatus.FITS, e.status());
        assertEquals(new BigDecimal("24000.00"), e.knownTotalUah());
        assertTrue(e.provenance().includesLocal());
        assertEquals(Instant.parse("2026-10-01T00:00:00Z"), e.provenance().oldestLocalObservedAt());
        assertTrue(e.provenance().anyPossiblyOutdated());
        assertFalse(e.provenance().allLive());
        assertFalse(e.lines().get(0).price().possiblyOutdated());
        assertTrue(e.lines().get(1).price().possiblyOutdated());
        assertNull(e.lines().get(0).price().availability(), "LOCAL prices carry no availability");
        assertEquals(PriceSource.LOCAL, e.lines().get(0).price().source());
        assertEquals("shop-a", e.lines().get(0).price().merchant());
    }

    @Test
    void thirtyDayBoundaryIsInclusiveOfDay30() {
        LocalPriceStore store = LocalPriceStore.inMemory(List.of(row("t-cpu-am5", "100", "s", "2026-11-02"), row("t-mb-am5", "100", "s", "2026-11-01")));
        PriceResolver r = new PriceResolver(store, CLOCK);
        assertFalse(r.resolve("t-cpu-am5", null).orElseThrow().possiblyOutdated(), "exactly 30 days");
        assertTrue(r.resolve("t-mb-am5", null).orElseThrow().possiblyOutdated(), "31 days");
    }

    @Test
    void c_mixedKnownAndUnknown() {
        LocalPriceStore store = LocalPriceStore.inMemory(List.of(row("t-cpu-am5", "9000", "s", "2026-11-30")));
        BudgetEvaluation e = eval(store, build(), "30000");
        assertEquals(BudgetStatus.UNKNOWN, e.status());
        assertEquals(2, e.unpricedLineCount());
        assertEquals(BudgetStatus.OVER, eval(store, build(), "8000").status());
    }

    @Test
    void d_and_f_manualBeatsLocalAndMixedTotalIsQualifiedByWeakestSource() {
        LocalPriceStore store = LocalPriceStore.inMemory(List.of(
                row("t-cpu-am5", "9000", "s", "2026-11-30"), row("t-mb-am5", "7000", "s", "2026-11-30"),
                row("t-ram-ddr5", "3000", "s", "2026-11-30")));
        PCBuild b = build();
        b.setManualPrice("t-ram-ddr5", new ManualPrice(new BigDecimal("4000"), NOW), NOW);
        BudgetEvaluation e = eval(store, b, "30000");
        assertEquals(PriceSource.MANUAL, e.lines().get(2).price().source());
        assertEquals(new BigDecimal("24000.00"), e.knownTotalUah());
        assertTrue(e.provenance().includesManual() && e.provenance().includesLocal());

        PCBuild allManual = build();
        allManual.setManualPrice("t-cpu-am5", new ManualPrice(new BigDecimal("1000"), NOW), NOW);
        allManual.setManualPrice("t-mb-am5", new ManualPrice(new BigDecimal("1000"), NOW), NOW);
        allManual.setManualPrice("t-ram-ddr5", new ManualPrice(new BigDecimal("1000"), NOW), NOW);
        BudgetEvaluation m = eval(PriceBook.EMPTY, allManual, "4000");
        assertEquals(BudgetStatus.FITS, m.status());
        assertTrue(m.provenance().includesManual());
        assertFalse(m.provenance().includesLocal());
    }

    @Test
    void e_manualPricesRoundTripWithSourceAndDate() {
        PCBuild b = build();
        b.setManualPrice("t-cpu-am5", new ManualPrice(new BigDecimal("8999.99"), NOW), NOW);
        JsonCodec codec = new JsonCodec();
        PCBuild loaded = codec.readBuild(codec.writeBuild(b)).build();
        assertEquals(b.getManualPrices(), loaded.getManualPrices());
    }

    @Test
    void g_invalidCsvIsRejectedAndLeavesPriorPricesIntact(@TempDir Path dir) throws IOException {
        Path file = dir.resolve("prices-user.csv");
        LocalPriceStore store = LocalPriceStore.open(Optional.empty(), file);
        assertEquals(1, store.importCsv(csv("t-cpu-am5;9000;shop-a;;2026-11-30"), IDS::contains));
        byte[] before = Files.readAllBytes(file);

        for (String bad : new String[]{
                "t-unknown;100;s;;2026-11-30",                  // unknown componentId
                "t-cpu-am5,100,s,,2026-11-30",                 // wrong separator
                "t-cpu-am5;-5;s;;2026-11-30",                  // negative price
                "t-cpu-am5;0;s;;2026-11-30",                   // zero price
                "t-cpu-am5;12.345;s;;2026-11-30",              // 3 decimals
                "t-cpu-am5;100;s;;30.11.2026",                 // bad date
                "t-cpu-am5;100;s;http://insecure.test/p;2026-11-30", // not https
                "t-cpu-am5;100;;;2026-11-30",                  // no seller
                "t-cpu-am5;100;s;;2026-11-30;extra"}) {        // extra column
            byte[] payload = csv("t-mb-am5;7000;shop-b;;2026-11-30", bad);
            assertThrows(DataFormatException.class, () -> store.importCsv(payload, IDS::contains), bad);
        }
        assertThrows(DataFormatException.class, () -> store.importCsv(new byte[]{(byte) 0xC3, 0x28}, IDS::contains), "invalid UTF-8");
        assertThrows(DataFormatException.class, () -> store.importCsv("componentId,priceUah\n".getBytes(), IDS::contains), "bad header");
        assertThrows(DataFormatException.class, () -> store.importCsv(csv(), IDS::contains), "no rows");
        assertEquals(List.of(), store.localPrices("t-mb-am5"), "nothing from the rejected files");
        assertArrayEquals(before, Files.readAllBytes(file), "file untouched");
        assertEquals(1, store.rowCount());
    }

    @Test
    void importAcceptsCommaDecimalsBomCrlfAndOptionalUrl() {
        LocalPriceStore store = LocalPriceStore.inMemory(List.of());
        byte[] payload = ("﻿" + PriceCsv.HEADER + "\r\nt-cpu-am5;9 000,50;x;;2026-11-30\r\n").replace("9 000", "9000").getBytes(StandardCharsets.UTF_8);
        assertEquals(1, store.importCsv(payload, IDS::contains));
        LocalPrice p = store.localPrices("t-cpu-am5").getFirst();
        assertEquals(new BigDecimal("9000.50"), p.priceUah());
        assertNull(p.url());
    }

    @Test
    void shippedFileRequiresUrl() {
        assertThrows(DataFormatException.class, () -> LocalPriceStore.open(Optional.of(csv("t-cpu-am5;9000;shop-a;;2026-11-30")),
                Path.of("does-not-exist-prices.csv")));
    }

    @Test
    void latestObservedAtWinsPerSellerAndLowestSellerPriceIsUsed(@TempDir Path dir) {
        byte[] shipped = csv("t-cpu-am5;9000;shop-a;https://test.invalid/a;2026-11-01",
                "t-cpu-am5;9500;shop-b;https://test.invalid/b;2026-11-20");
        LocalPriceStore store = LocalPriceStore.open(Optional.of(shipped), dir.resolve("u.csv"));
        assertEquals(new BigDecimal("9000.00"), new PriceResolver(store, CLOCK).resolve("t-cpu-am5", null).orElseThrow().unitPriceUah());
        // import: newer row for shop-a replaces the older one, an older row for shop-b is ignored
        store.importCsv(csv("t-cpu-am5;9800;shop-a;;2026-11-25", "t-cpu-am5;100;shop-b;;2026-01-01"), IDS::contains);
        List<LocalPrice> rows = store.localPrices("t-cpu-am5");
        assertEquals(2, rows.size());
        assertEquals(new BigDecimal("9800.00"), rows.get(0).priceUah());
        assertEquals(new BigDecimal("9500.00"), rows.get(1).priceUah());
        ResolvedPrice best = new PriceResolver(store, CLOCK).resolve("t-cpu-am5", null).orElseThrow();
        assertEquals("shop-b", best.merchant(), "lowest price across sellers after per-seller latest-wins");
    }

    @Test
    void futureDatedRowsAreRejectedWithTimeZoneTolerance() { // review round 8 P2-2
        LocalPriceStore store = LocalPriceStore.inMemory(List.of());
        assertThrows(DataFormatException.class, () -> store.importCsv(csv("t-cpu-am5;5;S;;2099-01-01"), IDS::contains));
        DataFormatException e = assertThrows(DataFormatException.class,
                () -> PriceCsv.parse(csv("t-cpu-am5;5;S;;2026-12-04"), null, false, LocalDate.of(2026, 12, 2)));
        assertTrue(e.getMessage().contains("line 2") && e.getMessage().contains("future"), e.getMessage());
        assertEquals(1, PriceCsv.parse(csv("t-cpu-am5;5;S;;2026-12-03"), null, false, LocalDate.of(2026, 12, 2)).size(), "tomorrow is tolerated");
    }

    @Test
    void loadingStoredFilesNeverChecksTheClock(@TempDir Path dir) { // review round 9 P1
        byte[] shipped = csv("t-cpu-am5;5;S;https://test.invalid/x;2026-12-05"); // dated after CLOCK's "today"
        Path file = dir.resolve("prices-user.csv");
        LocalPriceStore first = LocalPriceStore.open(Optional.of(shipped), file, Clock.fixed(Instant.parse("2026-12-06T10:00:00Z"), ZoneOffset.UTC));
        first.importCsv(csv("t-mb-am5;7000;shop-a;;2026-12-06"), IDS::contains);
        // restart with the PC clock moved back: shipped and user rows are kept, no recovery, no failure
        LocalPriceStore behind = LocalPriceStore.open(Optional.of(shipped), file, CLOCK);
        assertTrue(behind.recoveryNote().isEmpty());
        assertEquals(1, behind.localPrices("t-cpu-am5").size());
        assertEquals(1, behind.localPrices("t-mb-am5").size());
        // but new input is still checked against the (wrong) clock
        assertThrows(DataFormatException.class, () -> behind.importCsv(csv("t-ram-ddr5;5;S;;2026-12-09"), IDS::contains));
    }

    @Test
    void corruptedUserPriceFileRecoversFromBackupInsteadOfStoppingTheApp(@TempDir Path dir) throws IOException { // review round 8 P2-1
        Path file = dir.resolve("prices-user.csv");
        LocalPriceStore first = LocalPriceStore.open(Optional.empty(), file, CLOCK);
        first.importCsv(csv("t-cpu-am5;9000;shop-a;;2026-11-30"), IDS::contains);
        first.importCsv(csv("t-mb-am5;7000;shop-a;;2026-11-30"), IDS::contains); // second write creates the .bak of the first
        Files.writeString(file, "garbage", StandardCharsets.UTF_8);

        LocalPriceStore recovered = LocalPriceStore.open(Optional.empty(), file, CLOCK);
        assertTrue(recovered.recoveryNote().isPresent());
        assertEquals(1, recovered.rowCount(), "last good backup holds the first import");
        assertEquals(1, recovered.localPrices("t-cpu-am5").size());
        try (var files = Files.list(dir)) {
            assertTrue(files.anyMatch(p -> p.getFileName().toString().startsWith("prices-user.csv.corrupt-")));
        }
        assertDoesNotThrow(() -> PriceCsv.parse(Files.readAllBytes(file), null, false));

        Files.writeString(file, "garbage", StandardCharsets.UTF_8);
        Files.writeString(ua.forge.core.persistence.AtomicFiles.backupOf(file), "also garbage", StandardCharsets.UTF_8);
        LocalPriceStore none = LocalPriceStore.open(Optional.empty(), file, CLOCK);
        assertTrue(none.recoveryNote().isPresent());
        assertEquals(0, none.rowCount(), "no valid copy: start without user prices, never fail");
    }

    @Test
    void mergedImportsNeverExceedWhatTheStoreCanReopen(@TempDir Path dir) throws IOException { // Codex external review, P1
        Path file = dir.resolve("prices-user.csv");
        LocalPriceStore store = LocalPriceStore.open(Optional.empty(), file, CLOCK);
        StringBuilder rows = new StringBuilder();
        for (int i = 0; i < PriceCsv.MAX_ROWS; i++) {
            rows.append("t-cpu-am5;100;seller-").append(i).append(";;2026-11-30\n");
        }
        assertEquals(PriceCsv.MAX_ROWS, store.importCsv(csv(rows.toString().split("\n")), IDS::contains));
        byte[] before = Files.readAllBytes(file);

        DataFormatException e = assertThrows(DataFormatException.class,
                () -> store.importCsv(csv("t-cpu-am5;100;one-more-seller;;2026-11-30"), IDS::contains));
        assertTrue(e.getMessage().contains("exceed"), e.getMessage());
        assertArrayEquals(before, Files.readAllBytes(file), "over-limit import leaves the file untouched");
        assertEquals(PriceCsv.MAX_ROWS, store.rowCount());
        // an update of an existing seller does not grow the row count and is still accepted
        assertEquals(1, store.importCsv(csv("t-cpu-am5;90;seller-0;;2026-12-01"), IDS::contains));
        LocalPriceStore reopened = LocalPriceStore.open(Optional.empty(), file, CLOCK);
        assertEquals(PriceCsv.MAX_ROWS, reopened.rowCount());
        assertTrue(reopened.recoveryNote().isEmpty());
    }

    @Test
    void headerOnlySeedMeansZeroPriceRecords(@TempDir Path dir) { // Codex external review, P2
        byte[] headerOnly = (PriceCsv.HEADER + "\n").getBytes(StandardCharsets.UTF_8);
        LocalPriceStore store = LocalPriceStore.open(Optional.of(headerOnly), dir.resolve("u.csv"), CLOCK);
        assertEquals(0, store.rowCount());
        assertEquals(BudgetStatus.UNKNOWN, eval(store, build(), "40000").status());
        // user imports of an empty file are still rejected
        assertThrows(DataFormatException.class, () -> store.importCsv(headerOnly, IDS::contains));
        // a completely empty seed (not even a header) is a packaging defect
        assertThrows(DataFormatException.class, () -> LocalPriceStore.open(Optional.of(new byte[0]), dir.resolve("u2.csv"), CLOCK));
    }

    @Test
    void importedPricesSurviveRestart(@TempDir Path dir) {
        Path file = dir.resolve("prices-user.csv");
        LocalPriceStore first = LocalPriceStore.open(Optional.empty(), file);
        first.importCsv(csv("t-cpu-am5;9000.5;shop-a;https://test.invalid/a;2026-11-30"), IDS::contains);
        LocalPriceStore second = LocalPriceStore.open(Optional.empty(), file);
        assertEquals(new BigDecimal("9000.50"), second.localPrices("t-cpu-am5").getFirst().priceUah());
        assertEquals("https://test.invalid/a", second.localPrices("t-cpu-am5").getFirst().url());
    }

    @Test
    void localPriceBeatsStaleButNotManualOrLive() {
        PriceOffer cached = new PriceOffer("t-cpu-am5", "m", new BigDecimal("1"), Availability.IN_STOCK, "https://test.invalid/c", NOW);
        PriceOffer live = new PriceOffer("t-cpu-am5", "m", new BigDecimal("2"), Availability.IN_STOCK, "https://test.invalid/l", NOW);
        TestPriceBook book = new TestPriceBook().local(row("t-cpu-am5", "9000", "s", "2026-11-30")).cached(cached);
        PriceResolver r = new PriceResolver(book, CLOCK);
        assertEquals(PriceSource.LOCAL, r.resolve("t-cpu-am5", null).orElseThrow().source());
        assertEquals(PriceSource.MANUAL, r.resolve("t-cpu-am5", new ManualPrice(new BigDecimal("5"), NOW)).orElseThrow().source());
        book.live(live);
        assertEquals(PriceSource.LIVE, r.resolve("t-cpu-am5", new ManualPrice(new BigDecimal("5"), NOW)).orElseThrow().source());
        assertEquals(PriceSource.STALE, new PriceResolver(new TestPriceBook().cached(cached), CLOCK).resolve("t-cpu-am5", null).orElseThrow().source());
    }
}
