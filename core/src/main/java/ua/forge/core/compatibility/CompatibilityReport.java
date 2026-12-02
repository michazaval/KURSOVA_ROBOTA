package ua.forge.core.compatibility;

import com.fasterxml.jackson.annotation.JsonProperty;
import ua.forge.core.domain.ComponentCategory;

import java.util.List;

/**
 * Aggregated result. {@code overall} is the most severe rule outcome over the parts present. A build may be shown
 * as compatible only when {@code overall == PASS && complete}; {@code overall == PASS} with {@code complete == false}
 * means "no problems among the chosen parts", not a working PC. {@code unverifiedComponentIds} lists parts whose
 * specifications are not source-verified, so the UI can qualify the verdict. {@code estimatedPowerDrawW} is the sum of
 * per-part estimates (W), or null when any part's draw is unknown; see the power rule evidence for its basis.
 */
public record CompatibilityReport(CompatibilityStatus overall, boolean complete,
                                  List<ComponentCategory> missingCategories, List<RuleResult> results,
                                  List<String> unverifiedComponentIds, Integer estimatedPowerDrawW) {
    public CompatibilityReport {
        missingCategories = List.copyOf(missingCategories);
        results = List.copyOf(results);
        unverifiedComponentIds = List.copyOf(unverifiedComponentIds);
    }

    /** True only for a complete build without warnings, conflicts or unknowns. Serialized for the UI. */
    @JsonProperty("verifiedCompatible")
    public boolean verifiedCompatible() {
        return overall == CompatibilityStatus.PASS && complete;
    }

    public boolean hasConflict() {
        return overall == CompatibilityStatus.CONFLICT;
    }
}
