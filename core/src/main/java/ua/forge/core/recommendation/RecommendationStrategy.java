package ua.forge.core.recommendation;

import ua.forge.core.price.PriceBook;

/** Builds a compatible proposal for a purpose and optional budget. Implementations must be deterministic. */
public interface RecommendationStrategy {
    RecommendationResult recommend(RecommendationRequest request, PriceBook prices);
}
