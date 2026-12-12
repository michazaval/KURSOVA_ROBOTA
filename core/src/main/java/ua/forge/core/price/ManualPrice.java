package ua.forge.core.price;

import ua.forge.core.domain.ValidationException;

import java.math.BigDecimal;
import java.time.Instant;

/** A user-entered unit price, stored with the build and always labeled "manual" with its entry time. */
public record ManualPrice(BigDecimal priceUah, Instant enteredAt) {
    public ManualPrice {
        priceUah = Money.uah(priceUah, "priceUah");
        if (enteredAt == null) {
            throw new ValidationException("enteredAt is required");
        }
    }
}
