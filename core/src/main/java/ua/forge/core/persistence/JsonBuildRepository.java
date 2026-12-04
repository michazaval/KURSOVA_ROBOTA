package ua.forge.core.persistence;

import ua.forge.core.catalog.BuildRepository;
import ua.forge.core.domain.PCBuild;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Репозиторій збірок: один JSON-файл на збірку ({@code <id>.json}). Пошкоджений файл не заважає завантажити інші; про
 * нього повідомляє {@link #loadProblems()}, а сам файл лишається без змін.
 */
public final class JsonBuildRepository implements BuildRepository {
    private final Path directory;
    private final JsonCodec codec;
    private final Map<String, PCBuild> builds = new ConcurrentHashMap<>();
    private final List<String> loadProblems = new ArrayList<>();

    public JsonBuildRepository(Path directory, JsonCodec codec) {
        this.directory = directory;
        this.codec = codec;
        load();
    }

    private void load() {
        try {
            Files.createDirectories(directory);
            try (DirectoryStream<Path> files = Files.newDirectoryStream(directory, "*.json")) {
                for (Path file : files) {
                    try {
                        PCBuild build = codec.readBuild(JsonCatalogRepository.read(file)).build();
                        if (!file.getFileName().toString().equals(build.getId() + ".json")) {
                            throw new DataFormatException("file name does not match build id " + build.getId());
                        }
                        builds.put(build.getId(), build);
                    } catch (DataFormatException | StorageException e) {
                        loadProblems.add(file.getFileName() + ": " + e.getMessage());
                    }
                }
            }
        } catch (IOException e) {
            throw new StorageException("cannot read builds directory " + directory, e);
        }
    }

    public List<String> loadProblems() {
        return List.copyOf(loadProblems);
    }

    @Override
    public List<PCBuild> findAll() {
        return builds.values().stream().sorted(Comparator.comparing(PCBuild::getUpdatedAt).reversed()
                .thenComparing(PCBuild::getId)).toList();
    }

    @Override
    public Optional<PCBuild> findById(String id) {
        return Optional.ofNullable(id == null ? null : builds.get(id));
    }

    @Override
    public synchronized void save(PCBuild build) {
        AtomicFiles.write(fileOf(build.getId()), codec.writeBuild(build), true);
        builds.put(build.getId(), build);
    }

    @Override
    public synchronized boolean delete(String id) {
        if (!builds.containsKey(id)) {
            return false;
        }
        try {
            // Delete on disk first: if it fails, memory still matches disk and the error is reported.
            Files.deleteIfExists(fileOf(id));
        } catch (IOException e) {
            throw new StorageException("cannot delete build " + id, e);
        }
        builds.remove(id);
        try {
            Files.deleteIfExists(AtomicFiles.backupOf(fileOf(id)));
        } catch (IOException ignored) {
            // stale backup only; it is never loaded because it does not end with .json
        }
        return true;
    }

    /** Id is validated by {@link ua.forge.core.domain.Checks#ID_PATTERN}, so it cannot escape the directory. */
    private Path fileOf(String id) {
        Path file = directory.resolve(id + ".json").normalize();
        if (!file.getParent().equals(directory.normalize())) {
            throw new IllegalArgumentException("invalid build id " + id);
        }
        return file;
    }
}
