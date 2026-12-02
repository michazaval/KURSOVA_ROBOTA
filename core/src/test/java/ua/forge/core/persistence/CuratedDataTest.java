package ua.forge.core.persistence;

import org.junit.jupiter.api.Test;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.domain.Verification;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.*;

class CuratedDataTest {
    @Test
    void curatedCatalogUsesTheReleaseSchemaAndCoversEveryCategory() throws Exception {
        Path catalog = Path.of("..", "data", "catalog", "catalog.json");
        var components = new JsonCodec().readCatalog(Files.readAllBytes(catalog)).components();
        assertDoesNotThrow(() -> new InMemoryCatalog(components));
        assertEquals(components.size(), components.stream().map(Component::getId).distinct().count());
        assertTrue(components.size() >= 60 && components.size() <= 100);
        for (ComponentCategory category : Arrays.asList(ComponentCategory.values())) {
            assertTrue(components.stream().filter(c -> c.category() == category).count() >= 7, category.name());
        }
        for (Component component : components) {
            assertEquals(Verification.VERIFIED, component.getVerification(), component.getId());
            assertNotNull(component.getSourceUrl(), component.getId());
            assertFalse(component.getId().startsWith("demo-"), component.getId());
        }
    }
}
