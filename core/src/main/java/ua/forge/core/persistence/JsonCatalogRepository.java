package ua.forge.core.persistence;

import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.domain.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.util.List;
import java.util.Optional;

/**
 * Каталог у JSON-файлі (успадковує {@link InMemoryCatalog}). Кожна зміна атомарно записує повний знімок.
 * Пошкоджений під час запуску файл відкладається, а дані беруться з резервної копії; якщо придатної копії немає,
 * відкриття завершується помилкою, а не порожнім каталогом.
 */
public final class JsonCatalogRepository extends InMemoryCatalog {
    private final Path file;
    private final JsonCodec codec;
    private final String recoveryNote;

    private JsonCatalogRepository(Path file, JsonCodec codec, List<Component> initial, String recoveryNote) {
        super(initial);
        this.file = file;
        this.codec = codec;
        this.recoveryNote = recoveryNote;
    }

    /** Відкриває наявний файл каталогу або створює його з {@code seed}, якщо файлу ще немає. */
    public static JsonCatalogRepository open(Path file, JsonCodec codec, Optional<byte[]> seed, Clock clock) {
        if (!Files.exists(file)) {
            List<Component> initial = seed.map(bytes -> codec.readCatalog(bytes).components()).orElse(List.of());
            JsonCatalogRepository repo = new JsonCatalogRepository(file, codec, initial, null);
            repo.persist(initial);
            // A backup exists from the first start, so a later corruption is always recoverable.
            AtomicFiles.writeBackup(file, read(file));
            return repo;
        }
        try {
            return new JsonCatalogRepository(file, codec, codec.readCatalog(read(file)).components(), null);
        } catch (DataFormatException primaryFailure) {
            Path backup = AtomicFiles.backupOf(file);
            if (!Files.exists(backup)) {
                throw primaryFailure;
            }
            List<Component> recovered;
            try {
                recovered = codec.readCatalog(read(backup)).components();
            } catch (DataFormatException backupFailure) {
                primaryFailure.addSuppressed(backupFailure);
                throw primaryFailure;
            }
            Path quarantine = file.resolveSibling(file.getFileName() + ".corrupt-" + clock.millis());
            try {
                Files.move(file, quarantine, StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException e) {
                throw new StorageException("cannot quarantine corrupted catalog " + file, e);
            }
            JsonCatalogRepository repo = new JsonCatalogRepository(file, codec, recovered,
                    "Catalog file was corrupted (" + primaryFailure.getMessage() + "); restored from backup, original kept as "
                            + quarantine.getFileName());
            repo.persist(recovered);
            return repo;
        }
    }

    /** Непорожньо, якщо під час запуску довелося відновлюватися з копії; про це варто сказати користувачу. */
    public Optional<String> recoveryNote() {
        return Optional.ofNullable(recoveryNote);
    }

    @Override
    protected void persist(List<Component> snapshot) {
        AtomicFiles.write(file, codec.writeCatalog(new CatalogDocument(JsonCodec.CATALOG_SCHEMA_VERSION, snapshot)), true);
    }

    static byte[] read(Path path) {
        try {
            if (Files.size(path) > JsonCodec.MAX_DOCUMENT_BYTES) {
                throw new DataFormatException(path + " exceeds " + JsonCodec.MAX_DOCUMENT_BYTES + " bytes");
            }
            return Files.readAllBytes(path);
        } catch (IOException e) {
            throw new StorageException("cannot read " + path, e);
        }
    }
}
