package ua.forge.core.price;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** TEST-ONLY price fixtures. These prices are synthetic and never shipped or shown as market data (PRD FR09). */
public final class TestPriceBook implements PriceBook {
    public static final String TEST_URL = "https://test.invalid/fixture/";
    private final Map<String, List<PriceOffer>> live = new HashMap<>();
    private final Map<String, List<PriceOffer>> cached = new HashMap<>();
    private final Map<String, List<LocalPrice>> local = new HashMap<>();

    public TestPriceBook local(LocalPrice price) {
        local.computeIfAbsent(price.componentId(), k -> new ArrayList<>()).add(price);
        return this;
    }

    @Override
    public List<LocalPrice> localPrices(String componentId) {
        return local.getOrDefault(componentId, List.of());
    }

    public TestPriceBook live(PriceOffer offer) {
        live.computeIfAbsent(offer.componentId(), k -> new ArrayList<>()).add(offer);
        return this;
    }

    public TestPriceBook cached(PriceOffer offer) {
        cached.computeIfAbsent(offer.componentId(), k -> new ArrayList<>()).add(offer);
        return this;
    }

    @Override
    public List<PriceOffer> liveOffers(String componentId) {
        return live.getOrDefault(componentId, List.of());
    }

    @Override
    public List<PriceOffer> cachedOffers(String componentId) {
        return cached.getOrDefault(componentId, List.of());
    }
}
