package ua.forge.core.price;

import java.time.Clock;
import java.util.Comparator;
import java.util.Optional;

/**
 * Applies the PRD price precedence: LIVE &gt; MANUAL &gt; LOCAL &gt; STALE &gt; unknown. Among LOCAL rows the lowest
 * price across sellers is used (the store keeps only the latest row per seller); ties go to the earlier seller name.
 */
public final class PriceResolver {
    private final PriceBook book;
    private final Clock clock;

    public PriceResolver(PriceBook book) {
        this(book, Clock.systemUTC());
    }

    public PriceResolver(PriceBook book, Clock clock) {
        this.book = book;
        this.clock = clock;
    }

    public Optional<ResolvedPrice> resolve(String componentId, ManualPrice manual) {
        Optional<PriceOffer> live = PriceOffer.best(book.liveOffers(componentId));
        if (live.isPresent()) {
            return Optional.of(ResolvedPrice.of(live.get(), PriceSource.LIVE));
        }
        if (manual != null) {
            return Optional.of(ResolvedPrice.of(manual));
        }
        Optional<ResolvedPrice> local = book.localPrices(componentId).stream()
                .min(Comparator.comparing(LocalPrice::priceUah).thenComparing(LocalPrice::seller))
                .map(p -> ResolvedPrice.of(p, clock.instant()));
        if (local.isPresent()) {
            return local;
        }
        return PriceOffer.best(book.cachedOffers(componentId)).map(o -> ResolvedPrice.of(o, PriceSource.STALE));
    }
}
