package ua.forge.core.recommendation;

import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.domain.BuildEntry;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.price.BudgetEvaluation;

import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * A proposed build plus the ranked compatible alternatives per category, so the beginner can choose.
 *
 * @param entries          proposed build entries (not saved)
 * @param candidates       per category: compatible candidate ids in rank order (first = proposed)
 * @param budget           present whenever a budget was given (status UNKNOWN and no total when nothing is priced)
 * @param budgetVerified   true only when every proposed part has a known price
 * @param unpricedCandidateIds candidates kept despite a budget because their price is unknown
 * @param notes            Ukrainian explanations (missing data, no feasible candidate, …)
 */
public record RecommendationResult(Purpose purpose, List<BuildEntry> entries,
                                   Map<ComponentCategory, List<String>> candidates, CompatibilityReport compatibility,
                                   BudgetEvaluation budget, boolean budgetVerified, List<String> unpricedCandidateIds,
                                   List<String> notes) {
    public RecommendationResult {
        entries = List.copyOf(entries);
        Map<ComponentCategory, List<String>> ordered = new EnumMap<>(ComponentCategory.class);
        candidates.forEach((k, v) -> ordered.put(k, List.copyOf(v)));
        candidates = Collections.unmodifiableMap(ordered); // stable JSON key order
        unpricedCandidateIds = List.copyOf(unpricedCandidateIds);
        notes = List.copyOf(notes);
    }
}
