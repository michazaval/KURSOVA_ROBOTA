package ua.forge.server;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RequestGuardTest {
    @Test
    void healthBudgetHasNatHeadroomAndCannotBeBypassedByForwardedHeaders() throws Exception {
        var tokens = new AccessTokens("", "forge-owner", Clock.systemUTC());
        var guard = new RequestGuard(tokens, 120, 1);
        var reached = new AtomicInteger();
        for (int i = 0; i <= 120; i++) {
            var request = new MockHttpServletRequest("GET", HealthController.PATH);
            request.setRemoteAddr("127.0.0.1");
            request.addHeader("CF-Connecting-IP", "203.0.113." + (i + 1));
            var response = new MockHttpServletResponse();
            guard.doFilter(request, response, (req, res) -> reached.incrementAndGet());
            assertEquals(i < 120 ? 200 : 429, response.getStatus());
            assertEquals("no-store", response.getHeader("Cache-Control"));
            if (i == 120) {
                assertEquals("1", response.getHeader("Retry-After"));
            }
        }
        assertEquals(120, reached.get());
        assertFalse(tokens.accepts("Bearer anything"));
    }
}
