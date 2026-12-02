package ua.forge.core.catalog;

import ua.forge.core.domain.PCBuild;

import java.util.List;
import java.util.Optional;

public interface BuildRepository {
    List<PCBuild> findAll();

    Optional<PCBuild> findById(String id);

    /** Inserts or replaces the build with the same id. */
    void save(PCBuild build);

    boolean delete(String id);
}
