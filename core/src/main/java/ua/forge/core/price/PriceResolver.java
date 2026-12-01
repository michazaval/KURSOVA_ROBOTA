package ua.forge.core.price;

import java.util.Optional;

/** Applies the PRD price precedence: live offer &gt; manual price &gt; cached snapshot &gt; unknown. */
public final class PriceResolver {
    private final PriceBook book;

    public PriceResolver(PriceBook book) {
        this.book = book;
    }

    public Optional<ResolvedPrice> resolve(String componentId, ManualPrice manual) {
        Optional<PriceOffer> live = PriceOffer.best(book.liveOffers(componentId));
        if (live.isPresent()) {
            return Optional.of(ResolvedPrice.of(live.get(), PriceSource.LIVE));
        }
        if (manual != null) {
            return Optional.of(ResolvedPrice.of(manual));
        }
        return PriceOffer.best(book.cachedOffers(componentId)).map(o -> ResolvedPrice.of(o, PriceSource.STALE));
    }
}
