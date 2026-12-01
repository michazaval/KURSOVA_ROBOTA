package ua.forge.api.network;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.net.URI;
import java.time.Duration;

/**
 * Remote server connectivity (PRD FR12). The default endpoint is the owner's Cloudflare Tunnel hostname and lives in
 * configuration only ({@code forge.network.server-url} / env {@code FORGE_SERVER_URL}).
 *
 * @param enabled        false disables polling (status stays OFFLINE / NOT_CHECKED), e.g. in tests
 * @param timeout        health request timeout (PRD: 3 s)
 * @param initialBackoff first retry delay after a failure
 * @param maxBackoff     cap for exponential retry (PRD: 60 s)
 * @param onlineInterval polling interval while ONLINE
 */
@ConfigurationProperties(prefix = "forge.network")
public record NetworkProperties(Boolean enabled, URI serverUrl, Duration timeout, Duration initialBackoff,
                                Duration maxBackoff, Duration onlineInterval) {
    public NetworkProperties {
        enabled = enabled == null || enabled;
        serverUrl = serverUrl == null ? URI.create("https://api.zalupagriz.dev") : serverUrl;
        timeout = timeout == null ? Duration.ofSeconds(3) : timeout;
        initialBackoff = initialBackoff == null ? Duration.ofSeconds(3) : initialBackoff;
        maxBackoff = maxBackoff == null ? Duration.ofSeconds(60) : maxBackoff;
        onlineInterval = onlineInterval == null ? Duration.ofSeconds(30) : onlineInterval;
        String host = serverUrl.getHost();
        boolean loopback = "127.0.0.1".equals(host) || "localhost".equals(host);
        if (host == null || serverUrl.getUserInfo() != null
                || !("https".equals(serverUrl.getScheme()) || loopback && "http".equals(serverUrl.getScheme()))) {
            throw new IllegalStateException("forge.network.server-url must be https (plain http only for loopback mocks)");
        }
    }
}
