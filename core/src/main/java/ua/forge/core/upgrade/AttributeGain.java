package ua.forge.core.upgrade;

import java.math.BigDecimal;

/**
 * Change of one compared catalog attribute.
 *
 * @param attribute catalog attribute name, e.g. {@code cores}
 * @param labelUk   Ukrainian label for the user
 * @param percent   relative change in percent, one decimal; zero when the value stays the same
 */
public record AttributeGain(String attribute, String labelUk, BigDecimal from, BigDecimal to, BigDecimal percent) {
}
