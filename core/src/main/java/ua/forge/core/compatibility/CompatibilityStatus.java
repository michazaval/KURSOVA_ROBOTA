package ua.forge.core.compatibility;

/**
 * Outcome of a rule. Ordered by severity for aggregation: CONFLICT &gt; UNKNOWN &gt; WARNING &gt; PASS &gt; NOT_APPLICABLE.
 * UNKNOWN ranks above WARNING because missing data must never let a build look verified.
 */
public enum CompatibilityStatus {
    NOT_APPLICABLE(0), PASS(1), WARNING(2), UNKNOWN(3), CONFLICT(4);

    private final int severity;

    CompatibilityStatus(int severity) {
        this.severity = severity;
    }

    public int severity() {
        return severity;
    }

    public static CompatibilityStatus worst(CompatibilityStatus a, CompatibilityStatus b) {
        return a.severity >= b.severity ? a : b;
    }
}
