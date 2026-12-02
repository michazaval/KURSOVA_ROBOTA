package ua.forge.core.recommendation;

import ua.forge.core.catalog.CatalogRepository;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.compatibility.CoolerRule;
import ua.forge.core.compatibility.DisplayOutputRule;
import ua.forge.core.compatibility.PowerRule;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.compatibility.RuleResult;
import ua.forge.core.domain.*;
import ua.forge.core.price.*;
import ua.forge.core.search.SearchService;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

/**
 * Deterministic proposal by bounded depth-first search (PRD "Offline budget flow", journey 1).
 * <p>
 * Categories are filled in assembly order. At each step the candidates that introduce no conflict are ordered
 * compatibility-first (worst rule status involving the candidate: PASS &lt; WARNING &lt; UNKNOWN), then by documented
 * purpose attributes, then by id. If a later required category ends up empty, the search backtracks and tries the
 * next candidate of an earlier category, so a complete compatible build is found whenever one exists within the
 * search bounds. With known prices a candidate is skipped only when its known price plus the cheapest known price
 * reserved for each remaining category exceeds the budget; unpriced candidates are never excluded by budget.
 * <p>
 * <b>Budget-aware ranking</b> (only when a budget is given; without one nothing changes): a first search uses
 * <i>priced candidates only</i>, so a build that can be fully priced is found whenever one exists within the budget and
 * the search bounds, and the result can be FITS. Only when that search finds no complete build does a second search allow
 * unpriced candidates, ranked after the priced ones, so unpriced parts are used only where the category (or the budget)
 * leaves no priced alternative. The result is then UNKNOWN with the unpriced lines listed; nothing is hidden.
 */
public final class CompatibleFirstStrategy implements RecommendationStrategy {
    /**
     * Assembly order. The case is chosen before GPU and cooler because it bounds their dimensions; the PSU is last
     * because it depends on total draw.
     */
    static final List<ComponentCategory> ORDER = List.of(ComponentCategory.CPU, ComponentCategory.MOTHERBOARD,
            ComponentCategory.MEMORY, ComponentCategory.STORAGE, ComponentCategory.CASE, ComponentCategory.GPU,
            ComponentCategory.COOLER, ComponentCategory.PSU);
    static final int MAX_ALTERNATIVES = 5;
    /** Upper bound of candidate placements tried in one search; keeps worst-case latency bounded. */
    static final int MAX_STEPS = 4000;

    private final CatalogRepository catalog;
    private final CompatibilityEngine engine;
    private final SearchService search;
    private final java.time.Clock clock;

    public CompatibleFirstStrategy(CatalogRepository catalog, CompatibilityEngine engine) {
        this(catalog, engine, java.time.Clock.systemUTC());
    }

    public CompatibleFirstStrategy(CatalogRepository catalog, CompatibilityEngine engine, java.time.Clock clock) {
        this.clock = clock;
        this.catalog = catalog;
        this.engine = engine;
        this.search = new SearchService(catalog, engine);
    }

    @Override
    public RecommendationResult recommend(RecommendationRequest request, PriceBook prices) {
        PriceResolver resolver = new PriceResolver(prices, clock);
        boolean budgetMode = request.budgetUah() != null;
        PCBuild start = PCBuild.create("recommendation", "Рекомендація", Instant.EPOCH);
        Search s = search(request, resolver, start);
        boolean complete = s.best != null;
        PCBuild proposal = complete ? s.best : s.deepest;

        List<String> notes = new ArrayList<>(s.notesFor(proposal, complete));
        CompatibilityReport report = engine.check(ResolvedBuild.resolve(proposal, catalog));
        BudgetEvaluation budget = null;
        boolean budgetVerified = false;
        if (request.budgetUah() != null) {
            budget = new BudgetEvaluator(prices, clock).evaluate(proposal, request.budgetUah());
            if (budget.status() == BudgetStatus.FITS && !report.complete()) {
                budget = withStatus(budget, BudgetStatus.UNKNOWN); // never FITS for a build that cannot be completed
            }
            budgetVerified = budget.pricesAvailable() && budget.unpricedLineCount() == 0;
        } else {
            budgetVerified = proposal.getEntries().stream()
                    .allMatch(e -> resolver.resolve(e.componentId(), null).isPresent()) && !proposal.isEmpty();
        }
        if (request.budgetUah() != null && !budgetVerified) {
            if (budget != null && budget.pricesAvailable()) {
                notes.add("Бюджет перевірено лише частково: для частини компонентів немає цін.");
            } else if (!s.catalogHasPrices()) {
                notes.add("Бюджет не перевірено — немає даних про ціни. Введіть ціни вручну або підключіться до сервера.");
            } else if (!proposal.isEmpty()) {
                notes.add("Бюджет не перевірено: для запропонованих компонентів немає цін.");
            }
        }
        if (budgetMode) {
            notes.addAll(s.pricingHints(proposal));
        }
        return new RecommendationResult(request.purpose(), proposal.getEntries(), s.candidatesOf(proposal), report,
                budget, budgetVerified, new ArrayList<>(s.unpricedKept), notes);
    }

    /**
     * Search tiers, in order: with a budget first priced candidates only, then everything; without a budget just
     * everything. Inside a tier, when the GAMING/WORKSTATION ranking (which ignores "no cooler / no GPU yet") finds no
     * complete build and never even reached the last step, the tier is retried with those verdicts kept: ignoring them
     * can push the only workable choice (e.g. the one CPU with a boxed cooler when no cooler fits the case) beyond the
     * alternative cap. A failure at the last step (PSU) cannot be fixed that way, so it is not retried.
     */
    private Search search(RecommendationRequest request, PriceResolver resolver, PCBuild start) {
        boolean[] tiers = request.budgetUah() != null ? new boolean[]{true, false} : new boolean[]{false};
        Search last = null;
        for (boolean pricedOnly : tiers) {
            last = new Search(request, resolver, pricedOnly, false);
            if (last.fill(0, start, BigDecimal.ZERO)) {
                return last;
            }
            if (request.purpose() != Purpose.BALANCED && !last.reachedLastStep) {
                Search retry = new Search(request, resolver, pricedOnly, true);
                if (retry.fill(0, start, BigDecimal.ZERO)) {
                    return retry;
                }
            }
        }
        return last;
    }

    private static BudgetEvaluation withStatus(BudgetEvaluation b, BudgetStatus status) {
        return new BudgetEvaluation(b.budgetUah(), status, b.knownTotalUah(), b.unpricedLineCount(),
                b.unpricedComponentIds(), b.pricesAvailable(), b.provenance(), b.lines());
    }

    /** State of one search. */
    private final class Search {
        final RecommendationRequest request;
        final PriceResolver resolver;
        final Map<ComponentCategory, BigDecimal> reserve = new EnumMap<>(ComponentCategory.class);
        final Map<ComponentCategory, List<String>> candidatesAtChoice = new EnumMap<>(ComponentCategory.class);
        final Map<ComponentCategory, String> failure = new EnumMap<>(ComponentCategory.class);
        final Set<String> unpricedKept = new TreeSet<>();
        /** Budget mode, pass 1: candidates without a known price are not considered at all. */
        final boolean pricedOnly;
        /** Rank by every verdict, including those a later step would resolve. */
        final boolean keepPendingVerdicts;
        PCBuild best;
        PCBuild deepest;
        /** Some partial build got as far as the last category of {@link #ORDER}. */
        boolean reachedLastStep;
        int deepestCount = -1;
        int steps;
        boolean limitReached;

        Search(RecommendationRequest request, PriceResolver resolver, boolean pricedOnly, boolean keepPendingVerdicts) {
            this.keepPendingVerdicts = keepPendingVerdicts;
            this.request = request;
            this.resolver = resolver;
            this.pricedOnly = pricedOnly;
            for (ComponentCategory category : ORDER) {
                reserve.put(category, cheapestKnownOrZero(category));
            }
        }

        /** Depth-first fill from {@code index}; true when every required category is filled. */
        boolean fill(int index, PCBuild build, BigDecimal spent) {
            reachedLastStep |= index == ORDER.size() - 1;
            if (build.getEntries().size() > deepestCount) {
                deepest = build.copy();
                deepestCount = build.getEntries().size();
            }
            if (index == ORDER.size()) {
                best = build.copy();
                return true;
            }
            ComponentCategory category = ORDER.get(index);
            if (!needed(category, request.purpose(), build)) {
                return fill(index + 1, build, spent);
            }
            List<Component> ranked = ranked(category, build);
            if (ranked.isEmpty()) {
                failure.putIfAbsent(category, catalog.findByCategory(category).isEmpty() ? "empty" : "incompatible");
                return false;
            }
            // Budget filter first, so the reported alternatives are exactly the candidates that were affordable.
            List<Component> viable = new ArrayList<>();
            Map<String, BigDecimal> afterPrice = new HashMap<>();
            Map<String, PCBuild> nextBuild = new HashMap<>();
            for (Component candidate : ranked) {
                Optional<ResolvedPrice> price = resolver.resolve(candidate.getId(), null);
                if (price.isEmpty() && pricedOnly) {
                    failure.putIfAbsent(category, "unpriced");
                    continue;
                }
                if (price.isEmpty() && request.budgetUah() != null) {
                    unpricedKept.add(candidate.getId());
                }
                BigDecimal after = price.map(p -> spent.add(p.unitPriceUah())).orElse(spent);
                PCBuild next = build.copy();
                next.add(candidate, 1, Instant.EPOCH);
                if (request.budgetUah() != null && price.isPresent()
                        && after.add(laterReserve(index, next)).compareTo(request.budgetUah()) > 0) {
                    failure.putIfAbsent(category, "budget");
                    continue;
                }
                viable.add(candidate);
                afterPrice.put(candidate.getId(), after);
                nextBuild.put(candidate.getId(), next);
            }
            if (!viable.isEmpty()) {
                candidatesAtChoice.put(category, viable.stream().limit(MAX_ALTERNATIVES).map(Component::getId).toList());
            }
            int tried = 0;
            for (Component candidate : viable) {
                if (tried == MAX_ALTERNATIVES || steps >= MAX_STEPS) {
                    limitReached = true; // untried candidates remain
                    break;
                }
                int stepsBefore = steps;
                steps++;
                if (fill(index + 1, nextBuild.get(candidate.getId()), afterPrice.get(candidate.getId()))) {
                    return true;
                }
                // A candidate whose subtree failed without any further placement (e.g. a CPU with no compatible
                // board) is a cheap dead end and does not use up one of the MAX_ALTERNATIVES slots.
                if (steps > stepsBefore + 1) {
                    tried++;
                }
            }
            failure.putIfAbsent(category, "after-choices");
            return false;
        }

        /** Candidates introducing no conflict, compatibility-first, then purpose attributes, then id. */
        List<Component> ranked(ComponentCategory category, PCBuild build) {
            Map<String, Integer> severity = new HashMap<>();
            List<Component> ok = new ArrayList<>();
            for (Component c : catalog.findByCategory(category)) {
                if (search.causesConflict(build, c)) {
                    continue;
                }
                if (category == ComponentCategory.PSU && !powerPasses(build, c)) {
                    continue;
                }
                severity.put(c.getId(), worstStatusInvolving(build, c));
                ok.add(c);
            }
            // With a budget, parts with a known price come first (they can make the result FITS/OVER); unpriced parts
            // follow and are only reached when no priced alternative works. Without a budget the order is unchanged.
            boolean budgetMode = request.budgetUah() != null;
            Comparator<Component> order = Comparator.<Component>comparingInt(c ->
                            budgetMode && resolver.resolve(c.getId(), null).isEmpty() ? 1 : 0)
                    .thenComparingInt(c -> severity.get(c.getId()))
                    .thenComparing(PurposeRanking.forCategory(category, request.purpose()));
            ok.sort(order);
            return ok;
        }

        /**
         * True for a "not finished yet" verdict that a later step resolves: no cooler chosen yet (the cooler step
         * follows) or no graphics card yet (the GPU step follows). For GAMING and WORKSTATION such a verdict must not
         * rank candidates, otherwise a CPU with a boxed cooler beats every other CPU regardless of the purpose.
         * BALANCED keeps these verdicts: preferring integrated graphics and a bundled cooler is what "balanced" means.
         */
        private boolean pendingLaterChoice(String ruleId, PCBuild whatIf, Component candidate) {
            if (keepPendingVerdicts || request.purpose() == Purpose.BALANCED) {
                return false;
            }
            return ruleId.equals(CoolerRule.ID) && candidate.category() != ComponentCategory.COOLER
                    && whatIf.entriesOf(ComponentCategory.COOLER).isEmpty()
                    || ruleId.equals(DisplayOutputRule.ID) && candidate.category() != ComponentCategory.GPU
                    && whatIf.entriesOf(ComponentCategory.GPU).isEmpty();
        }

        int worstStatusInvolving(PCBuild build, Component candidate) {
            PCBuild whatIf = build.copy();
            whatIf.add(candidate, 1, Instant.EPOCH);
            // "Nothing to check" and PASS rank the same, so ignoring a pending verdict does not itself promote a part.
            int worst = CompatibilityStatus.PASS.severity();
            for (RuleResult r : engine.check(ResolvedBuild.resolve(whatIf, catalog)).results()) {
                if (r.affectedIds().contains(candidate.getId()) && !pendingLaterChoice(r.ruleId(), whatIf, candidate)) {
                    worst = Math.max(worst, r.status().severity());
                }
            }
            return worst;
        }

        /** Cheapest known prices of the categories after {@code index} that the build will actually need. */
        BigDecimal laterReserve(int index, PCBuild next) {
            BigDecimal sum = BigDecimal.ZERO;
            for (int i = index + 1; i < ORDER.size(); i++) {
                ComponentCategory later = ORDER.get(i);
                if (needed(later, request.purpose(), next)) {
                    sum = sum.add(reserve.get(later));
                }
            }
            return sum;
        }

        boolean catalogHasPrices() {
            return ORDER.stream().flatMap(c -> catalog.findByCategory(c).stream())
                    .anyMatch(c -> resolver.resolve(c.getId(), null).isPresent());
        }

        BigDecimal cheapestKnownOrZero(ComponentCategory category) {
            BigDecimal min = null;
            for (Component c : catalog.findByCategory(category)) {
                Optional<ResolvedPrice> p = resolver.resolve(c.getId(), null);
                if (p.isEmpty()) {
                    if (pricedOnly) {
                        continue; // never chosen in this pass
                    }
                    return BigDecimal.ZERO; // an unpriced candidate might be chosen: reserve nothing
                }
                min = min == null || p.get().unitPriceUah().compareTo(min) < 0 ? p.get().unitPriceUah() : min;
            }
            return min == null ? BigDecimal.ZERO : min;
        }

        /**
         * Hints for the unpriced parts of a budget proposal: a category in which the catalog has no priced part at all
         * cannot be priced by choosing differently, so the user is told to enter a price manually or import a file.
         */
        List<String> pricingHints(PCBuild proposal) {
            List<String> hints = new ArrayList<>();
            for (BuildEntry e : proposal.getEntries()) {
                if (resolver.resolve(e.componentId(), null).isPresent()) {
                    continue;
                }
                boolean anyPricedInCategory = catalog.findByCategory(e.category()).stream()
                        .anyMatch(c -> resolver.resolve(c.getId(), null).isPresent());
                if (!anyPricedInCategory && catalogHasPrices()) {
                    hints.add("У каталозі немає жодного компонента категорії «" + e.category().displayNameUk()
                            + "» з відомою ціною: введіть ціну вручну або імпортуйте файл цін, щоб перевірити бюджет.");
                }
            }
            return hints;
        }

        Map<ComponentCategory, List<String>> candidatesOf(PCBuild proposal) {
            Map<ComponentCategory, List<String>> result = new EnumMap<>(ComponentCategory.class);
            for (BuildEntry e : proposal.getEntries()) {
                List<String> list = candidatesAtChoice.getOrDefault(e.category(), List.of(e.componentId()));
                List<String> ordered = new ArrayList<>(List.of(e.componentId()));
                list.stream().filter(id -> !id.equals(e.componentId())).forEach(ordered::add);
                result.put(e.category(), ordered);
            }
            return result;
        }

        List<String> notesFor(PCBuild proposal, boolean complete) {
            List<String> notes = new ArrayList<>();
            Optional<Processor> cpu = ResolvedBuild.resolve(proposal, catalog).cpu();
            if (request.purpose() == Purpose.BALANCED && proposal.entriesOf(ComponentCategory.GPU).isEmpty()
                    && cpu.map(Processor::getIntegratedGraphics).orElse(null) == Boolean.TRUE) {
                notes.add("Збалансована збірка використовує вбудовану графіку процесора; відеокарту можна додати пізніше.");
            }
            if (complete) {
                return notes;
            }
            for (ComponentCategory category : ORDER) {
                if (!proposal.entriesOf(category).isEmpty() || !needed(category, request.purpose(), proposal)) {
                    continue;
                }
                String name = category.displayNameUk();
                String reason = failure.getOrDefault(category, "after-choices");
                notes.add(switch (reason) {
                    case "empty" -> "У каталозі немає компонентів категорії «" + name + "».";
                    case "budget" -> "Не знайдено «" + name + "», що вкладається в бюджет за відомими цінами разом з іншими компонентами.";
                    default -> "Не вдалося підібрати «" + name + "», сумісну з іншими компонентами, серед перевірених варіантів.";
                });
            }
            boolean emptyRequired = failure.containsValue("empty");
            if (limitReached && !emptyRequired) {
                notes.add("Пошук обмежено (до " + MAX_ALTERNATIVES + " варіантів на категорію, " + MAX_STEPS
                        + " кроків); повна збірка може існувати серед неперевірених варіантів.");
            }
            return notes;
        }
    }

    /**
     * GPU: always for gaming/workstation; for balanced only when the chosen CPU does not have known integrated
     * graphics. Cooler: skipped only when the chosen CPU is known to ship with a box cooler.
     */
    private boolean needed(ComponentCategory category, Purpose purpose, PCBuild build) {
        Optional<Processor> cpu = ResolvedBuild.resolve(build, catalog).cpu();
        return switch (category) {
            case GPU -> purpose != Purpose.BALANCED
                    || cpu.map(Processor::getIntegratedGraphics).orElse(null) != Boolean.TRUE;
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
