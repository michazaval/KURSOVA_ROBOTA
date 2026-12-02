package ua.forge.core.persistence;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import ua.forge.core.Fixtures;
import ua.forge.core.domain.GraphicsCard;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

/** P2-2 and P2-7 of the PR #6 review. */
class StrictJsonRegressionTest {
    final JsonCodec codec = new JsonCodec();

    static String gpu(String fields) {
        return "{\"schemaVersion\":1,\"components\":[{\"category\":\"GPU\",\"id\":\"t-g\",\"name\":\"G\",\"manufacturer\":\"T\"" + fields + "}]}";
    }

    @Test
    void numericFieldsRejectFloatsStringsAndEmptyStrings() {
        assertThrows(DataFormatException.class, () -> codec.readCatalog(gpu(",\"lengthMm\":330.9").getBytes()));
        assertThrows(DataFormatException.class, () -> codec.readCatalog(gpu(",\"lengthMm\":\"331\"").getBytes()));
        assertThrows(DataFormatException.class, () -> codec.readCatalog(gpu(",\"lengthMm\":\"\"").getBytes()));
        assertThrows(DataFormatException.class, () -> codec.readCatalog(gpu(",\"lengthMm\":true").getBytes()));
        assertEquals(331, ((GraphicsCard) codec.readCatalog(gpu(",\"lengthMm\":331").getBytes()).components().getFirst()).getLengthMm());
    }

    @Test
    void textAndBooleanFieldsRejectOtherShapes() {
        assertThrows(DataFormatException.class, () -> codec.readCatalog(gpu(",\"gpuChip\":42").getBytes()));
        assertThrows(DataFormatException.class, () -> codec.readCatalog(
                "{\"schemaVersion\":1,\"components\":[{\"category\":\"CPU\",\"id\":\"t-c\",\"name\":\"C\",\"manufacturer\":\"T\",\"integratedGraphics\":1}]}".getBytes()));
        assertThrows(DataFormatException.class, () -> codec.readCatalog(
                "{\"schemaVersion\":1,\"components\":[{\"category\":\"CPU\",\"id\":\"t-c\",\"name\":\"C\",\"manufacturer\":\"T\",\"integratedGraphics\":\"true\"}]}".getBytes()));
    }

    @Test
    void duplicateKeysAreRejected() {
        assertThrows(DataFormatException.class, () -> codec.readCatalog(gpu(",\"id\":\"t-other\"").getBytes()));
        assertThrows(DataFormatException.class, () -> codec.readCatalog("{\"schemaVersion\":1,\"schemaVersion\":1,\"components\":[]}".getBytes()));
    }

    @Test
    void enumsAcceptNamesOnly() {
        String base = "{\"schemaVersion\":1,\"components\":[{\"category\":\"STORAGE\",\"id\":\"t-s\",\"name\":\"S\",\"manufacturer\":\"T\",\"storageInterface\":";
        assertDoesNotThrow(() -> codec.readCatalog((base + "\"NVME_M2\"}]}").getBytes()));
        assertThrows(DataFormatException.class, () -> codec.readCatalog((base + "0}]}").getBytes()));
        assertThrows(DataFormatException.class, () -> codec.readCatalog((base + "\"PCIE\"}]}").getBytes()));
    }

    @Test
    void freshCatalogHasBackupSoCorruptionRightAfterInstallIsRecoverable(@TempDir Path dir) throws Exception {
        Clock clock = Clock.fixed(Instant.parse("2026-12-01T10:00:00Z"), ZoneOffset.UTC);
        Path file = dir.resolve("catalog.json");
        byte[] seed = codec.writeCatalog(new CatalogDocument(1, Fixtures.catalog()));
        JsonCatalogRepository.open(file, codec, Optional.of(seed), clock);
        assertTrue(Files.exists(AtomicFiles.backupOf(file)));

        Files.writeString(file, "{ broken", StandardCharsets.UTF_8);
        JsonCatalogRepository recovered = JsonCatalogRepository.open(file, codec, Optional.of(seed), clock);
        assertTrue(recovered.recoveryNote().isPresent());
        assertEquals(Fixtures.catalog().size(), recovered.findAll().size());
    }
}
