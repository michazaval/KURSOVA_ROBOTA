package ua.forge.core.catalog;

import ua.forge.core.domain.Component;
import ua.forge.core.domain.ComponentCategory;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Catalog storage abstraction; JSON is the P0 implementation. All mutations are validated and all-or-nothing. */
public interface CatalogRepository {
    List<Component> findAll();

    Optional<Component> findById(String id);

    default List<Component> findByCategory(ComponentCategory category) {
        return findAll().stream().filter(c -> c.category() == category).toList();
    }

    /** Adds a new component; fails with {@link DuplicateIdException} if the id exists. */
    void add(Component component);

    /** Replaces an existing component with the same id and category. */
    void update(Component component);

    boolean delete(String id);

    /** Imports a batch atomically: either every component is applied or none. Returns the number applied. */
    int importAll(Collection<? extends Component> components, ImportMode mode);
}
