package ua.forge.core.upgrade;

import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.price.ResolvedPrice;

import java.math.BigDecimal;
import java.util.List;

/**
 * Replacement of one build entry.
 *
 * @param quantity           units replaced (and bought)
 * @param price              known unit price of the replacement with its source and date
 * @param costUah            unit price x quantity; resale of the old part is never assumed
 * @param gainPercent        average relative change of the compared catalog attributes, one decimal
 * @param gainPerThousandUah gainPercent per 1000 UAH of cost, two decimals; the ranking key
 * @param compatibility      report of the build with the replacement applied
 */
public record UpgradeProposal(String currentComponentId, String replacementComponentId, ComponentCategory category,
                              int quantity, ResolvedPrice price, BigDecimal costUah, List<AttributeGain> gains,
                              BigDecimal gainPercent, BigDecimal gainPerThousandUah, CompatibilityReport compatibility,
                              String explanationUk) {
    public UpgradeProposal {
        gains = List.copyOf(gains);
    }
}
