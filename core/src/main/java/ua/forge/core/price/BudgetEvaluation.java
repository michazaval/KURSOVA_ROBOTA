package ua.forge.core.price;

import java.math.BigDecimal;
import java.util.List;

/**
 * Java-computed budget fit (PRD FR09).
 *
 * @param knownTotalUah      sum of priced line totals; null when no line has a price (never shown as a price)
 * @param unpricedLineCount  number of line items without any price
 * @param pricesAvailable    false when no line has a price ("budget not verified — no prices available")
 */
public record BudgetEvaluation(BigDecimal budgetUah, BudgetStatus status, BigDecimal knownTotalUah,
                               int unpricedLineCount, List<String> unpricedComponentIds, boolean pricesAvailable,
                               BudgetProvenance provenance, List<BudgetLine> lines) {
    public BudgetEvaluation {
        unpricedComponentIds = List.copyOf(unpricedComponentIds);
        lines = List.copyOf(lines);
    }
}
