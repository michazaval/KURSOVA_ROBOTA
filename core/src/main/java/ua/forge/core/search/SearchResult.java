package ua.forge.core.search;

import ua.forge.core.domain.Component;

import java.util.List;

/** @param total matches before {@code limit} was applied */
public record SearchResult(List<Component> items, int total) {
    public SearchResult {
        items = List.copyOf(items);
    }
}
