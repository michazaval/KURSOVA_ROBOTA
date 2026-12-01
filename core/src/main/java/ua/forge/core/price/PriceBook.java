package ua.forge.core.price;

import java.util.List;

/**
 * Market price lookup. LIVE offers come from the server while ONLINE; cached offers come from the last good
 * snapshot and are always treated as stale. Offline with no snapshot both lists are empty.
 */
public interface PriceBook {
    List<PriceOffer> liveOffers(String componentId);

    List<PriceOffer> cachedOffers(String componentId);

    /** No market data at all: fresh install, never online. */
    PriceBook EMPTY = new PriceBook() {
        @Override
        public List<PriceOffer> liveOffers(String componentId) {
            return List.of();
        }

        @Override
        public List<PriceOffer> cachedOffers(String componentId) {
            return List.of();
        }
    };
}
