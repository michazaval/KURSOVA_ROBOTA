package ua.forge.core.price;

import java.util.List;

/**
 * Джерело цін (у PRD — {@code PriceProvider}). У релізі є лише {@link #localPrices}. {@link #liveOffers} і
 * {@link #cachedOffers} — точки розширення бонусу B1 (живий адаптер і його кеш), в офлайн-релізі вони порожні.
 */
public interface PriceBook {
    /** Локальні ціни компонента з файлу та імпорту; порожній список — ціна невідома. */
    List<LocalPrice> localPrices(String componentId);

    default List<PriceOffer> liveOffers(String componentId) {
        return List.of();
    }

    default List<PriceOffer> cachedOffers(String componentId) {
        return List.of();
    }

    /** Жодних цін: чиста інсталяція без файлу цін. */
    PriceBook EMPTY = componentId -> List.of();
}
