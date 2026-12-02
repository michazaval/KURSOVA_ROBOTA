package ua.forge.core.compatibility;

/**
 * A hard or advisory compatibility check. Implementations are stateless and must return
 * {@link CompatibilityStatus#UNKNOWN} (never PASS) when a fact they need is missing.
 */
public interface CompatibilityRule {
    String id();

    RuleResult evaluate(ResolvedBuild build);
}
