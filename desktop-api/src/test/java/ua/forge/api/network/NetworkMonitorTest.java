package ua.forge.api.network;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import ua.forge.core.network.NetworkMode;
import ua.forge.core.network.OfflineReason;
import ua.forge.core.network.ServiceState;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Predicate;

import static org.junit.jupiter.api.Assertions.*;

/** FR12a/FR12c-style checks against a local mock server (no real network). */
class NetworkMonitorTest {
    record Reply(int status, String type, String body, long delayMs, String location, long bodyStallMs) {
        Reply(int status, String type, String body, long delayMs, String location) {
            this(status, type, body, delayMs, location, 0);
        }
    }

    volatile Reply reply;
    final List<String> requestedUris = new CopyOnWriteArrayList<>();
    HttpServer server;
    NetworkMonitor monitor;

    URI startServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            requestedUris.add(exchange.getRequestURI().toString());
            Reply r = reply;
            try {
                Thread.sleep(r.delayMs());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            byte[] bytes = r.body().getBytes(StandardCharsets.UTF_8);
            if (r.type() != null) {
                exchange.getResponseHeaders().add("Content-Type", r.type());
            }
            if (r.location() != null) {
                exchange.getResponseHeaders().add("Location", r.location());
            }
            exchange.sendResponseHeaders(r.status(), bytes.length == 0 ? -1 : bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
                if (r.bodyStallMs() > 0) {
                    out.write(bytes, 0, Math.min(18, bytes.length));
                    out.flush();
                    Thread.sleep(r.bodyStallMs());
                }
                out.write(bytes);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (IOException ignored) {
                // client gave up (timeout test)
            }
        });
        server.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        server.start();
        return URI.create("http://127.0.0.1:" + server.getAddress().getPort());
    }

    NetworkMonitor monitor(URI url, Duration timeout) {
        monitor = new NetworkMonitor(new NetworkProperties(true, url, timeout, Duration.ofMillis(100),
                Duration.ofMillis(400), Duration.ofMillis(200)), Clock.systemUTC());
        return monitor;
    }

    static String okBody(String status, String assistant) {
        return "{\"service\":\"forge-server\",\"apiVersion\":1,\"status\":\"" + status + "\",\"serverTime\":\""
                + Instant.now() + "\",\"services\":{\"market\":\"ok\",\"assistant\":\"" + assistant + "\"}}";
    }

    NetworkStatus await(Predicate<NetworkStatus> condition) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            NetworkStatus s = monitor.status();
            if (condition.test(s)) {
                return s;
            }
            Thread.sleep(20);
        }
        fail("condition not reached; last status " + monitor.status());
        return null;
    }

    @AfterEach
    void tearDown() {
        if (monitor != null) {
            monitor.stop();
        }
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    void startsOfflineNotCheckedThenGoesOnlineAndBustsCaches() throws Exception {
        reply = new Reply(200, "application/json", okBody("ok", "ok"), 0, null);
        NetworkMonitor m = monitor(startServer(), Duration.ofSeconds(2));
        assertEquals(OfflineReason.NOT_CHECKED, m.status().reason());
        m.start();
        NetworkStatus s = await(st -> st.mode() == NetworkMode.ONLINE);
        assertEquals(ServiceState.OK, s.services().get("assistant"));
        assertTrue(requestedUris.getFirst().startsWith("/api/v1/health?_="), requestedUris.toString());
        await(st -> requestedUris.size() >= 2);
        assertNotEquals(requestedUris.get(0), requestedUris.get(1), "cache-busting parameter changes");
    }

    @Test
    void recordedCloudflare502IsOfflineAndReconnectReturnsOnline() throws Exception {
        // RECORDED response shape from the owner host with no origin (issue #4).
        reply = new Reply(502, "text/plain; charset=UTF-8", "error code: 502", 0, null);
        NetworkMonitor m = monitor(startServer(), Duration.ofSeconds(2));
        m.start();
        NetworkStatus off = await(st -> st.reason() == OfflineReason.HTTP_STATUS);
        assertEquals(NetworkMode.OFFLINE, off.mode());
        assertTrue(off.retrying());
        reply = new Reply(200, "application/json", okBody("degraded", "down"), 0, null);
        NetworkStatus on = await(st -> st.mode() == NetworkMode.ONLINE);
        assertTrue(on.degraded());
        assertEquals(ServiceState.DOWN, on.services().get("assistant"));
        reply = new Reply(503, "text/html", "<html>down</html>", 0, null);
        await(st -> st.mode() == NetworkMode.OFFLINE);
    }

    @Test
    void redirectsAreNotFollowed() throws Exception {
        reply = new Reply(302, "text/html", "", 0, "/elsewhere");
        NetworkMonitor m = monitor(startServer(), Duration.ofSeconds(2));
        m.start();
        await(st -> st.reason() == OfflineReason.REDIRECT);
        assertTrue(requestedUris.stream().noneMatch(u -> u.startsWith("/elsewhere")));
    }

    @Test
    void timeoutIsOfflineAndStatusReadsNeverBlock() throws Exception {
        reply = new Reply(200, "application/json", okBody("ok", "ok"), 1500, null);
        NetworkMonitor m = monitor(startServer(), Duration.ofMillis(300));
        m.start();
        long worst = 0;
        long until = System.currentTimeMillis() + 600;
        while (System.currentTimeMillis() < until) {
            long t0 = System.nanoTime();
            m.status();
            m.checkNow();
            worst = Math.max(worst, System.nanoTime() - t0);
        }
        assertTrue(worst < 50_000_000L, "status()/checkNow() must not wait for the network; worst " + worst / 1_000_000 + " ms");
        await(st -> st.reason() == OfflineReason.TIMEOUT);
    }

    @Test
    void stalledBodyIsCutOffByTheSameDeadline() throws Exception { // round-5 P1-2
        reply = new Reply(200, "application/json", okBody("ok", "ok"), 0, null, 10_000);
        NetworkMonitor m = monitor(startServer(), Duration.ofMillis(500));
        long t0 = System.nanoTime();
        assertEquals(OfflineReason.TIMEOUT, m.probe().reason());
        long ms = (System.nanoTime() - t0) / 1_000_000;
        assertTrue(ms < 1500, "probe must end near the 500 ms deadline, took " + ms + " ms");
        reply = new Reply(200, "application/json", okBody("ok", "ok"), 0, null);
        m.start();
        await(st -> st.mode() == NetworkMode.ONLINE);
    }

    @Test
    void oversizedBodyIsRejectedWithoutReadingItAll() throws Exception {
        reply = new Reply(200, "application/json", "{\"pad\":\"" + "x".repeat(200_000) + "\"}", 0, null);
        NetworkMonitor m = monitor(startServer(), Duration.ofSeconds(2));
        assertEquals(OfflineReason.INVALID_BODY, m.probe().reason());
    }

    @Test
    void manualChecksAreCoalesced() throws Exception { // round-5 P2-3
        reply = new Reply(503, "text/plain", "down", 0, null);
        NetworkMonitor m = new NetworkMonitor(new NetworkProperties(true, startServer(), Duration.ofSeconds(1),
                Duration.ofSeconds(30), Duration.ofSeconds(60), Duration.ofSeconds(30)), Clock.systemUTC());
        monitor = m;
        m.start();
        await(st -> st.lastCheckedAt() != null);
        int before = requestedUris.size();
        for (int i = 0; i < 300; i++) {
            m.checkNow();
        }
        Thread.sleep(1500);
        assertTrue(requestedUris.size() - before <= 1, "300 rapid re-checks caused " + (requestedUris.size() - before) + " requests");
    }

    @Test
    void incompatibleApiVersionStopsRetries() throws Exception {
        reply = new Reply(200, "application/json", okBody("ok", "ok").replace("\"apiVersion\":1", "\"apiVersion\":9"), 0, null);
        NetworkMonitor m = monitor(startServer(), Duration.ofSeconds(2));
        m.start();
        NetworkStatus s = await(st -> st.reason() == OfflineReason.INCOMPATIBLE);
        assertFalse(s.retrying());
        assertNull(s.nextCheckAt());
        int seen = requestedUris.size();
        Thread.sleep(700);
        assertEquals(seen, requestedUris.size(), "no further checks until restart");
    }

    @Test
    void unreachableServerIsOfflineWithBackoffCappedAtMax() throws Exception {
        URI url = startServer();
        server.stop(0);
        server = null;
        NetworkMonitor m = monitor(url, Duration.ofMillis(500));
        m.start();
        NetworkStatus s = await(st -> st.reason() == OfflineReason.UNREACHABLE);
        assertEquals(OfflineReason.Group.UNREACHABLE, s.reasonGroup());
        Thread.sleep(900);
        NetworkStatus later = m.status();
        long gap = Duration.between(later.lastCheckedAt(), later.nextCheckAt()).toMillis();
        assertTrue(gap <= 400, "backoff capped at maxBackoff, was " + gap);
    }

    @Test
    void onlyHttpsOrLoopbackHttpIsAccepted() {
        assertThrows(IllegalStateException.class, () -> new NetworkProperties(true, URI.create("http://api.example.com"),
                null, null, null, null));
        assertThrows(IllegalStateException.class, () -> new NetworkProperties(true, URI.create("https://u:p@api.example.com"),
                null, null, null, null));
        assertEquals("https://api.zalupagriz.dev", new NetworkProperties(null, null, null, null, null, null).serverUrl().toString());
    }
}
