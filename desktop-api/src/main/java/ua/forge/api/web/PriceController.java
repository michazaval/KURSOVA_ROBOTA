package ua.forge.api.web;

import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ua.forge.api.dto.Dtos.PriceImportResponse;
import ua.forge.api.dto.Dtos.PriceListing;
import ua.forge.api.dto.Dtos.PriceRows;
import ua.forge.core.catalog.NotFoundException;
import ua.forge.core.persistence.JsonCatalogRepository;
import ua.forge.core.price.LocalPrice;
import ua.forge.core.price.LocalPriceStore;
import ua.forge.core.price.PriceResolver;
import ua.forge.core.price.ResolvedPrice;

import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Local prices (PRD FR10): the best known unit price per component with source and date, and CSV import.
 * Manual per-build prices are edited through the build endpoints.
 */
@RestController
@RequestMapping("/api/v1/prices")
public class PriceController {
    private final LocalPriceStore store;
    private final JsonCatalogRepository catalog;
    private final Clock clock;

    public PriceController(LocalPriceStore store, JsonCatalogRepository catalog, Clock clock) {
        this.store = store;
        this.catalog = catalog;
        this.clock = clock;
    }

    /** Best LOCAL price per priced catalog component (manual prices belong to builds and are not included). */
    @GetMapping
    public PriceListing listing() {
        PriceResolver resolver = new PriceResolver(store, clock);
        Map<String, ResolvedPrice> best = new LinkedHashMap<>();
        for (String id : store.pricedComponentIds()) {
            if (catalog.findById(id).isPresent()) {
                resolver.resolve(id, null).ifPresent(p -> best.put(id, p));
            }
        }
        return new PriceListing(store.rowCount(), best.size(), best);
    }

    @GetMapping("/{componentId}")
    public PriceRows rows(@PathVariable String componentId) {
        if (catalog.findById(componentId).isEmpty()) {
            throw new NotFoundException("Component", componentId);
        }
        java.util.List<LocalPrice> rows = store.localPrices(componentId);
        ResolvedPrice best = new PriceResolver(store, clock).resolve(componentId, null).orElse(null);
        return new PriceRows(componentId, best, rows);
    }

    /**
     * Imports a user CSV ({@code componentId;priceUah;seller;url;observedAt}); all-or-nothing. A later
     * {@code observedAt} replaces an older row of the same component and seller.
     */
    @PostMapping(value = "/import", consumes = {"text/csv", MediaType.TEXT_PLAIN_VALUE, MediaType.APPLICATION_OCTET_STREAM_VALUE})
    public PriceImportResponse importCsv(@RequestBody byte[] body) {
        int imported = store.importCsv(body, id -> catalog.findById(id).isPresent());
        return new PriceImportResponse(imported, store.rowCount());
    }
}
