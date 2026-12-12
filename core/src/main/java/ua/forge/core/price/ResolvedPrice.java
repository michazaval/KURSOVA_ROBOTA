package ua.forge.core.price;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

/**
 * The unit price chosen for a component and its provenance.
 *
 * @param asOf             observedAt (LOCAL: start of the observation day, UTC; LIVE/STALE: offer time) or enteredAt (MANUAL)
 * @param availability     LIVE/STALE offers only; null for LOCAL and MANUAL (no availability label is shown)
 * @param merchant         seller of the offer/file row; null for MANUAL prices
 * @param productUrl       exact product URL; null for MANUAL prices and URL-less user CSV rows
 * @param possiblyOutdated LOCAL price older than 30 days ("може бути неактуальною")
 */
public record ResolvedPrice(BigDecimal unitPriceUah, PriceSource source, Instant asOf, Availability availability,
                            String merchant, String productUrl, boolean possiblyOutdated) {
    public static final int OUTDATED_AFTER_DAYS = 30;

    static ResolvedPrice of(PriceOffer offer, PriceSource source) {
        return new ResolvedPrice(offer.priceUah(), source, offer.observedAt(), offer.availability(), offer.merchant(),
                offer.productUrl(), false);
    }

    static ResolvedPrice of(ManualPrice manual) {
        return new ResolvedPrice(manual.priceUah(), PriceSource.MANUAL, manual.enteredAt(), null, null, null, false);
    }

    static ResolvedPrice of(LocalPrice local, Instant now) {
        boolean outdated = local.observedAt().isBefore(LocalDate.ofInstant(now, ZoneOffset.UTC).minusDays(OUTDATED_AFTER_DAYS));
        return new ResolvedPrice(local.priceUah(), PriceSource.LOCAL, local.observedAt().atStartOfDay().toInstant(ZoneOffset.UTC),
                null, local.seller(), local.url(), outdated);
    }
}
