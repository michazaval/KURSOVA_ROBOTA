package ua.forge.core.domain;

/** Raised when a change was prepared against an older build revision (e.g. an assistant proposal). */
public class StaleBuildException extends RuntimeException {
    private final long expected;
    private final long actual;

    public StaleBuildException(String buildId, long expected, long actual) {
        super("Build " + buildId + " is at revision " + actual + ", change was prepared for " + expected);
        this.expected = expected;
        this.actual = actual;
    }

    public long expected() { return expected; }
    public long actual() { return actual; }
}
