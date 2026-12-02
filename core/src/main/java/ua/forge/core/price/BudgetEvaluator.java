package ua.forge.core.price;

import ua.forge.core.domain.BuildEntry;
import ua.forge.core.domain.PCBuild;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/** Evaluates a build against a UAH budget using only known prices (PRD v1.1 "Offline budget flow"). */
public final class BudgetEvaluator {
    private final PriceResolver resolver;

    public BudgetEvaluator(PriceBook book) {
        this(book, java.time.Clock.systemUTC());
    }

    public BudgetEvaluator(PriceBook book, java.time.Clock clock) {
        this.resolver = new PriceResolver(book, clock);
    }

    public Optional<ResolvedPrice> unitPrice(PCBuild build, String componentId) {
        return resolver.resolve(componentId, build.getManualPrices().get(componentId));
    }

    public BudgetEvaluation evaluate(PCBuild build, BigDecimal budgetUah) {
        BigDecimal budget = Money.uah(budgetUah, "budgetUah");
        List<BudgetLine> lines = new ArrayList<>();
        List<String> unpriced = new ArrayList<>();
        BigDecimal total = BigDecimal.ZERO.setScale(2);
        int priced = 0;
        boolean stale = false;
        boolean manual = false;
        boolean local = false;
        boolean outdated = false;
        Instant oldestLocal = null;
        Instant oldestStale = null;
        Instant earliestManual = null;
        for (BuildEntry entry : build.getEntries()) {
            Optional<ResolvedPrice> price = unitPrice(build, entry.componentId());
            if (price.isEmpty()) {
                unpriced.add(entry.componentId());
                lines.add(new BudgetLine(entry.componentId(), entry.category(), entry.quantity(), null, null));
                continue;
            }
            ResolvedPrice p = price.get();
            BigDecimal lineTotal = p.unitPriceUah().multiply(BigDecimal.valueOf(entry.quantity()));
            total = total.add(lineTotal);
            priced++;
            switch (p.source()) {
                case STALE -> {
                    stale = true;
                    oldestStale = oldestStale == null || p.asOf().isBefore(oldestStale) ? p.asOf() : oldestStale;
                }
                case LOCAL -> {
                    local = true;
                    outdated |= p.possiblyOutdated();
                    oldestLocal = oldestLocal == null || p.asOf().isBefore(oldestLocal) ? p.asOf() : oldestLocal;
                }
                case MANUAL -> {
                    manual = true;
                    earliestManual = earliestManual == null || p.asOf().isBefore(earliestManual) ? p.asOf() : earliestManual;
                }
                case LIVE -> {
                    // strongest source, no qualifier
                }
            }
            lines.add(new BudgetLine(entry.componentId(), entry.category(), entry.quantity(), p, lineTotal));
        }
        BudgetStatus status;
        if (lines.isEmpty()) {
            status = BudgetStatus.UNKNOWN; // nothing selected: no claim either way
        } else if (total.compareTo(budget) > 0) {
            status = BudgetStatus.OVER;
        } else if (!unpriced.isEmpty()) {
            status = BudgetStatus.UNKNOWN;
        } else {
            status = BudgetStatus.FITS;
        }
        boolean anyPrice = priced > 0;
        BudgetProvenance provenance = new BudgetProvenance(anyPrice && !stale && !manual && !local, local, oldestLocal, outdated,
                stale, oldestStale, manual, earliestManual);
        return new BudgetEvaluation(budget, status, anyPrice ? total : null, unpriced.size(), unpriced, anyPrice,
                provenance, lines);
    }
}
