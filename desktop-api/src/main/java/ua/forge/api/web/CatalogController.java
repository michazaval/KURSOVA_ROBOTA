package ua.forge.api.web;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import ua.forge.api.dto.Dtos.ImportResponse;
import ua.forge.api.dto.Dtos.SearchResponse;
import ua.forge.api.service.BuildService;
import ua.forge.core.catalog.ImportMode;
import ua.forge.core.catalog.NotFoundException;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.persistence.CatalogDocument;
import ua.forge.core.persistence.JsonCatalogRepository;
import ua.forge.core.persistence.JsonCodec;
import ua.forge.core.search.AttributeFilter;
import ua.forge.core.search.SearchQuery;
import ua.forge.core.search.SearchResult;
import ua.forge.core.search.SearchService;

import java.util.ArrayList;
import java.util.List;

/**
 * Catalog search and CRUD. Component bodies are parsed with the strict core codec (unknown fields rejected,
 * {@code category} discriminator required) rather than the lenient framework mapper.
 */
@RestController
@RequestMapping("/api/v1/catalog")
public class CatalogController {
    private final JsonCatalogRepository catalog;
    private final SearchService search;
    private final BuildService builds;
    private final JsonCodec codec;

    public CatalogController(JsonCatalogRepository catalog, SearchService search, BuildService builds, JsonCodec codec) {
        this.catalog = catalog;
        this.search = search;
        this.builds = builds;
        this.codec = codec;
    }

    /**
     * @param range repeated {@code attribute:min:max}, either bound may be empty, e.g. {@code lengthMm::330}
     * @param eq    repeated {@code attribute:value}, e.g. {@code socket:AM5}
     */
    @GetMapping("/components")
    public SearchResponse search(@RequestParam(required = false) String q,
                                 @RequestParam(required = false) ComponentCategory category,
                                 @RequestParam(required = false) List<String> range,
                                 @RequestParam(required = false) List<String> eq,
                                 @RequestParam(required = false) String sort,
                                 @RequestParam(defaultValue = "false") boolean desc,
                                 @RequestParam(required = false) String compatibleWith,
                                 @RequestParam(defaultValue = "100") int limit) {
        List<AttributeFilter> filters = new ArrayList<>();
        if (range != null) {
            range.forEach(r -> filters.add(parseRange(r)));
        }
        if (eq != null) {
            eq.forEach(e -> filters.add(parseEquals(e)));
        }
        PCBuild build = compatibleWith == null ? null : builds.get(compatibleWith);
        SearchResult result = search.search(new SearchQuery(q, category, filters, sort, desc, build != null, limit), build);
        return new SearchResponse(result.items(), result.total());
    }

    @GetMapping("/components/{id}")
    public Component get(@PathVariable String id) {
        return catalog.findById(id).orElseThrow(() -> new NotFoundException("Component", id));
    }

    @PostMapping(value = "/components", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Component> create(@RequestBody byte[] body) {
        Component component = codec.readComponent(body);
        catalog.add(component);
        return ResponseEntity.status(HttpStatus.CREATED).body(component);
    }

    @PutMapping(value = "/components/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Component update(@PathVariable String id, @RequestBody byte[] body) {
        Component component = codec.readComponent(body);
        if (!component.getId().equals(id)) {
            throw new ValidationException("Body id " + component.getId() + " does not match path id " + id);
        }
        catalog.update(component);
        return component;
    }

    @DeleteMapping("/components/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        if (!catalog.delete(id)) {
            throw new NotFoundException("Component", id);
        }
        return ResponseEntity.noContent().build();
    }

    /** Imports a catalog document ({@code schemaVersion}, {@code components}) atomically. */
    @PostMapping(value = "/import", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ImportResponse importCatalog(@RequestParam(defaultValue = "ADD_ONLY") ImportMode mode, @RequestBody byte[] body) {
        CatalogDocument doc = codec.readCatalog(body);
        int imported = catalog.importAll(doc.components(), mode);
        return new ImportResponse(imported, catalog.findAll().size());
    }

    @GetMapping(value = "/export", produces = MediaType.APPLICATION_JSON_VALUE)
    public byte[] export() {
        return codec.writeCatalog(new CatalogDocument(JsonCodec.CATALOG_SCHEMA_VERSION, catalog.findAll()));
    }

    static AttributeFilter parseRange(String spec) {
        String[] parts = spec.split(":", -1);
        if (parts.length != 3) {
            throw new ValidationException("range must be attribute:min:max, got " + spec);
        }
        return new AttributeFilter.Range(parts[0], number(parts[1], spec), number(parts[2], spec));
    }

    static AttributeFilter parseEquals(String spec) {
        int colon = spec.indexOf(':');
        if (colon <= 0) {
            throw new ValidationException("eq must be attribute:value, got " + spec);
        }
        return new AttributeFilter.Equals(spec.substring(0, colon), spec.substring(colon + 1));
    }

    private static Double number(String text, String spec) {
        if (text.isBlank()) {
            return null;
        }
        try {
            double value = Double.parseDouble(text);
            if (!Double.isFinite(value)) {
                throw new NumberFormatException();
            }
            return value;
        } catch (NumberFormatException e) {
            throw new ValidationException("range bound is not a number in " + spec);
        }
    }
}
