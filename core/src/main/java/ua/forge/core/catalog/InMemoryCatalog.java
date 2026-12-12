package ua.forge.core.catalog;

import ua.forge.core.domain.Component;
import ua.forge.core.domain.ValidationException;

import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Перевірений стан каталогу в пам’яті зі змінами «копія під час запису». Реалізації зі збереженням успадковують клас і
 * записують новий знімок до того, як він стане видимим, тому невдалий запис лишає старий стан.
 */
public class InMemoryCatalog implements CatalogRepository {
    private volatile Map<String, Component> components;

    public InMemoryCatalog(Collection<? extends Component> initial) {
        this.components = indexUnique(initial);
    }

    @Override
    public List<Component> findAll() {
        return List.copyOf(components.values());
    }

    @Override
    public Optional<Component> findById(String id) {
        return Optional.ofNullable(id == null ? null : components.get(id));
    }

    @Override
    public synchronized void add(Component component) {
        if (components.containsKey(component.getId())) {
            throw new DuplicateIdException(component.getId());
        }
        Map<String, Component> next = new LinkedHashMap<>(components);
        next.put(component.getId(), component);
        commit(next);
    }

    @Override
    public synchronized void update(Component component) {
        Component existing = components.get(component.getId());
        if (existing == null) {
            throw new NotFoundException("Component", component.getId());
        }
        requireSameCategory(existing, component);
        Map<String, Component> next = new LinkedHashMap<>(components);
        next.put(component.getId(), component);
        commit(next);
    }

    @Override
    public synchronized boolean delete(String id) {
        if (!components.containsKey(id)) {
            return false;
        }
        Map<String, Component> next = new LinkedHashMap<>(components);
        next.remove(id);
        commit(next);
        return true;
    }

    @Override
    public synchronized int importAll(Collection<? extends Component> batch, ImportMode mode) {
        indexUnique(batch); // rejects duplicates inside the batch itself
        Map<String, Component> next = new LinkedHashMap<>(components);
        for (Component component : batch) {
            Component existing = next.get(component.getId());
            if (existing != null) {
                if (mode == ImportMode.ADD_ONLY) {
                    throw new DuplicateIdException(component.getId());
                }
                requireSameCategory(existing, component);
            }
            next.put(component.getId(), component);
        }
        commit(next);
        return batch.size();
    }

    /** Спершу зберігає, потім публікує. Підкласи перевизначають {@link #persist(List)}; виняток скасовує зміну. */
    private void commit(Map<String, Component> next) {
        persist(List.copyOf(next.values()));
        this.components = next;
    }

    protected void persist(List<Component> snapshot) {
        // in-memory only
    }

    private static void requireSameCategory(Component existing, Component replacement) {
        if (existing.category() != replacement.category()) {
            throw new ValidationException("Component " + existing.getId() + " is " + existing.category()
                    + " and cannot be replaced by " + replacement.category());
        }
    }

    private static Map<String, Component> indexUnique(Collection<? extends Component> list) {
        Map<String, Component> map = new LinkedHashMap<>();
        Set<String> seen = new HashSet<>();
        for (Component component : list) {
            if (component == null) {
                throw new ValidationException("Catalog contains a null component");
            }
            if (!seen.add(component.getId())) {
                throw new DuplicateIdException(component.getId());
            }
            map.put(component.getId(), component);
        }
        return map;
    }
}
