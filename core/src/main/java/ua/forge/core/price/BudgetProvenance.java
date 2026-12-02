package ua.forge.core.price;

import java.time.Instant;

/**
 * Provenance of the prices behind a total, so FITS/OVER can be qualified by the weakest source:
 * plain only when {@code allLive}; otherwise e.g. "FITS (stale, oldest observedAt …)" or "FITS (includes manual
 * prices, entered …)".
 *
 * @param oldestLocalObservedAt   oldest observedAt among LOCAL prices used, else null ("ціни станом на …")
 * @param anyPossiblyOutdated     some LOCAL price used is older than 30 days
 * @param oldestStaleObservedAt   oldest observedAt among STALE (bonus B1) prices used, else null
 * @param earliestManualEnteredAt earliest enteredAt among MANUAL prices used, else null
 */
public record BudgetProvenance(boolean allLive, boolean includesLocal, Instant oldestLocalObservedAt,
                               boolean anyPossiblyOutdated, boolean includesStale, Instant oldestStaleObservedAt,
                               boolean includesManual, Instant earliestManualEnteredAt) {
}
