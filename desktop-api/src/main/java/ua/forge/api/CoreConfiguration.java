package ua.forge.api;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityRule;
import ua.forge.core.guide.GuideService;
import ua.forge.core.persistence.JsonBuildRepository;
import ua.forge.core.persistence.JsonCatalogRepository;
import ua.forge.core.persistence.JsonCodec;
import ua.forge.core.price.LocalPriceStore;
import ua.forge.core.recommendation.CompatibleFirstStrategy;
import ua.forge.core.recommendation.RecommendationStrategy;
import ua.forge.core.search.SearchService;
import ua.forge.core.upgrade.UpgradeAdvisor;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.util.Optional;
import java.util.stream.Collectors;

/** Wires the framework-free core into Spring. Core classes stay unaware of Spring. */
@Configuration
public class CoreConfiguration {
    static final String DEMO_SEED_RESOURCE = "/seed/catalog.sample.json";

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    JsonCodec jsonCodec() {
        return new JsonCodec();
    }

    @Bean
    JsonCatalogRepository catalogRepository(ForgeProperties props, JsonCodec codec, Clock clock,
                                            @Value("${forge.catalog-seed:/seed/catalog.json}") String seedResource) {
        Optional<byte[]> seed = resource(seedResource).or(() -> resource(DEMO_SEED_RESOURCE));
        return JsonCatalogRepository.open(props.dataDir().resolve("catalog.json"), codec, seed, clock);
    }

    @Bean
    JsonBuildRepository buildRepository(ForgeProperties props, JsonCodec codec) {
        return new JsonBuildRepository(props.dataDir().resolve("builds"), codec);
    }

    /** Offline guides and glossary; invalid or inconsistent content stops startup (it is a packaging defect). */
    @Bean
    GuideService guideService(JsonCodec codec, CompatibilityEngine engine) {
        byte[] guides = resource("/seed/guides/guides.json").orElseThrow(() -> new IllegalStateException("guides.json is not packaged"));
        byte[] glossary = resource("/seed/guides/glossary.json").orElseThrow(() -> new IllegalStateException("glossary.json is not packaged"));
        return GuideService.load(guides, glossary, engine.rules().stream().map(CompatibilityRule::id).collect(Collectors.toSet()), codec);
    }

    @Bean
    CompatibilityEngine compatibilityEngine() {
        return CompatibilityEngine.withDefaultRules();
    }

    /**
     * Local prices (PRD FR10): the curated price file shipped with the release (classpath {@code /seed/prices.csv},
     * optional) plus user CSV imports persisted in the data directory. Manual prices live in the builds.
     */
    @Bean
    LocalPriceStore priceBook(ForgeProperties props, Clock clock,
                              @Value("${forge.price-seed:/seed/prices.csv}") String seedResource) {
        return LocalPriceStore.open(resource(seedResource), props.dataDir().resolve("prices-user.csv"), clock);
    }

    @Bean
    RecommendationStrategy recommendationStrategy(JsonCatalogRepository catalog, CompatibilityEngine engine, Clock clock) {
        return new CompatibleFirstStrategy(catalog, engine, clock);
    }

    @Bean
    UpgradeAdvisor upgradeAdvisor(JsonCatalogRepository catalog, CompatibilityEngine engine, Clock clock) {
        return new UpgradeAdvisor(catalog, engine, clock);
    }

    @Bean
    SearchService searchService(JsonCatalogRepository catalog, CompatibilityEngine engine) {
        return new SearchService(catalog, engine);
    }

    private static Optional<byte[]> resource(String name) {
        try (InputStream in = CoreConfiguration.class.getResourceAsStream(name)) {
            return in == null ? Optional.empty() : Optional.of(in.readAllBytes());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
