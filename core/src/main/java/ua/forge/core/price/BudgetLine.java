package ua.forge.core.price;

import ua.forge.core.domain.ComponentCategory;

import java.math.BigDecimal;

/** @param price null when unpriced; {@code lineTotalUah} is then null as well */
public record BudgetLine(String componentId, ComponentCategory category, int quantity, ResolvedPrice price,
                         BigDecimal lineTotalUah) {
}
