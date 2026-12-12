package ua.forge.core.recommendation;

import ua.forge.core.price.PriceBook;

/**
 * Стратегія підбору: пропонує сумісну збірку під призначення та необов’язковий бюджет. Реалізації мають бути
 * детермінованими.
 */
public interface RecommendationStrategy {
    /** Не змінює збережених даних; якщо повної збірки немає, причини пояснено в примітках результату. */
    RecommendationResult recommend(RecommendationRequest request, PriceBook prices);
}
