package ua.forge.api.web;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import ua.forge.api.dto.Dtos.CompatibilityCheckRequest;
import ua.forge.api.dto.Dtos.RecommendationRequestDto;
import ua.forge.api.dto.Dtos.RecommendationResponse;
import ua.forge.api.service.BuildService;
import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.domain.ValidationException;

/** Unsaved compatibility checks and the beginner recommendation flow (FR05, FR08, FR09). */
@RestController
public class PlanningController {
    private final BuildService service;

    public PlanningController(BuildService service) {
        this.service = service;
    }

    @PostMapping("/api/v1/compatibility/check")
    public CompatibilityReport check(@RequestBody CompatibilityCheckRequest request) {
        if (request == null) {
            throw new ValidationException("request body is required");
        }
        return service.checkSelection(request.entries());
    }

    @PostMapping("/api/v1/recommendations")
    public RecommendationResponse recommend(@RequestBody RecommendationRequestDto request) {
        return service.recommend(request);
    }
}
