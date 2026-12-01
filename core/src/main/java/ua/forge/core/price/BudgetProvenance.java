package ua.forge.core.price;

import java.time.Instant;

/**
 * Provenance of the prices behind a total, so FITS/OVER can be qualified by the weakest source:
 * plain only when {@code allLive}; otherwise e.g. "FITS (stale, oldest observedAt …)" or "FITS (includes manual
 * prices, entered …)".
 *
 * @param oldestStaleObservedAt   oldest observedAt among STALE prices used, else null
 * @param earliestManualEnteredAt earliest enteredAt among MANUAL prices used, else null
 */
public record BudgetProvenance(boolean allLive, boolean includesStale, Instant oldestStaleObservedAt,
                               boolean includesManual, Instant earliestManualEnteredAt) {
}
