package ua.forge.core.recommendation;

import ua.forge.core.domain.ValidationException;
import ua.forge.core.price.Money;

import java.math.BigDecimal;

/** @param budgetUah optional; without known prices it never filters or ranks candidates */
public record RecommendationRequest(Purpose purpose, BigDecimal budgetUah) {
    public RecommendationRequest {
        if (purpose == null) {
            throw new ValidationException("purpose is required");
        }
        budgetUah = budgetUah == null ? null : Money.uah(budgetUah, "budgetUah");
    }
}
