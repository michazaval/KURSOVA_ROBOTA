package ua.forge.api.web;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Namespaces reserved for the deferred bonuses: {@code /api/v1/offers} (B1 live prices) and
 * {@code /api/v1/assistant} (B2 Copilot). They answer 501 so clients never mistake them for missing routes.
 */
@RestController
public class ReservedNamespacesController {
    @RequestMapping({"/api/v1/offers", "/api/v1/offers/**", "/api/v1/assistant", "/api/v1/assistant/**"})
    public ProblemDetail reserved() {
        ProblemDetail p = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_IMPLEMENTED,
                "Reserved for a later stage; not part of the offline release");
        p.setProperty("code", "not-implemented");
        return p;
    }
}
