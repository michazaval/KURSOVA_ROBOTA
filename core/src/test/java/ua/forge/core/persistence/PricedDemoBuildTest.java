package ua.forge.core.persistence;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.BiosRule;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.price.BudgetEvaluator;
import ua.forge.core.price.BudgetStatus;
import ua.forge.core.price.LocalPriceStore;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class PricedDemoBuildTest {
    private static final List<String> SHARED_PARTS = List.of(
            "asus-tuf-gaming-b650-plus-wifi", "kingston-kf560c36bbe2k2-32",
            "samsung-mz-v9p1t0bw", "corsair-rm850x-atx31", "fractal-focus-2-black-solid");

    @Test
    void allThreeDemoBuildsAreCompatibleAndFullyPriced(@TempDir Path temp) throws Exception {
        Path data = Path.of("..", "data");
        var catalog = new InMemoryCatalog(new JsonCodec()
                .readCatalog(Files.readAllBytes(data.resolve("catalog/catalog.json"))).components());
        var priceBook = LocalPriceStore.open(Optional.of(Files.readAllBytes(data.resolve("prices/prices.csv"))),
                temp.resolve("prices-user.csv"));
        var budget = new BudgetEvaluator(priceBook);
        var engine = CompatibilityEngine.withDefaultRules();

        for (var demo : List.of(
                new Example("gaming", "110000", "105277", List.of("amd-ryzen-5-7600x-tray",
                        "msi-geforce-rtx-5050-8g-ventus-2x-oc", "arctic-acfre00121a")),
                new Example("workstation", "190000", "184567", List.of("amd-ryzen-9-7900x-box",
                        "msi-geforce-rtx-5070-ti-16g-ventus-3x-oc", "arctic-acfre00121a")),
                new Example("balanced", "80000", "78669", List.of("amd-ryzen-5-7600-box")))) {
            var build = PCBuild.create("demo-" + demo.name, demo.name, Instant.EPOCH);
            for (String id : SHARED_PARTS) build.add(catalog.findById(id).orElseThrow(), 1, Instant.EPOCH);
            for (String id : demo.parts) build.add(catalog.findById(id).orElseThrow(), 1, Instant.EPOCH);

            var compatibility = engine.check(ResolvedBuild.resolve(build, catalog));
            assertTrue(compatibility.complete(), demo.name);
            assertEquals(CompatibilityStatus.PASS, compatibility.overall(), compatibility.results().toString());
            var evaluation = budget.evaluate(build, new BigDecimal(demo.limit));
            assertEquals(BudgetStatus.FITS, evaluation.status(), demo.name);
            assertEquals(0, evaluation.unpricedLineCount(), demo.name);
            assertEquals(0, new BigDecimal(demo.total).compareTo(evaluation.knownTotalUah()), demo.name);
        }
    }

    @Test
    void demoBoardReportsAsusBiosSupportForOtherCatalogProcessors() throws Exception {
        var catalog = new InMemoryCatalog(new JsonCodec()
                .readCatalog(Files.readAllBytes(Path.of("..", "data", "catalog", "catalog.json"))).components());
        var board = catalog.findById(SHARED_PARTS.getFirst()).orElseThrow();
        var rule = new BiosRule();

        for (String id : List.of("amd-ryzen-5-7500f-tray", "amd-ryzen-5-9600x-tray",
                "amd-ryzen-7-7700-tray", "amd-ryzen-7-7700x-box", "amd-ryzen-7-7800x3d-tray")) {
            var build = PCBuild.create("demo-bios", "BIOS check", Instant.EPOCH);
            build.add(board, 1, Instant.EPOCH);
            build.add(catalog.findById(id).orElseThrow(), 1, Instant.EPOCH);
            var expected = id.equals("amd-ryzen-7-7800x3d-tray")
                    ? CompatibilityStatus.WARNING : CompatibilityStatus.PASS;
            assertEquals(expected, rule.evaluate(ResolvedBuild.resolve(build, catalog)).status(), id);
        }
    }

    private record Example(String name, String limit, String total, List<String> parts) {}
}
