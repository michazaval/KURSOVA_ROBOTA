package ua.forge.core.search;

import ua.forge.core.catalog.CatalogRepository;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.compatibility.RuleResult;
import ua.forge.core.domain.BuildEntry;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;

import java.time.Instant;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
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
            WhatIf whatIf = new WhatIf(build);
            stream = stream.filter(c -> !whatIf.causesConflict(c));
        }
        List<Component> matches = stream.sorted(comparator(query.sortBy(), query.descending())).toList();
        return new SearchResult(matches.stream().limit(query.limit()).toList(), matches.size());
    }

    /**
     * True when the candidate cannot be added without introducing a conflict. Two what-if checks are made, each
     * against its own baseline, so conflicts already present between other parts never hide unrelated candidates:
     * <ol>
     *   <li><b>in context</b>: the build with the candidate added (single-slot categories: swapped in) versus the
     *       build without it - catches cumulative problems such as slot overflow or power;</li>
     *   <li><b>on its own</b> (multi-unit categories only): the build with the other parts of the candidate's
     *       category removed, plus the candidate, versus the build without that category - catches a candidate that is
     *       itself incompatible even when its rule already conflicts because of another part (e.g. a DDR4 kit offered
     *       to a DDR5 board whose slots are already over-filled).</li>
     * </ol>
     * A candidate is hidden when either check shows a rule that conflicts with it but not in that check's baseline.
     */
    public boolean causesConflict(PCBuild build, Component candidate) {
        return new WhatIf(build).causesConflict(candidate);
    }

    /** Evaluates candidates against one build, caching baseline results per category. */
    private final class WhatIf {
        private final PCBuild build;
        private final Map<ComponentCategory, Set<String>> contextBaseline = new EnumMap<>(ComponentCategory.class);
        private final Map<ComponentCategory, Set<String>> isolatedBaseline = new EnumMap<>(ComponentCategory.class);

        WhatIf(PCBuild build) {
            this.build = build;
        }

        boolean causesConflict(Component candidate) {
            ComponentCategory category = candidate.category();
            boolean singleSlot = BuildEntry.isSingleSlot(category);
            PCBuild contextBase = singleSlot ? without(build, category) : build;
            Set<String> before = contextBaseline.computeIfAbsent(category, c -> conflictingRules(contextBase));
            PCBuild inContext = contextBase.copy();
            try {
                if (inContext.findEntry(candidate.getId()).isEmpty()) {
                    inContext.add(candidate, 1, Instant.EPOCH);
                }
            } catch (ValidationException slotLimitReached) {
                return true;
            }
            if (introducesConflict(inContext, before)) {
                return true;
            }
            if (singleSlot) {
                return false;
            }
            PCBuild isolatedBase = without(build, category);
            Set<String> isolatedBefore = isolatedBaseline.computeIfAbsent(category, c -> conflictingRules(isolatedBase));
            PCBuild isolated = isolatedBase.copy();
            isolated.add(candidate, 1, Instant.EPOCH);
            return introducesConflict(isolated, isolatedBefore);
        }

        private boolean introducesConflict(PCBuild whatIf, Set<String> baseline) {
            return conflictingRules(whatIf).stream().anyMatch(rule -> !baseline.contains(rule));
        }

        private PCBuild without(PCBuild source, ComponentCategory category) {
            PCBuild copy = source.copy();
            copy.entriesOf(category).forEach(e -> copy.remove(e.componentId(), Instant.EPOCH));
            return copy;
        }
    }

    private Set<String> conflictingRules(PCBuild build) {
        return engine.check(ResolvedBuild.resolve(build, catalog)).results().stream()
                .filter(r -> r.status() == CompatibilityStatus.CONFLICT)
                .map(RuleResult::ruleId)
                .collect(Collectors.toSet());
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
