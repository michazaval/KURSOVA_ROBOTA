package ua.forge.server;

import java.time.Clock;
import java.time.Instant;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
final class HealthController {
    static final String PATH = "/api/v1/health";

    interface Availability {
        boolean marketReady();
        boolean assistantReady();
    }

    record Services(String market, String assistant) {}
    record Health(String service, int apiVersion, String status, String serverTime, Services services) {}

    private final Clock clock;
    private final ObjectProvider<Availability> availability;

    HealthController(Clock clock, ObjectProvider<Availability> availability) {
        this.clock = clock;
        this.availability = availability;
    }

    @GetMapping(path = PATH, produces = "application/json")
    ResponseEntity<Health> health() {
        Availability current = availability.getIfAvailable();
        boolean market = current != null && current.marketReady();
        boolean assistant = current != null && current.assistantReady();
        var body = new Health("forge-server", 1, market && assistant ? "ok" : "degraded",
                Instant.now(clock).toString(), new Services(market ? "ok" : "down", assistant ? "ok" : "down"));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
