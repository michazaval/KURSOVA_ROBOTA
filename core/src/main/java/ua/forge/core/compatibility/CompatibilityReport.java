package ua.forge.core.compatibility;

import ua.forge.core.domain.ComponentCategory;

import java.util.List;

/**
 * Aggregated result. {@code overall} is the most severe rule outcome; {@code complete} tells whether all
 * categories required for a bootable PC are present. An incomplete build is never reported as verified.
 */
public record CompatibilityReport(CompatibilityStatus overall, boolean complete,
                                  List<ComponentCategory> missingCategories, List<RuleResult> results) {
    public CompatibilityReport {
        missingCategories = List.copyOf(missingCategories);
        results = List.copyOf(results);
    }

    public boolean hasConflict() {
        return overall == CompatibilityStatus.CONFLICT;
    }
}
