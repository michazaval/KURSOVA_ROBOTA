package ua.forge.core.network;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** PRD v1.1 "Connectivity validation" rule. Fixtures are labeled RECORDED or SYNTHETIC. */
class HealthClassifierTest {
    final HealthClassifier classifier = HealthClassifier.current();
    final Instant now = Instant.parse("2026-12-01T20:00:00Z");

    static byte[] b(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    static String body(String status, String market, String assistant, String time, int version, String service) {
        return "{\"service\":\"" + service + "\",\"apiVersion\":" + version + ",\"status\":\"" + status + "\",\"serverTime\":\""
                + time + "\",\"services\":{\"market\":\"" + market + "\",\"assistant\":\"" + assistant + "\"}}";
    }

    HealthClassification ok(String json) {
        return classifier.classify(200, "application/json", b(json), now);
    }

    @Test
    void validOkBodyIsOnlineAndCharsetParameterIsIgnored() {
        HealthClassification c = classifier.classify(200, "application/json; charset=utf-8",
                b(body("ok", "ok", "ok", "2026-12-01T20:00:01Z", 1, "forge-server")), now);
        assertEquals(NetworkMode.ONLINE, c.mode());
        assertFalse(c.degraded());
        assertEquals(ServiceState.OK, c.services().get("market"));
        assertNull(c.reason());
    }

    @Test
    void degradedStaysOnlineWithPerServiceState() {
        HealthClassification c = ok(body("degraded", "ok", "down", "2026-12-01T20:00:00Z", 1, "forge-server"));
        assertEquals(NetworkMode.ONLINE, c.mode());
        assertTrue(c.degraded());
        assertEquals(ServiceState.DOWN, c.services().get("assistant"));
    }

    @Test
    void recordedCloudflare502FromOwnerHostIsOffline() {
        // RECORDED 2026-12-01 from https://api.zalupagriz.dev/api/v1/health with no origin running (issue #4).
        HealthClassification c = classifier.classify(502, "text/plain; charset=UTF-8", b("error code: 502"), now);
        assertEquals(NetworkMode.OFFLINE, c.mode());
        assertEquals(OfflineReason.HTTP_STATUS, c.reason());
        assertEquals(OfflineReason.Group.INVALID_RESPONSE, c.reason().group());
    }

    @Test
    void syntheticCloudflareErrorPagesChallengesAndRedirectsAreOffline() {
        // SYNTHETIC, shaped after documented Cloudflare formats.
        String html1033 = "<!DOCTYPE html><html><head><title>Cloudflare Tunnel error | api.example</title></head>"
                + "<body><h1>Error 1033</h1></body></html>";
        assertEquals(OfflineReason.HTTP_STATUS, classifier.classify(530, "text/html; charset=UTF-8", b(html1033), now).reason());
        assertEquals(OfflineReason.HTTP_STATUS, classifier.classify(403, "text/html", b("<html>Just a moment...</html>"), now).reason());
        assertEquals(OfflineReason.REDIRECT, classifier.classify(302, "text/html", b(""), now).reason());
        assertEquals(OfflineReason.HTTP_STATUS, classifier.classify(429, "application/json", b("{}"), now).reason());
        assertEquals(OfflineReason.NOT_JSON, classifier.classify(200, "text/html", b(html1033), now).reason(),
                "200 with an HTML challenge page is still OFFLINE");
    }

    @Test
    void wrongShapeOrServiceIsOffline() {
        assertEquals(OfflineReason.WRONG_SERVICE, ok(body("ok", "ok", "ok", "2026-12-01T20:00:00Z", 1, "other")).reason());
        assertEquals(OfflineReason.NOT_JSON, ok("not json").reason());
        assertEquals(OfflineReason.INVALID_BODY, ok("[]").reason());
        assertEquals(OfflineReason.INVALID_BODY, ok("{\"service\":\"forge-server\",\"apiVersion\":1}").reason());
        assertEquals(OfflineReason.INVALID_BODY, ok(body("great", "ok", "ok", "2026-12-01T20:00:00Z", 1, "forge-server")).reason());
        assertEquals(OfflineReason.INVALID_BODY, ok(body("ok", "ok", "maybe", "2026-12-01T20:00:00Z", 1, "forge-server")).reason());
        assertEquals(OfflineReason.INVALID_BODY, ok(body("ok", "ok", "ok", "yesterday", 1, "forge-server")).reason());
        assertEquals(OfflineReason.INVALID_BODY, ok(body("ok", "down", "ok", "2026-12-01T20:00:00Z", 1, "forge-server")).reason(),
                "status must be degraded when a service is down");
        assertEquals(OfflineReason.INVALID_BODY,
                ok("{\"service\":\"forge-server\",\"apiVersion\":\"1\",\"status\":\"ok\"}").reason());
        assertEquals(OfflineReason.INVALID_BODY, classifier.classify(200, "application/json", new byte[0], now).reason());
        assertEquals(OfflineReason.NOT_JSON, classifier.classify(200, null, b("{}"), now).reason());
    }

    @Test
    void duplicateKeysAreRejected() { // round-5 P2-4
        String dup = body("ok", "ok", "ok", "2026-12-01T20:00:00Z", 1, "forge-server").replace("{\"service\"", "{\"service\":\"evil\",\"service\"");
        assertEquals(NetworkMode.OFFLINE, ok(dup).mode());
    }

    @Test
    void unsupportedApiVersionIsIncompatible() {
        HealthClassification c = ok(body("ok", "ok", "ok", "2026-12-01T20:00:00Z", 2, "forge-server"));
        assertEquals(OfflineReason.INCOMPATIBLE, c.reason());
        assertEquals(OfflineReason.Group.INCOMPATIBLE, c.reason().group());
        assertEquals(NetworkMode.ONLINE, new HealthClassifier(Set.of(1, 2))
                .classify(200, "application/json", b(body("ok", "ok", "ok", "2026-12-01T20:00:00Z", 2, "forge-server")), now).mode());
    }

    @Test
    void clockSkewIsFlaggedWithoutChangingState() {
        HealthClassification c = ok(body("ok", "ok", "ok", "2026-12-02T03:00:00Z", 1, "forge-server"));
        assertEquals(NetworkMode.ONLINE, c.mode());
        assertTrue(c.clockSkew());
        assertFalse(ok(body("ok", "ok", "ok", "2026-12-01T20:04:00Z", 1, "forge-server")).clockSkew());
    }

    @Test
    void oversizedBodyIsRejected() {
        byte[] big = new byte[HealthClassifier.MAX_BODY_BYTES + 1];
        assertEquals(OfflineReason.INVALID_BODY, classifier.classify(200, "application/json", big, now).reason());
    }
}
