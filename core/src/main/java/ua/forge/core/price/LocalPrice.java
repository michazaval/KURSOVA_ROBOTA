package ua.forge.core.price;

import ua.forge.core.domain.Checks;
import ua.forge.core.domain.ValidationException;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * One row of a local price file (PRD FR10): UAH price recorded from a public store page on {@code observedAt}.
 * LOCAL prices carry no availability. {@code url} is required in the shipped file and optional in user CSVs.
 */
public record LocalPrice(String componentId, BigDecimal priceUah, String seller, String url, LocalDate observedAt) {
    public LocalPrice {
        Checks.id(componentId, "componentId");
        priceUah = Money.uah(priceUah, "priceUah");
        seller = Checks.text(seller, "seller", 80);
        url = Checks.httpsUrl(url, "url");
        if (observedAt == null) {
            throw new ValidationException("observedAt is required");
        }
    }
}
