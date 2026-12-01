package ua.forge.api.network;

import ua.forge.core.network.NetworkMode;
import ua.forge.core.network.OfflineReason;
import ua.forge.core.network.ServiceState;

import java.time.Instant;
import java.util.Map;

/**
 * Local API view of remote connectivity for the UI indicator.
 *
 * @param reason          null when ONLINE
 * @param reasonGroup     UNREACHABLE / INVALID_RESPONSE / INCOMPATIBLE for the user-facing message; null when ONLINE
 * @param retrying        false after INCOMPATIBLE (retries stop until restart) or when polling is disabled
 * @param nextCheckAt     null when not retrying
 */
public record NetworkStatus(NetworkMode mode, OfflineReason reason, OfflineReason.Group reasonGroup, boolean degraded,
                            Map<String, ServiceState> services, Instant lastCheckedAt, Instant nextCheckAt,
                            boolean retrying, String serverUrl) {
}
