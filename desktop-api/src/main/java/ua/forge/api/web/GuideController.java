package ua.forge.api.web;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import ua.forge.api.dto.Dtos.GuideProgress;
import ua.forge.api.dto.Dtos.GuideSummary;
import ua.forge.api.service.BuildService;
import ua.forge.core.catalog.NotFoundException;
import ua.forge.core.guide.GlossaryEntry;
import ua.forge.core.guide.Guide;
import ua.forge.core.guide.GuideService;

import java.util.List;

/** Offline guides and glossary (FR08). Read-only, Ukrainian, validated at startup. */
@RestController
public class GuideController {
    private final GuideService guides;
    private final BuildService builds;

    public GuideController(GuideService guides, BuildService builds) {
        this.guides = guides;
        this.builds = builds;
    }

    @GetMapping("/api/v1/guides")
    public List<GuideSummary> list() {
        return guides.guides().stream().map(g -> new GuideSummary(g.id(), g.title(), g.summary(), g.audience(), g.steps().size())).toList();
    }

    @GetMapping("/api/v1/guides/{id}")
    public Guide get(@PathVariable String id) {
        return guides.guide(id).orElseThrow(() -> new NotFoundException("Guide", id));
    }

    /** Which steps are already done in the given build (steps without a category report {@code done: null}). */
    @GetMapping("/api/v1/guides/{id}/progress")
    public GuideProgress progress(@PathVariable String id, @RequestParam String buildId) {
        Guide guide = guides.guide(id).orElseThrow(() -> new NotFoundException("Guide", id));
        return new GuideProgress(id, buildId, guides.progress(guide, builds.get(buildId)));
    }

    @GetMapping("/api/v1/glossary")
    public List<GlossaryEntry> glossary(@RequestParam(required = false) String q) {
        return guides.glossary(q);
    }

    @GetMapping("/api/v1/glossary/{id}")
    public GlossaryEntry term(@PathVariable String id) {
        return guides.term(id).orElseThrow(() -> new NotFoundException("Glossary term", id));
    }
}
