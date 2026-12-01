package ua.forge.api.dto;

import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.PCBuild;

import java.time.Instant;
import java.util.List;

/** Versioned request/response shapes of API v1. Domain JSON (components, builds) is documented in CONTRACT.md. */
public final class Dtos {
    private Dtos() {
    }

    public record HealthResponse(String status, String apiVersion, int catalogSize, String catalogRecoveryNote,
                                 List<String> buildLoadProblems) {
    }

    public record SearchResponse(List<Component> items, int total) {
    }

    public record ImportResponse(int imported, int catalogSize) {
    }

    public record CreateBuildRequest(String name) {
    }

    public record RenameBuildRequest(String name, Long expectedRevision) {
    }

    public record DuplicateBuildRequest(String name) {
    }

    /**
     * @param expectedRevision optional optimistic-lock check; a stale value yields 409 {@code stale-build}
     */
    public record AddItemRequest(String componentId, Integer quantity, Long expectedRevision) {
    }

    public record SetQuantityRequest(Integer quantity, Long expectedRevision) {
    }

    public record BuildSummary(String id, String name, long revision, Instant updatedAt, int itemCount) {
        public static BuildSummary of(PCBuild b) {
            return new BuildSummary(b.getId(), b.getName(), b.getRevision(), b.getUpdatedAt(),
                    b.getEntries().stream().mapToInt(e -> e.quantity()).sum());
        }
    }

    /** Build plus its current compatibility report, so the UI renders both from one consistent snapshot. */
    public record BuildView(PCBuild build, CompatibilityReport compatibility) {
    }
}
