package ua.forge.api.service;

import org.springframework.stereotype.Service;
import ua.forge.core.catalog.NotFoundException;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityReport;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.persistence.JsonBuildRepository;
import ua.forge.core.persistence.JsonCatalogRepository;
import ua.forge.core.persistence.JsonCodec;

import ua.forge.api.dto.Dtos;
import ua.forge.core.price.BudgetEvaluation;
import ua.forge.core.price.BudgetEvaluator;
import ua.forge.core.price.ManualPrice;
import ua.forge.core.price.PriceBook;
import ua.forge.core.recommendation.RecommendationRequest;
import ua.forge.core.recommendation.RecommendationResult;
import ua.forge.core.recommendation.RecommendationStrategy;

import ua.forge.core.upgrade.UpgradeAdvisor;
import ua.forge.core.upgrade.UpgradeResult;

import java.time.Clock;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Build use cases. Every mutation runs on a copy under a lock and is saved before it becomes visible,
 * so a validation or I/O failure never leaves a half-applied build in memory.
 */
@Service
public class BuildService {
    private final JsonBuildRepository builds;
    private final JsonCatalogRepository catalog;
    private final CompatibilityEngine engine;
    private final JsonCodec codec;
    private final Clock clock;
    private final PriceBook prices;
    private final RecommendationStrategy strategy;
    private final UpgradeAdvisor upgrades;

    public BuildService(JsonBuildRepository builds, JsonCatalogRepository catalog, CompatibilityEngine engine,
                        JsonCodec codec, Clock clock, PriceBook prices, RecommendationStrategy strategy,
                        UpgradeAdvisor upgrades) {
        this.upgrades = upgrades;
        this.prices = prices;
        this.strategy = strategy;
        this.builds = builds;
        this.catalog = catalog;
        this.engine = engine;
        this.codec = codec;
        this.clock = clock;
    }

    public List<PCBuild> list() {
        return builds.findAll();
    }

    public PCBuild get(String id) {
        return builds.findById(id).orElseThrow(() -> new NotFoundException("Build", id));
    }

    public CompatibilityReport check(PCBuild build) {
        return engine.check(ResolvedBuild.resolve(build, catalog));
    }

    public synchronized PCBuild create(String name) {
        PCBuild build = PCBuild.create(newId(), name, clock.instant());
        builds.save(build);
        return build;
    }

    public synchronized PCBuild duplicate(String id, String name) {
        PCBuild source = get(id);
        PCBuild copy = source.duplicate(newId(), name == null ? copyName(source.getName()) : name, clock.instant());
        builds.save(copy);
        return copy;
    }

    public synchronized boolean delete(String id) {
        return builds.delete(id);
    }

    public PCBuild rename(String id, String name, Long expectedRevision) {
        return mutate(id, expectedRevision, b -> b.rename(name, clock.instant()));
    }

    public PCBuild addItem(String id, String componentId, int quantity, Long expectedRevision) {
        Component component = catalog.findById(componentId)
                .orElseThrow(() -> new ValidationException("Component " + componentId + " is not in the catalog"));
        return mutate(id, expectedRevision, b -> b.add(component, quantity, clock.instant()));
    }

    public PCBuild replaceItem(String id, String currentId, String replacementId, ManualPrice restoredPrice,
                               long expectedRevision) {
        Component replacement = catalog.findById(replacementId)
                .orElseThrow(() -> new ValidationException("Component " + replacementId + " is not in the catalog"));
        return mutate(id, expectedRevision, b -> b.replaceItem(currentId, replacement, restoredPrice, clock.instant()));
    }

    public PCBuild setQuantity(String id, String componentId, int quantity, Long expectedRevision) {
        return mutate(id, expectedRevision, b -> b.setQuantity(componentId, quantity, clock.instant()));
    }

    public PCBuild removeItem(String id, String componentId, Long expectedRevision) {
        return mutate(id, expectedRevision, b -> {
            if (!b.remove(componentId, clock.instant())) {
                throw new NotFoundException("Build item", componentId);
            }
        });
    }

    public PCBuild setManualPrice(String id, String componentId, java.math.BigDecimal priceUah, Long expectedRevision) {
        ManualPrice price = new ManualPrice(priceUah, clock.instant());
        return mutate(id, expectedRevision, b -> b.setManualPrice(componentId, price, clock.instant()));
    }

    public PCBuild clearManualPrice(String id, String componentId, Long expectedRevision) {
        return mutate(id, expectedRevision, b -> {
            if (!b.clearManualPrice(componentId, clock.instant())) {
                throw new NotFoundException("Manual price", componentId);
            }
        });
    }

    public BudgetEvaluation budget(String id, java.math.BigDecimal budgetUah) {
        return new BudgetEvaluator(prices, clock).evaluate(get(id), budgetUah);
    }

    /** Checks an unsaved selection; every id must exist in the catalog. */
    public CompatibilityReport checkSelection(List<Dtos.EntryRequest> entries) {
        if (entries == null || entries.isEmpty()) {
            throw new ValidationException("entries are required");
        }
        PCBuild scratch = PCBuild.create("selection", "selection", clock.instant());
        for (Dtos.EntryRequest e : entries) {
            if (e == null || e.componentId() == null) {
                throw new ValidationException("componentId is required");
            }
            Component c = catalog.findById(e.componentId())
                    .orElseThrow(() -> new ValidationException("Component " + e.componentId() + " is not in the catalog"));
            scratch.add(c, e.quantity() == null ? 1 : e.quantity(), clock.instant());
        }
        return check(scratch);
    }

    public Dtos.RecommendationResponse recommend(Dtos.RecommendationRequestDto request) {
        if (request == null) {
            throw new ValidationException("request body is required");
        }
        RecommendationResult result = strategy.recommend(new RecommendationRequest(request.purpose(), request.budgetUah()), prices);
        String savedId = null;
        if (request.saveAsName() != null) {
            synchronized (this) {
                PCBuild saved = new PCBuild(newId(), request.saveAsName(), clock.instant(), clock.instant(), 0,
                        result.entries(), null);
                builds.save(saved);
                savedId = saved.getId();
            }
        }
        return new Dtos.RecommendationResponse(result, savedId);
    }

    /** FR14: proposals only; applying one is an ordinary item change with {@code expectedRevision}. */
    public UpgradeResult upgrades(String id, java.math.BigDecimal extraBudgetUah) {
        return upgrades.suggest(get(id), prices, extraBudgetUah);
    }

    public byte[] export(String id) {
        return codec.writeBuild(get(id));
    }

    /** Imports a build document under a fresh id so an import never overwrites an existing build. */
    public synchronized PCBuild importBuild(byte[] json) {
        PCBuild imported = codec.readBuild(json).build();
        PCBuild copy = new PCBuild(newId(), imported.getName(), imported.getCreatedAt(), clock.instant(), 0, imported.getEntries(),
                imported.getManualPrices());
        builds.save(copy);
        return copy;
    }

    private synchronized PCBuild mutate(String id, Long expectedRevision, Consumer<PCBuild> change) {
        PCBuild working = get(id).copy();
        if (expectedRevision != null) {
            working.requireRevision(expectedRevision);
        }
        change.accept(working);
        builds.save(working);
        return working;
    }

    /** Appends a copy suffix while staying within the 120-character name limit. */
    static String copyName(String name) {
        String suffix = " (копія)";
        int max = 120 - suffix.length();
        return (name.length() > max ? name.substring(0, max).strip() : name) + suffix;
    }

    private static String newId() {
        return "b-" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    }
}
