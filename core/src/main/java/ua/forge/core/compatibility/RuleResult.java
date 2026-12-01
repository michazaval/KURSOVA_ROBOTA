package ua.forge.core.compatibility;

import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Deterministic, explainable result of one rule.
 *
 * @param ruleId      stable machine id, e.g. {@code socket}
 * @param status      outcome
 * @param message     Ukrainian explanation for the user
 * @param affectedIds component ids involved
 * @param evidence    compared facts, e.g. {@code cpu.socket=AM5}
 */
public record RuleResult(String ruleId, CompatibilityStatus status, String message, List<String> affectedIds,
                         Map<String, String> evidence) {
    public RuleResult {
        Objects.requireNonNull(ruleId);
        Objects.requireNonNull(status);
        Objects.requireNonNull(message);
        affectedIds = List.copyOf(affectedIds);
        evidence = java.util.Collections.unmodifiableMap(new java.util.LinkedHashMap<>(evidence)); // keeps rule order
    }

    public static RuleResult notApplicable(String ruleId, String message) {
        return new RuleResult(ruleId, CompatibilityStatus.NOT_APPLICABLE, message, List.of(), Map.of());
    }
}
