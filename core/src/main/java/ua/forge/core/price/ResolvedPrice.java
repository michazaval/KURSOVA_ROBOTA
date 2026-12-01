package ua.forge.core.price;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * The unit price chosen for a component and its provenance.
 *
 * @param asOf         observedAt for LIVE/STALE offers, enteredAt for MANUAL prices
 * @param availability offer availability; UNKNOWN for manual prices
 * @param merchant     null for manual prices
 * @param productUrl   exact merchant product URL; null for manual prices
 */
public record ResolvedPrice(BigDecimal unitPriceUah, PriceSource source, Instant asOf, Availability availability,
                            String merchant, String productUrl) {
    static ResolvedPrice of(PriceOffer offer, PriceSource source) {
        return new ResolvedPrice(offer.priceUah(), source, offer.observedAt(), offer.availability(), offer.merchant(),
                offer.productUrl());
    }

    static ResolvedPrice of(ManualPrice manual) {
        return new ResolvedPrice(manual.priceUah(), PriceSource.MANUAL, manual.enteredAt(), Availability.UNKNOWN, null, null);
    }
}
