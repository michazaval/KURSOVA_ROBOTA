package ua.forge.api.dto;

import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.price.ManualPrice;

import ua.forge.core.recommendation.Purpose;
import ua.forge.core.recommendation.RecommendationResult;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** Versioned request/response shapes of API v1. Domain JSON (components, builds) is documented in CONTRACT.md. */
public final class Dtos {
    private Dtos() {
    }

    public record HealthResponse(String service, String status, String apiVersion, int catalogSize, String catalogRecoveryNote,
                                 String priceRecoveryNote, List<String> buildLoadProblems) {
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
    public record AddItemRequest(String componentId, Integer quantity, Long expectedRevision, String replaceComponentId,
                                 ManualPrice restoredManualPrice) {
    }

    public record SetQuantityRequest(Integer quantity, Long expectedRevision) {
    }

    public record BuildSummary(String id, String name, long revision, Instant updatedAt, int itemCount) {
        public static BuildSummary of(PCBuild b) {
            return new BuildSummary(b.getId(), b.getName(), b.getRevision(), b.getUpdatedAt(),
                    b.getEntries().stream().mapToInt(e -> e.quantity()).sum());
        }
    }

    public record ManualPriceRequest(BigDecimal priceUah, Long expectedRevision) {
    }

    public record EntryRequest(String componentId, Integer quantity) {
    }

    /** Ad-hoc check of an unsaved selection (e.g. UI preview before saving). */
    public record CompatibilityCheckRequest(List<EntryRequest> entries) {
    }

    /** @param saveAsName when present, the proposal is saved as a new build and returned with its id */
    public record RecommendationRequestDto(Purpose purpose, BigDecimal budgetUah, String saveAsName) {
    }

    public record RecommendationResponse(RecommendationResult recommendation, String savedBuildId) {
    }

    /** @param rows number of local price rows (component x seller); @param pricedComponents components with a price */
    public record PriceListing(int rows, int pricedComponents, java.util.Map<String, ua.forge.core.price.ResolvedPrice> best) {
    }

    public record PriceRows(String componentId, ua.forge.core.price.ResolvedPrice best, List<ua.forge.core.price.LocalPrice> rows) {
    }

    public record PriceImportResponse(int imported, int totalRows) {
    }

    public record GuideSummary(String id, String title, String summary, ua.forge.core.guide.Audience audience, int stepCount) {
    }

    public record GuideProgress(String guideId, String buildId, List<ua.forge.core.guide.GuideService.StepProgress> steps) {
    }

    /** @param extraBudgetUah optional limit for the price of one replacement */
    public record UpgradeRequest(BigDecimal extraBudgetUah) {
    }

    /** Build plus its current compatibility report, so the UI renders both from one consistent snapshot. */
    public record BuildView(PCBuild build, CompatibilityReport compatibility) {
    }
}
