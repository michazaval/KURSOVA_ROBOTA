package ua.forge.core.price;

import java.util.List;

/**
 * Price lookup. Release: {@link #localPrices} only. {@link #liveOffers} and {@link #cachedOffers} are the bonus B1
 * extension points (live adapter and its cached snapshot) and are empty in the offline release.
 */
public interface PriceBook {
    List<LocalPrice> localPrices(String componentId);

    default List<PriceOffer> liveOffers(String componentId) {
        return List.of();
    }

    default List<PriceOffer> cachedOffers(String componentId) {
        return List.of();
    }

    /** No price data at all: fresh install without a price file. */
    PriceBook EMPTY = componentId -> List.of();
}
