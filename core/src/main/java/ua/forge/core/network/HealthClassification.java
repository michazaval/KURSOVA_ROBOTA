package ua.forge.core.network;

import java.util.Map;

/**
 * Result of classifying one health response.
 *
 * @param reason       null when ONLINE
 * @param degraded     ONLINE but at least one service is down
 * @param services     per-service state ({@code market}, {@code assistant}); UNKNOWN while OFFLINE
 * @param clockSkew    serverTime differs from the local clock by more than the tolerance (logged only)
 * @param detail       short technical description for logs, never shown as an error page
 */
public record HealthClassification(NetworkMode mode, OfflineReason reason, boolean degraded,
                                   Map<String, ServiceState> services, boolean clockSkew, String detail) {
    public HealthClassification {
        services = java.util.Collections.unmodifiableMap(new java.util.TreeMap<>(services));
    }

    static HealthClassification offline(OfflineReason reason, String detail) {
        return new HealthClassification(NetworkMode.OFFLINE, reason, false,
                Map.of("market", ServiceState.UNKNOWN, "assistant", ServiceState.UNKNOWN), false, detail);
    }
}
