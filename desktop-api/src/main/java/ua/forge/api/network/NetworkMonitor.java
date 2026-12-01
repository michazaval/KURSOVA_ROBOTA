package ua.forge.api.network;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import ua.forge.core.network.HealthClassification;
import ua.forge.core.network.HealthClassifier;
import ua.forge.core.network.NetworkMode;
import ua.forge.core.network.OfflineReason;
import ua.forge.core.network.ServiceState;

import javax.net.ssl.SSLException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Nonblocking remote health poller (PRD FR12a / NFR03). Checks run on one background thread; API requests only read
 * the last published {@link NetworkStatus}, so timeouts never block the UI or editing. No redirects are followed,
 * every request carries a cache-busting parameter, failures back off exponentially (3 s .. 60 s) and an
 * incompatible apiVersion stops retries until restart.
 */
@Component
public class NetworkMonitor {
    private static final Logger log = LoggerFactory.getLogger(NetworkMonitor.class);
    static final String HEALTH_PATH = "/api/v1/health";
    static final int MAX_BODY_BYTES = 64 * 1024;
    /** Manual re-checks closer together than this are coalesced, so a UI loop cannot hammer the server. */
    static final Duration MIN_MANUAL_INTERVAL = Duration.ofSeconds(2);

    private final NetworkProperties props;
    private final HealthClassifier classifier = HealthClassifier.current();
    private final Clock clock;
    private final HttpClient http;
    private final ScheduledExecutorService scheduler;
    private final AtomicLong sequence = new AtomicLong();
    private volatile NetworkStatus status;
    private volatile Duration backoff;
    private ScheduledFuture<?> next;
    private volatile boolean checking;
    private volatile Instant lastStartedAt;

    public NetworkMonitor(NetworkProperties props, Clock clock) {
        this.props = props;
        this.clock = clock;
        this.http = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(props.timeout())
                .build();
        this.scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "forge-network-monitor");
            t.setDaemon(true);
            return t;
        });
        this.backoff = props.initialBackoff();
        this.status = new NetworkStatus(NetworkMode.OFFLINE, OfflineReason.NOT_CHECKED, OfflineReason.NOT_CHECKED.group(),
                false, unknownServices(), null, null, props.enabled(), props.serverUrl().toString());
    }

    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        if (props.enabled()) {
            schedule(Duration.ZERO);
        }
    }

    public NetworkStatus status() {
        return status;
    }

    /** Requests an immediate check (e.g. a "retry" button); returns at once with the current status. */
    public synchronized NetworkStatus checkNow() {
        Instant last = lastStartedAt;
        boolean recent = last != null && Duration.between(last, clock.instant()).compareTo(MIN_MANUAL_INTERVAL) < 0;
        if (props.enabled() && status.retrying() && !checking && !recent) {
            schedule(Duration.ZERO);
        }
        return status;
    }

    private synchronized void schedule(Duration delay) {
        if (next != null) {
            next.cancel(false);
        }
        next = scheduler.schedule(this::runCheck, delay.toMillis(), TimeUnit.MILLISECONDS);
    }

    private void runCheck() {
        checking = true;
        lastStartedAt = clock.instant();
        HealthClassification result;
        try {
            result = probe();
        } catch (RuntimeException e) {
            log.warn("Health check failed unexpectedly", e);
            result = classifier.transportFailure(OfflineReason.UNREACHABLE, e.getClass().getSimpleName());
        }
        try {
            publish(result);
        } finally {
            checking = false;
        }
    }

    HealthClassification probe() {
        URI uri = props.serverUrl().resolve(HEALTH_PATH + "?_=" + clock.millis() + "-" + sequence.incrementAndGet());
        HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(props.timeout())
                .header("Accept", "application/json")
                .header("Cache-Control", "no-cache")
                .GET().build();
        // One deadline for the whole exchange (connect, headers and body): a stalled body cannot hold the monitor.
        CompletableFuture<HttpResponse<byte[]>> exchange = http.sendAsync(request, LimitedBodySubscriber.handler(MAX_BODY_BYTES));
        try {
            HttpResponse<byte[]> response = exchange.get(props.timeout().toMillis(), TimeUnit.MILLISECONDS);
            String type = response.headers().firstValue("Content-Type").orElse(null);
            return classifier.classify(response.statusCode(), type, response.body(), clock.instant());
        } catch (TimeoutException e) {
            exchange.cancel(true);
            return classifier.transportFailure(OfflineReason.TIMEOUT, "timeout after " + props.timeout());
        } catch (ExecutionException e) {
            Throwable cause = e.getCause();
            if (cause instanceof HttpTimeoutException) {
                return classifier.transportFailure(OfflineReason.TIMEOUT, "timeout after " + props.timeout());
            }
            if (cause instanceof SSLException) {
                return classifier.transportFailure(OfflineReason.TLS_ERROR, cause.getClass().getSimpleName());
            }
            return classifier.transportFailure(OfflineReason.UNREACHABLE,
                    cause == null ? "unknown" : cause.getClass().getSimpleName());
        } catch (InterruptedException e) {
            exchange.cancel(true);
            Thread.currentThread().interrupt();
            return classifier.transportFailure(OfflineReason.UNREACHABLE, "interrupted");
        }
    }

    private synchronized void publish(HealthClassification result) {
        Instant now = clock.instant();
        if (result.clockSkew()) {
            log.warn("clock_skew: {}", result.detail());
        }
        boolean online = result.mode() == NetworkMode.ONLINE;
        boolean retrying = result.reason() != OfflineReason.INCOMPATIBLE;
        Duration delay;
        if (online) {
            backoff = props.initialBackoff();
            delay = props.onlineInterval();
        } else {
            delay = backoff;
            Duration doubled = backoff.multipliedBy(2);
            backoff = doubled.compareTo(props.maxBackoff()) > 0 ? props.maxBackoff() : doubled;
            log.info("Server OFFLINE ({}): {}", result.reason(), result.detail());
        }
        status = new NetworkStatus(result.mode(), result.reason(), online ? null : result.reason().group(), result.degraded(),
                online ? result.services() : unknownServices(), now, retrying ? now.plus(delay) : null, retrying,
                props.serverUrl().toString());
        if (retrying) {
            schedule(delay);
        }
    }

    private static Map<String, ServiceState> unknownServices() {
        return Map.of("market", ServiceState.UNKNOWN, "assistant", ServiceState.UNKNOWN);
    }

    @PreDestroy
    public void stop() {
        scheduler.shutdownNow();
    }
}
