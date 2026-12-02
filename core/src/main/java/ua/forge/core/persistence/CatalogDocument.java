package ua.forge.core.persistence;

import ua.forge.core.domain.Component;

import java.util.List;

/** On-disk catalog format. {@code schemaVersion} is checked before any data is accepted. */
public record CatalogDocument(int schemaVersion, List<Component> components) {
    public CatalogDocument {
        components = components == null ? List.of() : List.copyOf(components);
    }
}
