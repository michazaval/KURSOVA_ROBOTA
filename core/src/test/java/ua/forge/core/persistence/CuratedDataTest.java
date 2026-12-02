package ua.forge.core.persistence;

import org.junit.jupiter.api.Test;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.BiosRule;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.compatibility.CoolerRule;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.domain.Motherboard;
import ua.forge.core.domain.Verification;
import ua.forge.core.domain.PCBuild;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;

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

    @Test
    void allMotherboardsHaveVerifiedMemoryLimitsAndBaselineCpuSupport() throws Exception {
        var components = new JsonCodec().readCatalog(Files.readAllBytes(CATALOG)).components();
        var catalog = new InMemoryCatalog(components);
        var limits = Map.of(
                "asus-rog-strix-b650e-e-gaming-wifi", 192, "asus-rog-strix-b650e-f-gaming-wifi", 192,
                "asus-rog-strix-b650-a-gaming-wifi", 192, "asus-rog-strix-b650e-i-gaming-wifi", 96,
                "asus-tuf-gaming-b650-plus-wifi", 256, "asus-tuf-gaming-b650-plus", 256,
                "asus-tuf-gaming-b650m-plus-wifi", 256, "asus-tuf-gaming-b650m-plus", 256);
        for (var component : components) {
            if (!(component instanceof Motherboard board)) continue;
            assertEquals(limits.get(board.getId()), board.getMaxMemoryGb(), board.getId());
            var cpuIds = board.getSupportedCpuIds();
            assertNotNull(cpuIds, board.getId());
            assertTrue(cpuIds.contains("amd-ryzen-5-7600-box"), board.getId());
            assertFalse(cpuIds.contains("amd-ryzen-7-7800x3d-tray"), board.getId());
            for (String id : cpuIds) {
                assertEquals(ComponentCategory.CPU, catalog.findById(id).orElseThrow().category(), id);
            }
        }

        var build = PCBuild.create("curated-bios-test", "Catalog BIOS test", Instant.EPOCH);
        for (String id : List.of("amd-ryzen-5-7600-box", "asus-tuf-gaming-b650-plus-wifi",
                "kingston-kf560c36bbe2k2-32", "samsung-mz-v9p1t0bw", "corsair-rm850x-atx31",
                "fractal-focus-2-black-solid")) {
            build.add(catalog.findById(id).orElseThrow(), 1, Instant.EPOCH);
        }
        var report = CompatibilityEngine.withDefaultRules().check(ResolvedBuild.resolve(build, catalog));
        assertTrue(report.complete());
        assertEquals(CompatibilityStatus.PASS, report.overall(), report.results().toString());

        build.add(catalog.findById("amd-ryzen-7-7800x3d-tray").orElseThrow(), 1, Instant.EPOCH);
        assertEquals(CompatibilityStatus.WARNING, new BiosRule().evaluate(ResolvedBuild.resolve(build, catalog)).status());
    }

    private static void assertCoolingFits(InMemoryCatalog catalog, String caseId, String coolerId) {
        var build = PCBuild.create("curated-cooling-test", "Catalog cooling test", Instant.EPOCH);
        build.add(catalog.findById(caseId).orElseThrow(), 1, Instant.EPOCH);
        build.add(catalog.findById(coolerId).orElseThrow(), 1, Instant.EPOCH);
        assertEquals(CompatibilityStatus.PASS, new CoolerRule().evaluate(ResolvedBuild.resolve(build, catalog)).status(),
                caseId + " + " + coolerId);
    }
}
