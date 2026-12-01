package ua.forge.api;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.persistence.JsonBuildRepository;
import ua.forge.core.persistence.JsonCatalogRepository;
import ua.forge.core.persistence.JsonCodec;
import ua.forge.core.price.PriceBook;
import ua.forge.core.recommendation.CompatibleFirstStrategy;
import ua.forge.core.recommendation.RecommendationStrategy;
import ua.forge.core.search.SearchService;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.util.Optional;

/** Wires the framework-free core into Spring. Core classes stay unaware of Spring. */
@Configuration
public class CoreConfiguration {
    static final String SEED_RESOURCE = "/seed/catalog.sample.json";

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    JsonCodec jsonCodec() {
        return new JsonCodec();
    }

    @Bean
    JsonCatalogRepository catalogRepository(ForgeProperties props, JsonCodec codec, Clock clock) {
        return JsonCatalogRepository.open(props.dataDir().resolve("catalog.json"), codec, seed(), clock);
    }

    @Bean
    JsonBuildRepository buildRepository(ForgeProperties props, JsonCodec codec) {
        return new JsonBuildRepository(props.dataDir().resolve("builds"), codec);
    }

    @Bean
    CompatibilityEngine compatibilityEngine() {
        return CompatibilityEngine.withDefaultRules();
    }

    /** Market prices: none until the server snapshot (FR10/FR12c) exists; manual prices live in builds. */
    @Bean
    PriceBook priceBook() {
        return PriceBook.EMPTY;
    }

    @Bean
    RecommendationStrategy recommendationStrategy(JsonCatalogRepository catalog, CompatibilityEngine engine) {
        return new CompatibleFirstStrategy(catalog, engine);
    }

    @Bean
    SearchService searchService(JsonCatalogRepository catalog, CompatibilityEngine engine) {
        return new SearchService(catalog, engine);
    }

    private static Optional<byte[]> seed() {
        try (InputStream in = CoreConfiguration.class.getResourceAsStream(SEED_RESOURCE)) {
            return in == null ? Optional.empty() : Optional.of(in.readAllBytes());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
