package ua.forge.core.guide;

import ua.forge.core.domain.Checks;
import ua.forge.core.domain.ValidationException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** A step-by-step guide. Step order is the array order. */
public record Guide(String id, String title, String summary, Audience audience, List<GuideStep> steps) {
    public Guide {
        Checks.id(id, "guide id");
        title = Text.required(title, "guide title", 120);
        summary = Text.required(summary, "guide summary", 400);
        if (audience == null) {
            throw new ValidationException("guide audience is required");
        }
        if (steps == null || steps.isEmpty() || steps.size() > 30) {
            throw new ValidationException("guide " + id + " needs 1..30 steps");
        }
        Set<String> seen = new HashSet<>();
        for (GuideStep step : steps) {
            if (step == null || !seen.add(step.id())) {
                throw new ValidationException("guide " + id + " has a missing or duplicate step id");
            }
        }
        steps = List.copyOf(steps);
    }
}
