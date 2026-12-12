package ua.forge.core.catalog;

import ua.forge.core.domain.Component;
import ua.forge.core.domain.ComponentCategory;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Репозиторій каталогу: відділяє предметну логіку від способу зберігання. Кожна зміна перевіряється і є «усе або
 * нічого».
 */
public interface CatalogRepository {
    List<Component> findAll();

    Optional<Component> findById(String id);

    default List<Component> findByCategory(ComponentCategory category) {
        return findAll().stream().filter(c -> c.category() == category).toList();
    }

    /** Додає компонент; якщо id уже є, кидає {@link DuplicateIdException}. */
    void add(Component component);

    /** Замінює наявний компонент із тим самим id і категорією. */
    void update(Component component);

    boolean delete(String id);

    /** Атомарний імпорт: застосовуються всі компоненти або жоден. Повертає кількість застосованих. */
    int importAll(Collection<? extends Component> components, ImportMode mode);
}
