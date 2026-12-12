package ua.forge.core.persistence;

import org.junit.jupiter.api.Test;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.Verification;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

/** Guards the frontend sample files in data/samples: they must parse strictly and stay clearly marked as demo data. */
class SampleDataTest {
    static final Path SAMPLES = Path.of("..", "data", "samples");
    final JsonCodec codec = new JsonCodec();

    @Test
    void sampleCatalogIsValidAndMarkedAsDemo() throws Exception {
        CatalogDocument doc = codec.readCatalog(Files.readAllBytes(SAMPLES.resolve("catalog.sample.json")));
        assertFalse(doc.components().isEmpty());
        for (Component c : doc.components()) {
            assertEquals(Verification.UNVERIFIED, c.getVerification(), c.getId());
            assertTrue(c.getId().startsWith("demo-"), c.getId());
            assertTrue(c.getName().startsWith("[DEMO]"), c.getId());
        }
        assertEquals(8, doc.components().stream().map(Component::category).distinct().count(), "all P0 categories present");
    }

    @Test
    void sampleBuildResolvesAgainstSampleCatalogAndPasses() throws Exception {
        CatalogDocument catalog = codec.readCatalog(Files.readAllBytes(SAMPLES.resolve("catalog.sample.json")));
        PCBuild build = codec.readBuild(Files.readAllBytes(SAMPLES.resolve("build.sample.json"))).build();
        CompatibilityReport report = CompatibilityEngine.withDefaultRules()
                .check(ResolvedBuild.resolve(build, new InMemoryCatalog(catalog.components())));
        assertEquals(CompatibilityStatus.PASS, report.overall(), report.results().toString());
        assertTrue(report.complete());
    }
}
