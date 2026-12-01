package ua.forge.core.recommendation;

import ua.forge.core.catalog.CatalogRepository;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.compatibility.PowerRule;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.domain.*;
import ua.forge.core.price.*;
import ua.forge.core.search.SearchService;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

/**
 * Greedy, deterministic proposal (PRD "Offline budget flow"): fill categories in assembly order with the
 * best-ranked candidate that does not introduce a conflict. With known prices a budget excludes only candidates whose
 * known price no longer fits; unpriced candidates are never excluded and are reported. Without any price the
 * budget neither filters nor ranks and the result is labeled not verified.
 */
public final class CompatibleFirstStrategy implements RecommendationStrategy {
    /**
     * Assembly order. The case is chosen before GPU and cooler because it bounds their dimensions; choosing the
     * largest GPU first could leave no case that fits it. The PSU is last because it depends on total draw.
     */
    static final List<ComponentCategory> ORDER = List.of(ComponentCategory.CPU, ComponentCategory.MOTHERBOARD,
            ComponentCategory.MEMORY, ComponentCategory.STORAGE, ComponentCategory.CASE, ComponentCategory.GPU,
            ComponentCategory.COOLER, ComponentCategory.PSU);
    static final int MAX_ALTERNATIVES = 5;

    private final CatalogRepository catalog;
    private final CompatibilityEngine engine;
    private final SearchService search;

    public CompatibleFirstStrategy(CatalogRepository catalog, CompatibilityEngine engine) {
        this.catalog = catalog;
        this.engine = engine;
        this.search = new SearchService(catalog, engine);
    }

    @Override
    public RecommendationResult recommend(RecommendationRequest request, PriceBook prices) {
        PriceResolver resolver = new PriceResolver(prices);
        PCBuild build = PCBuild.create("recommendation", "Рекомендація", Instant.EPOCH);
        Map<ComponentCategory, List<String>> candidates = new EnumMap<>(ComponentCategory.class);
        Set<String> unpricedKept = new TreeSet<>();
        List<String> notes = new ArrayList<>();
        BigDecimal spent = BigDecimal.ZERO;
        boolean anyPrice = false;

        for (ComponentCategory category : ORDER) {
            if (!needed(category, request.purpose(), build, notes)) {
                continue;
            }
            List<Component> ranked = catalog.findByCategory(category).stream()
                    .filter(c -> !search.causesConflict(build, c))
                    .filter(c -> category != ComponentCategory.PSU || powerPasses(build, c))
                    .sorted(PurposeRanking.forCategory(category, request.purpose()))
                    .toList();
            List<Component> affordable = new ArrayList<>();
            for (Component c : ranked) {
                Optional<ResolvedPrice> price = resolver.resolve(c.getId(), null);
                anyPrice |= price.isPresent();
                if (price.isEmpty()) {
                    affordable.add(c);
                    if (request.budgetUah() != null) {
                        unpricedKept.add(c.getId());
                    }
                } else if (request.budgetUah() == null
                        || spent.add(price.get().unitPriceUah()).compareTo(request.budgetUah()) <= 0) {
                    affordable.add(c);
                }
            }
            if (affordable.isEmpty()) {
                notes.add(ranked.isEmpty()
                        ? "Немає сумісного кандидата для категорії «" + category.displayNameUk() + "»."
                        : "Жоден сумісний кандидат категорії «" + category.displayNameUk() + "» не вкладається в бюджет за відомими цінами.");
                continue;
            }
            candidates.put(category, affordable.stream().limit(MAX_ALTERNATIVES).map(Component::getId).toList());
            Component chosen = affordable.getFirst();
            build.add(chosen, 1, Instant.EPOCH);
            Optional<ResolvedPrice> price = resolver.resolve(chosen.getId(), null);
            if (price.isPresent()) {
                spent = spent.add(price.get().unitPriceUah());
            }
        }

        boolean budgetVerified = anyPrice;
        BudgetEvaluation budget = null;
        if (request.budgetUah() != null && anyPrice) {
            budget = new BudgetEvaluator(prices).evaluate(build, request.budgetUah());
        }
        if (!anyPrice) {
            notes.add("Бюджет не перевірено — немає даних про ціни. Введіть ціни вручну або підключіться до сервера.");
        }
        return new RecommendationResult(request.purpose(), build.getEntries(), candidates,
                engine.check(ResolvedBuild.resolve(build, catalog)), budget, budgetVerified,
                new ArrayList<>(unpricedKept), notes);
    }

    /**
     * GPU: always for gaming/workstation; for balanced only when the chosen CPU does not have known integrated
     * graphics. Cooler: skipped only when the chosen CPU is known to ship with a box cooler.
     */
    private boolean needed(ComponentCategory category, Purpose purpose, PCBuild build, List<String> notes) {
        Optional<Processor> cpu = ResolvedBuild.resolve(build, catalog).cpu();
        return switch (category) {
            case GPU -> {
                if (purpose != Purpose.BALANCED) {
                    yield true;
                }
                boolean igpu = cpu.map(Processor::getIntegratedGraphics).orElse(null) == Boolean.TRUE;
                if (igpu) {
                    notes.add("Збалансована збірка використовує вбудовану графіку процесора; відеокарту можна додати пізніше.");
                }
                yield !igpu;
            }
            case COOLER -> cpu.map(Processor::getBoxCoolerIncluded).orElse(null) != Boolean.TRUE;
            default -> true;
        };
    }

    private boolean powerPasses(PCBuild build, Component psu) {
        PCBuild whatIf = build.copy();
        whatIf.add(psu, 1, Instant.EPOCH);
        return engine.check(ResolvedBuild.resolve(whatIf, catalog)).results().stream()
                .filter(r -> r.ruleId().equals(PowerRule.ID))
                .allMatch(r -> r.status() == CompatibilityStatus.PASS || r.status() == CompatibilityStatus.UNKNOWN);
    }
}
