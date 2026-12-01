package ua.forge.api.web;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ua.forge.api.dto.Dtos.HealthResponse;
import ua.forge.core.persistence.JsonBuildRepository;
import ua.forge.core.persistence.JsonCatalogRepository;

@RestController
@RequestMapping("/api/v1")
public class HealthController {
    public static final String API_VERSION = "1";

    private final JsonCatalogRepository catalog;
    private final JsonBuildRepository builds;

    public HealthController(JsonCatalogRepository catalog, JsonBuildRepository builds) {
        this.catalog = catalog;
        this.builds = builds;
    }

    @GetMapping("/health")
    public HealthResponse health() {
        return new HealthResponse("forge-desktop-api", "UP", API_VERSION, catalog.findAll().size(), catalog.recoveryNote().orElse(null),
                builds.loadProblems());
    }
}
