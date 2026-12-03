package ua.forge.core.search;

import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.domain.ValidationException;

import java.util.List;

/**
 * @param text           all whitespace-separated tokens must occur in id, name, manufacturer or MPN (optional)
 * @param category       restricts results to one category (optional)
 * @param filters        combined with AND
 * @param sortBy         {@code name} or any spec attribute; unknown values sort last
 * @param descending     sort direction
 * @param compatibleOnly exclude candidates that would cause a CONFLICT in the given build
 * @param limit          1..500
 */
public record SearchQuery(String text, ComponentCategory category, List<AttributeFilter> filters, String sortBy,
                          boolean descending, boolean compatibleOnly, int limit) {
    public static final int MAX_LIMIT = 500;

    public SearchQuery {
        filters = filters == null ? List.of() : List.copyOf(filters);
        if (filters.size() > 20) {
            throw new ValidationException("too many filters");
        }
        if (text != null && text.length() > 200) {
            throw new ValidationException("search text is too long");
        }
        sortBy = sortBy == null || sortBy.isBlank() ? "name" : sortBy;
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new ValidationException("limit must be in 1.." + MAX_LIMIT);
        }
    }

    public static SearchQuery all() {
        return new SearchQuery(null, null, List.of(), "name", false, false, MAX_LIMIT);
    }
}
