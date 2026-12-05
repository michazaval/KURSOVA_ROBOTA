package ua.forge.server;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
final class RequestGuard extends OncePerRequestFilter {
    static final int MAX_REQUEST_BYTES = 64 * 1024;

    private final AccessTokens tokens;
    private final RateLimit health;
    private final RateLimit protectedRoutes = new RateLimit(120, 600);
    private final RateLimit deniedRequests = new RateLimit(120, 600);

    RequestGuard(AccessTokens tokens, @Value("${forge.health.burst:120}") int healthBurst,
                 @Value("${forge.health.per-minute:600}") int healthPerMinute) {
        this.tokens = tokens;
        this.health = new RateLimit(healthBurst, healthPerMinute);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        response.setHeader("Cache-Control", "no-store");
        boolean isHealth = "GET".equals(request.getMethod()) && HealthController.PATH.equals(request.getRequestURI());
        if (isHealth) {
            if (!allow(health, response)) return;
        } else {
            if (!tokens.accepts(request.getHeader("Authorization"))) {
                if (!allow(deniedRequests, response)) return;
                response.setHeader("WWW-Authenticate", "Bearer");
                reject(response, 401, "unauthorized");
                return;
            }
            if (!allow(protectedRoutes, response)) return;
        }
        if (request.getHeader("Transfer-Encoding") != null) {
            reject(response, 411, "length-required");
            return;
        }
        if (request.getContentLengthLong() > (isHealth ? 0 : MAX_REQUEST_BYTES)) {
            reject(response, 413, "payload-too-large");
            return;
        }
        chain.doFilter(request, response);
    }

    private static boolean allow(RateLimit budget, HttpServletResponse response) throws IOException {
        if (budget.take()) return true;
        response.setHeader("Retry-After", "1");
        reject(response, 429, "rate-limited");
        return false;
    }

    private static void reject(HttpServletResponse response, int status, String code) throws IOException {
        response.setStatus(status);
        response.setContentType("application/problem+json");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("{\"status\":" + status + ",\"code\":\"" + code + "\"}");
    }

    /** Each route group shares a bucket. The origin never derives identity from forwarded headers. */
    private static final class RateLimit {
        private final int burst;
        private final double refillPerNano;
        private double remaining;
        private long updated = System.nanoTime();

        RateLimit(int burst, int perMinute) {
            if (burst < 1 || perMinute < 1) {
                throw new IllegalArgumentException("Rate limits must be positive");
            }
            this.burst = burst;
            this.remaining = burst;
            this.refillPerNano = perMinute / (double) Duration.ofMinutes(1).toNanos();
        }

        synchronized boolean take() {
            long now = System.nanoTime();
            remaining = Math.min(burst, remaining + (now - updated) * refillPerNano);
            updated = now;
            if (remaining < 1) {
                return false;
            }
            remaining--;
            return true;
        }
    }
}
