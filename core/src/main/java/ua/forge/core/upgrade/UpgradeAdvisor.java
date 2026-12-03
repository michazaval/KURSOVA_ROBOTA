package ua.forge.core.upgrade;

import ua.forge.core.catalog.CatalogRepository;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.compatibility.PowerRule;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.compatibility.RuleResult;
import ua.forge.core.domain.*;
import ua.forge.core.price.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Upgrade suggestions (PRD FR14): up to {@value #MAX_PROPOSALS} single-component replacements, ranked by a transparent
 * value rule over catalog attributes and known prices.
 * <ul>
 *   <li>A replacement is better when no compared attribute (see {@link UpgradeMetric}) gets worse or becomes unknown and
 *       at least one gets higher; a storage interface must not get slower; a graphics card is compared only with cards
 *       on the same chip, because video memory says nothing about the performance of a different one. This compares
 *       specifications, not measured performance.</li>
 *   <li>Value = average relative gain of the compared attributes per 1000 UAH of the replacement's price.</li>
 *   <li>Every proposal is revalidated by the compatibility engine: no rule may get worse than in the current build and
 *       the replacement may not take part in any conflict. While the power supply is not confirmed sufficient (power
 *       warning, unknown or conflict), a replacement must either make it confirmed or be known not to raise the
 *       estimated draw. Warnings and unknowns that remain are quoted.</li>
 *   <li>Parts without a known price are never proposed; their number is reported.</li>
 *   <li>At most one proposal per category (the best value), so the list offers real alternatives.</li>
 * </ul>
 */
public final class UpgradeAdvisor {
    public static final int MAX_PROPOSALS = 3;
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal THOUSAND = BigDecimal.valueOf(1000);

    private final CatalogRepository catalog;
    private final CompatibilityEngine engine;
    private final Clock clock;

    public UpgradeAdvisor(CatalogRepository catalog, CompatibilityEngine engine, Clock clock) {
        this.catalog = catalog;
        this.engine = engine;
        this.clock = clock;
    }

    /** @param extraBudgetUah optional limit for the price of one replacement */
    public UpgradeResult suggest(PCBuild build, PriceBook prices, BigDecimal extraBudgetUah) {
        BigDecimal limit = extraBudgetUah == null ? null : Money.uah(extraBudgetUah, "extraBudgetUah");
        List<String> notes = new ArrayList<>();
        if (build.isEmpty()) {
            notes.add("Збірка порожня — спершу додайте компоненти.");
            return new UpgradeResult(build.getId(), build.getRevision(), limit, List.of(), 0, notes);
        }
        PriceResolver resolver = new PriceResolver(prices, clock);
        CompatibilityReport current = engine.check(ResolvedBuild.resolve(build, catalog));
        Map<String, CompatibilityStatus> before = statuses(current);
        CompatibilityStatus power = before.getOrDefault(PowerRule.ID, CompatibilityStatus.NOT_APPLICABLE);
        boolean powerUnconfirmed = power.severity() >= CompatibilityStatus.WARNING.severity();
        boolean powerProblem = powerUnconfirmed && power != CompatibilityStatus.UNKNOWN;
        if (current.hasConflict()) {
            notes.add("У збірці є конфлікти сумісності: спершу виправте їх, покращення пропонуються лише без нових проблем.");
        }

        Map<ComponentCategory, UpgradeProposal> bestByCategory = new EnumMap<>(ComponentCategory.class);
        Set<String> unpriced = new TreeSet<>();
        int overBudget = 0;
        Set<ComponentCategory> notComparable = EnumSet.noneOf(ComponentCategory.class);
        for (BuildEntry entry : build.getEntries()) {
            Optional<Component> owned = catalog.findById(entry.componentId());
            List<UpgradeMetric> metrics = UpgradeMetric.forCategory(entry.category());
            if (owned.isEmpty() || metrics.isEmpty() || (entry.category() == ComponentCategory.PSU && !powerProblem)) {
                continue;
            }
            Component old = owned.get();
            if (metrics.stream().noneMatch(m -> m.value().apply(old) != null)) {
                notComparable.add(entry.category());
                continue;
            }
            for (Component candidate : catalog.findByCategory(entry.category())) {
                if (build.findEntry(candidate.getId()).isPresent()) {
                    continue;
                }
                List<AttributeGain> gains = gains(metrics, old, candidate);
                if (gains == null) {
                    continue; // not better in specifications
                }
                CompatibilityReport after = replaced(build, entry, candidate);
                if (after == null || !noRuleGetsWorse(before, after) || takesPartInConflict(after, candidate)
                        || (powerUnconfirmed && statuses(after).get(PowerRule.ID) != CompatibilityStatus.PASS
                                && mayDrawMore(old, candidate))
                        // a power supply is offered only as a fix, so a bigger one that leaves the problem is not enough
                        || (entry.category() == ComponentCategory.PSU
                                && statuses(after).get(PowerRule.ID).severity() >= power.severity())) {
                    continue;
                }
                Optional<ResolvedPrice> price = resolver.resolve(candidate.getId(), null);
                if (price.isEmpty()) {
                    unpriced.add(candidate.getId());
                    continue;
                }
                BigDecimal cost = price.get().unitPriceUah().multiply(BigDecimal.valueOf(entry.quantity()));
                if (limit != null && cost.compareTo(limit) > 0) {
                    overBudget++;
                    continue;
                }
                UpgradeProposal proposal = proposal(old, candidate, entry, price.get(), cost, gains, after);
                bestByCategory.merge(entry.category(), proposal, (a, b) -> ranking().compare(a, b) <= 0 ? a : b);
            }
        }

        List<UpgradeProposal> proposals = bestByCategory.values().stream().sorted(ranking()).limit(MAX_PROPOSALS).toList();
        for (ComponentCategory category : notComparable) {
            notes.add("Для «" + category.displayNameUk() + "» у поточного компонента немає характеристик для порівняння.");
        }
        if (!unpriced.isEmpty()) {
            notes.add("Пропущено кращих сумісних компонентів без відомої ціни: " + unpriced.size()
                    + ". Додайте ціни (CSV), щоб врахувати їх.");
        }
        if (proposals.isEmpty()) {
            notes.add(overBudget > 0 ? "Жодне покращення не вкладається у вказану суму за відомими цінами."
                    : "Не знайдено сумісного покращення за відомими цінами.");
        } else {
            notes.add("Приріст рахується за характеристиками каталогу; це не вимірювання продуктивності.");
        }
        return new UpgradeResult(build.getId(), build.getRevision(), limit, proposals, unpriced.size(), notes);
    }

    private static Comparator<UpgradeProposal> ranking() {
        return Comparator.comparing(UpgradeProposal::gainPerThousandUah).reversed()
                .thenComparing(UpgradeProposal::costUah)
                .thenComparing(UpgradeProposal::replacementComponentId);
    }

    /** Gains of the compared attributes, or null when the candidate is not better. */
    private static List<AttributeGain> gains(List<UpgradeMetric> metrics, Component old, Component candidate) {
        if (old instanceof Storage a && candidate instanceof Storage b && interfaceRank(b) < interfaceRank(a)) {
            return null;
        }
        if (old instanceof GraphicsCard a && candidate instanceof GraphicsCard b
                && (a.getGpuChip() == null || !a.getGpuChip().equalsIgnoreCase(b.getGpuChip()))) {
            return null;
        }
        List<AttributeGain> gains = new ArrayList<>();
        boolean better = false;
        for (UpgradeMetric metric : metrics) {
            BigDecimal from = metric.value().apply(old);
            if (from == null) {
                continue; // nothing to compare against
            }
            BigDecimal to = metric.value().apply(candidate);
            if (to == null || to.compareTo(from) < 0) {
                return null; // worse, or would become unknown
            }
            better |= to.compareTo(from) > 0;
            BigDecimal percent = to.subtract(from).multiply(HUNDRED).divide(from, 1, RoundingMode.HALF_UP);
            gains.add(new AttributeGain(metric.attribute(), metric.labelUk(), from, to, percent));
        }
        return better ? gains : null;
    }

    /**
     * True unless both estimates are known and the candidate's is not higher. A rule status alone does not show that
     * an already tight power budget got tighter.
     */
    private static boolean mayDrawMore(Component old, Component candidate) {
        OptionalInt from = old.estimatedPowerDrawW();
        OptionalInt to = candidate.estimatedPowerDrawW();
        return from.isEmpty() || to.isEmpty() || to.getAsInt() > from.getAsInt();
    }

    private static int interfaceRank(Storage storage) {
        StorageInterface type = storage.getStorageInterface();
        if (type == null) {
            return -1;
        }
        return switch (type) {
            case SATA_35 -> 0;
            case SATA_25, SATA_M2 -> 1;
            case NVME_M2 -> 2;
        };
    }

    /** Report of the build with {@code entry} replaced, or null when the replacement does not fit the slot limits. */
    private CompatibilityReport replaced(PCBuild build, BuildEntry entry, Component candidate) {
        PCBuild whatIf = build.copy();
        whatIf.remove(entry.componentId(), Instant.EPOCH);
        try {
            whatIf.add(candidate, entry.quantity(), Instant.EPOCH);
        } catch (ValidationException slotLimit) {
            return null;
        }
        return engine.check(ResolvedBuild.resolve(whatIf, catalog));
    }

    private static Map<String, CompatibilityStatus> statuses(CompatibilityReport report) {
        Map<String, CompatibilityStatus> map = new HashMap<>();
        for (RuleResult r : report.results()) {
            map.merge(r.ruleId(), r.status(), CompatibilityStatus::worst);
        }
        return map;
    }

    private static boolean takesPartInConflict(CompatibilityReport report, Component candidate) {
        return report.results().stream().anyMatch(r -> r.status() == CompatibilityStatus.CONFLICT
                && r.affectedIds().contains(candidate.getId()));
    }

    /** No rule may end up worse than before; "nothing to check" counts like PASS. */
    private static boolean noRuleGetsWorse(Map<String, CompatibilityStatus> before, CompatibilityReport after) {
        for (Map.Entry<String, CompatibilityStatus> now : statuses(after).entrySet()) {
            int allowed = Math.max(before.getOrDefault(now.getKey(), CompatibilityStatus.PASS).severity(),
                    CompatibilityStatus.PASS.severity());
            if (now.getValue().severity() > allowed) {
                return false;
            }
        }
        return true;
    }

    private static UpgradeProposal proposal(Component old, Component candidate, BuildEntry entry, ResolvedPrice price,
                                            BigDecimal cost, List<AttributeGain> gains, CompatibilityReport after) {
        BigDecimal sum = gains.stream().map(AttributeGain::percent).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal gain = sum.divide(BigDecimal.valueOf(gains.size()), 1, RoundingMode.HALF_UP);
        BigDecimal perThousand = gain.multiply(THOUSAND).divide(cost, 2, RoundingMode.HALF_UP);
        StringBuilder text = new StringBuilder("Замінити «").append(old.getName()).append("» на «")
                .append(candidate.getName()).append("»");
        if (entry.quantity() > 1) {
            text.append(" (").append(entry.quantity()).append(" шт.)");
        }
        text.append(": ");
        text.append(String.join(", ", gains.stream().filter(g -> g.percent().signum() > 0)
                .map(g -> g.labelUk() + " " + g.from().toPlainString() + " → " + g.to().toPlainString()
                        + " (+" + g.percent().toPlainString() + " %)").toList()));
        String date = LocalDate.ofInstant(price.asOf(), ZoneOffset.UTC).toString();
        text.append(". Вартість ").append(cost.toPlainString()).append(" грн")
                .append(price.source() == PriceSource.MANUAL ? " (введено вручну " : " (ціна станом на ").append(date).append(')');
        if (price.possiblyOutdated()) {
            text.append(", може бути неактуальною");
        }
        text.append(". Середній приріст характеристик +").append(gain.toPlainString()).append(" %, тобто ")
                .append(perThousand.toPlainString()).append(" % на 1000 грн.");
        after.results().stream()
                .filter(r -> (r.status() == CompatibilityStatus.WARNING || r.status() == CompatibilityStatus.UNKNOWN)
                        && r.affectedIds().contains(candidate.getId()))
                .forEach(r -> text.append(" Увага: ").append(r.message()));
        return new UpgradeProposal(old.getId(), candidate.getId(), entry.category(), entry.quantity(), price, cost, gains,
                gain, perThousand, after, text.toString());
    }
}
