package ua.forge.core.recommendation;

import org.junit.jupiter.api.Test;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.persistence.JsonCodec;
import ua.forge.core.price.BudgetStatus;
import ua.forge.core.price.LocalPriceStore;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/**
 * The shipped catalog with the shipped local prices must give a fully priced proposal for the documented demo budgets
 * (data/prices/demo-builds.md). Skipped while the curated catalog or the price file is not on this branch.
 */
class CuratedBudgetFlowTest {
    static final Path CATALOG = Path.of("..", "data", "catalog", "catalog.json");
    static final Path PRICES = Path.of("..", "data", "prices", "prices.csv");

    private void check(Purpose purpose, String budget) throws Exception {
        assumeTrue(Files.exists(CATALOG) && Files.exists(PRICES), "curated catalog and prices are not on this branch");
        var catalog = new InMemoryCatalog(new JsonCodec().readCatalog(Files.readAllBytes(CATALOG)).components());
        var store = LocalPriceStore.open(Optional.of(Files.readAllBytes(PRICES)), Path.of("target", "no-user-prices.csv"));
        var r = new CompatibleFirstStrategy(catalog, CompatibilityEngine.withDefaultRules())
                .recommend(new RecommendationRequest(purpose, new BigDecimal(budget)), store);
        assertTrue(r.compatibility().complete(), purpose + " " + r.notes());
        assertEquals(BudgetStatus.FITS, r.budget().status(), purpose + " " + budget + " " + r.notes());
        assertEquals(0, r.budget().unpricedLineCount());
        assertTrue(r.budgetVerified());
        assertTrue(r.budget().knownTotalUah().compareTo(new BigDecimal(budget)) <= 0);
    }

    @Test
    void gamingBuildFitsItsDemoBudget() throws Exception {
        check(Purpose.GAMING, "110000");
    }

    @Test
    void workstationBuildFitsItsDemoBudget() throws Exception {
        check(Purpose.WORKSTATION, "190000");
    }

    @Test
    void balancedBuildFitsItsDemoBudget() throws Exception {
        check(Purpose.BALANCED, "80000");
    }
}
