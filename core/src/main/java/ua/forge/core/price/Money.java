package ua.forge.core.price;

import ua.forge.core.domain.ValidationException;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** UAH amounts: positive, at most 2 decimal places, at most 10 000 000. Never a double. */
public final class Money {
    public static final BigDecimal MAX_UAH = new BigDecimal("10000000");

    private Money() {
    }

    public static BigDecimal uah(BigDecimal value, String field) {
        if (value == null) {
            throw new ValidationException(field + " is required");
        }
        if (value.signum() <= 0 || value.compareTo(MAX_UAH) > 0) {
            throw new ValidationException(field + " must be in (0, " + MAX_UAH.toPlainString() + "] UAH: " + value.toPlainString());
        }
        if (value.stripTrailingZeros().scale() > 2) {
            throw new ValidationException(field + " must have at most 2 decimal places: " + value.toPlainString());
        }
        return value.setScale(2, RoundingMode.UNNECESSARY);
    }
}
