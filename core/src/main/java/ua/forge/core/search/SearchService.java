package ua.forge.core.search;

import ua.forge.core.catalog.CatalogRepository;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.compatibility.RuleResult;
import ua.forge.core.domain.BuildEntry;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import java.util.stream.Stream;

/** Multi-criteria catalog search with ranges, sorting and an optional compatible-only filter. */
public final class SearchService {
    private final CatalogRepository catalog;
    private final CompatibilityEngine engine;

    public SearchService(CatalogRepository catalog, CompatibilityEngine engine) {
        this.catalog = catalog;
        this.engine = engine;
    }

    /**
     * @param build required when {@code query.compatibleOnly()} is set
     */
    public SearchResult search(SearchQuery query, PCBuild build) {
        if (query.compatibleOnly() && build == null) {
            throw new ValidationException("compatibleOnly requires a build");
        }
        Stream<Component> stream = (query.category() == null ? catalog.findAll() : catalog.findByCategory(query.category()))
                .stream()
                .filter(textMatcher(query.text()))
                .filter(c -> {
                    Map<String, Object> specs = c.specs();
                    return query.filters().stream().allMatch(f -> f.matches(specs));
                });
        if (query.compatibleOnly()) {
            stream = stream.filter(c -> !causesConflict(build, c));
        }
        List<Component> matches = stream.sorted(comparator(query.sortBy(), query.descending())).toList();
        return new SearchResult(matches.stream().limit(query.limit()).toList(), matches.size());
    }

    /**
     * True when adding (or, for single-slot categories, swapping in) the candidate produces a CONFLICT that
     * involves the candidate. Conflicts already present between other parts do not hide candidates.
     */
    public boolean causesConflict(PCBuild build, Component candidate) {
        PCBuild whatIf = build.copy();
        try {
            if (whatIf.findEntry(candidate.getId()).isEmpty()) {
                whatIf.add(candidate, 1, Instant.EPOCH);
            }
        } catch (ValidationException slotLimitReached) {
            return true;
        }
        if (BuildEntry.isSingleSlot(candidate.category()) || whatIf.findEntry(candidate.getId()).isPresent()) {
            List<RuleResult> results = engine.check(ResolvedBuild.resolve(whatIf, catalog)).results();
            return results.stream().anyMatch(r -> r.status() == CompatibilityStatus.CONFLICT
                    && r.affectedIds().contains(candidate.getId()));
        }
        return false;
    }

    private static Predicate<Component> textMatcher(String text) {
        if (text == null || text.isBlank()) {
            return c -> true;
        }
        List<String> tokens = List.of(AttributeFilter.normalize(text.strip()).split("\\s+"));
        return c -> {
            String haystack = AttributeFilter.normalize(String.join(" ", c.getId(), c.getName(), c.getManufacturer(),
                    c.getMpn() == null ? "" : c.getMpn()));
            return tokens.stream().allMatch(haystack::contains);
        };
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static Comparator<Component> comparator(String sortBy, boolean descending) {
        Comparator<Component> byValue;
        if ("name".equals(sortBy)) {
            byValue = Comparator.comparing(c -> AttributeFilter.normalize(c.getName()));
            if (descending) {
                byValue = byValue.reversed();
            }
        } else {
            Comparator<Comparable> natural = descending ? Comparator.reverseOrder() : Comparator.naturalOrder();
            byValue = Comparator.comparing(c -> sortKey(c, sortBy), Comparator.nullsLast(natural));
        }
        return byValue.thenComparing(Component::getId);
    }

    /** Numbers compare numerically, everything else by text; unknown values return null and sort last. */
    @SuppressWarnings("rawtypes")
    private static Comparable sortKey(Component c, String attribute) {
        Object value = c.specs().get(attribute);
        if (value instanceof Number n) {
            return n.doubleValue();
        }
        return value == null ? null : AttributeFilter.normalize(String.valueOf(value));
    }
}
