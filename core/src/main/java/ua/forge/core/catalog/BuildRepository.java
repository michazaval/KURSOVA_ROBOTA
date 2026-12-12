package ua.forge.core.catalog;

import ua.forge.core.domain.PCBuild;

import java.util.List;
import java.util.Optional;

/** Репозиторій збірок користувача. */
public interface BuildRepository {
    List<PCBuild> findAll();

    Optional<PCBuild> findById(String id);

    /** Додає збірку або замінює збірку з тим самим id. */
    void save(PCBuild build);

    boolean delete(String id);
}
