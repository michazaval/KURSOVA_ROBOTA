package ua.forge.core.price;

import ua.forge.core.domain.Checks;
import ua.forge.core.domain.ValidationException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

/**
 * One merchant offer for one catalog component, as observed at {@code observedAt}. Offers are kept separate from
 * components (ARCHITECTURE.md). Test fixtures may create offers, but they are never shipped as market data.
 */
public record PriceOffer(String componentId, String merchant, BigDecimal priceUah, Availability availability,
                         String productUrl, Instant observedAt) {
    public PriceOffer {
        Checks.id(componentId, "componentId");
        merchant = Checks.text(merchant, "merchant", 80);
        priceUah = Money.uah(priceUah, "priceUah");
        availability = availability == null ? Availability.UNKNOWN : availability;
        productUrl = Checks.httpsUrl(productUrl, "productUrl");
        if (productUrl == null) {
            throw new ValidationException("productUrl is required for an offer");
        }
        if (observedAt == null) {
            throw new ValidationException("observedAt is required for an offer");
        }
    }

    /**
     * PRD selection among several offers: lowest in-stock UAH offer; otherwise lowest with unknown availability;
     * otherwise lowest out-of-stock. Ties: earlier merchant name, then URL (deterministic).
     */
    public static Optional<PriceOffer> best(List<PriceOffer> offers) {
        if (offers == null || offers.isEmpty()) {
            return Optional.empty();
        }
        Comparator<PriceOffer> cheapest = Comparator.comparing(PriceOffer::priceUah)
                .thenComparing(PriceOffer::merchant).thenComparing(PriceOffer::productUrl);
        for (Availability tier : List.of(Availability.IN_STOCK, Availability.UNKNOWN, Availability.OUT_OF_STOCK)) {
            Optional<PriceOffer> best = offers.stream().filter(o -> o.availability() == tier).min(cheapest);
            if (best.isPresent()) {
                return best;
            }
        }
        return Optional.empty();
    }
}
