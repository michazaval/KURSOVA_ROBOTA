package ua.forge.core.persistence;

import org.junit.jupiter.api.Test;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.compatibility.CoolerRule;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.domain.Verification;
import ua.forge.core.domain.PCBuild;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

class CuratedDataTest {
    private static final Path CATALOG = Path.of("..", "data", "catalog", "catalog.json");

    @Test
    void curatedCatalogUsesTheReleaseSchemaAndCoversEveryCategory() throws Exception {
        var components = new JsonCodec().readCatalog(Files.readAllBytes(CATALOG)).components();
        assertDoesNotThrow(() -> new InMemoryCatalog(components));
        assertEquals(components.size(), components.stream().map(Component::getId).distinct().count());
        assertTrue(components.size() >= 60 && components.size() <= 100);
        for (ComponentCategory category : ComponentCategory.values()) {
            assertTrue(components.stream().filter(c -> c.category() == category).count() >= 7, category.name());
        }
        for (Component component : components) {
            assertEquals(Verification.VERIFIED, component.getVerification(), component.getId());
            assertNotNull(component.getSourceUrl(), component.getId());
            assertFalse(component.getId().startsWith("demo-"), component.getId());
        }
    }

    @Test
    void knownCaseCoolingCombinationsResolveAsCompatible() throws Exception {
        var components = new JsonCodec().readCatalog(Files.readAllBytes(CATALOG)).components();
        var catalog = new InMemoryCatalog(components);
        assertCoolingFits(catalog, "fractal-north-charcoal-black", "arctic-acfre00121a");
        assertCoolingFits(catalog, "fractal-define-7-compact-black-solid", "arctic-acfre00134a");
    }

    private static void assertCoolingFits(InMemoryCatalog catalog, String caseId, String coolerId) {
        var build = PCBuild.create("curated-cooling-test", "Catalog cooling test", Instant.EPOCH);
        build.add(catalog.findById(caseId).orElseThrow(), 1, Instant.EPOCH);
        build.add(catalog.findById(coolerId).orElseThrow(), 1, Instant.EPOCH);
        assertEquals(CompatibilityStatus.PASS, new CoolerRule().evaluate(ResolvedBuild.resolve(build, catalog)).status(),
                caseId + " + " + coolerId);
    }
}
