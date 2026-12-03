package ua.forge.core.upgrade;

import java.math.BigDecimal;
import java.util.List;

/**
 * @param buildRevision    revision the proposals were computed for; send it as {@code expectedRevision} when applying one
 * @param extraBudgetUah   spending limit for one replacement, or null
 * @param unpricedSkipped  compatible better parts left out only because their price is unknown
 * @param notes            Ukrainian explanations, including why nothing was found
 */
public record UpgradeResult(String buildId, long buildRevision, BigDecimal extraBudgetUah, List<UpgradeProposal> proposals,
                            int unpricedSkipped, List<String> notes) {
    public UpgradeResult {
        proposals = List.copyOf(proposals);
        notes = List.copyOf(notes);
    }
}
