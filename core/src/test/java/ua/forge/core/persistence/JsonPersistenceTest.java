package ua.forge.core.persistence;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import ua.forge.core.Fixtures;
import ua.forge.core.catalog.DuplicateIdException;
import ua.forge.core.catalog.ImportMode;
import ua.forge.core.domain.*;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class JsonPersistenceTest {
    final JsonCodec codec = new JsonCodec();
    final Clock clock = Clock.fixed(Instant.parse("2026-12-01T10:00:00Z"), ZoneOffset.UTC);
    final Instant now = clock.instant();

    @TempDir
    Path dir;

    byte[] seed() {
        return codec.writeCatalog(new CatalogDocument(1, Fixtures.catalog()));
    }

    @Test
    void catalogRoundTripPreservesEveryTypedField() {
        CatalogDocument doc = codec.readCatalog(seed());
        assertEquals(Fixtures.catalog().size(), doc.components().size());
        for (int i = 0; i < doc.components().size(); i++) {
            Component expected = Fixtures.catalog().get(i);
            Component actual = doc.components().get(i);
            assertEquals(expected.getClass(), actual.getClass());
            assertEquals(expected.specs(), actual.specs());
            assertEquals(expected.getId(), actual.getId());
        }
        GraphicsCard gpu = (GraphicsCard) doc.components().stream().filter(c -> c.getId().equals("t-gpu-mid")).findFirst().orElseThrow();
        assertEquals(2, gpu.getPowerConnectors().get(PowerConnector.PCIE_8PIN));
        Motherboard board = (Motherboard) doc.components().stream().filter(c -> c.getId().equals("t-mb-am5")).findFirst().orElseThrow();
        assertEquals(java.util.Set.of("t-cpu-am5"), board.getSupportedCpuIds());
        assertNull(((Motherboard) doc.components().stream().filter(c -> c.getId().equals("t-mb-lga1700")).findFirst().orElseThrow())
                .getSupportedCpuIds(), "unknown stays unknown after roundtrip");
    }

    @Test
    void buildRoundTripPreservesIdentityQuantitiesAndRevision() {
        JsonBuildRepository repo = new JsonBuildRepository(dir.resolve("builds"), codec);
        PCBuild build = PCBuild.create("b-gaming", "Ігровий ПК", now);
        build.add(Fixtures.cpuAm5(), 1, now);
        build.add(Fixtures.ddr5Kit(), 2, now);
        build.add(Fixtures.nvme("t-ssd-1"), 2, now);
        repo.save(build);

        JsonBuildRepository reopened = new JsonBuildRepository(dir.resolve("builds"), codec);
        PCBuild loaded = reopened.findById("b-gaming").orElseThrow();
        assertEquals(build.getEntries(), loaded.getEntries());
        assertEquals("Ігровий ПК", loaded.getName());
        assertEquals(build.getRevision(), loaded.getRevision());
        assertEquals(build.getCreatedAt(), loaded.getCreatedAt());
        assertTrue(reopened.loadProblems().isEmpty());
    }

    @Test
    void corruptedBuildFileIsReportedAndOthersStillLoad() throws IOException {
        JsonBuildRepository repo = new JsonBuildRepository(dir, codec);
        repo.save(PCBuild.create("b-good", "Good", now));
        Files.writeString(dir.resolve("b-bad.json"), "{\"schemaVersion\":1,\"build\":{\"id\":", StandardCharsets.UTF_8);
        Files.writeString(dir.resolve("b-other.json"), new String(codec.writeBuild(PCBuild.create("b-mismatch", "X", now)), StandardCharsets.UTF_8));

        JsonBuildRepository reopened = new JsonBuildRepository(dir, codec);
        assertEquals(List.of("b-good"), reopened.findAll().stream().map(PCBuild::getId).toList());
        assertEquals(2, reopened.loadProblems().size());
        assertTrue(Files.exists(dir.resolve("b-bad.json")), "corrupted file is left for the user");
    }

    @Test
    void invalidDocumentsAreRejectedWithReadableReason() {
        assertThrows(DataFormatException.class, () -> codec.readCatalog(new byte[0]));
        assertThrows(DataFormatException.class, () -> codec.readCatalog("not json".getBytes()));
        DataFormatException version = assertThrows(DataFormatException.class,
                () -> codec.readCatalog("{\"schemaVersion\":2,\"components\":[]}".getBytes()));
        assertTrue(version.getMessage().contains("schemaVersion 2"));
        DataFormatException unknownField = assertThrows(DataFormatException.class, () -> codec.readCatalog(
                "{\"schemaVersion\":1,\"components\":[{\"category\":\"STORAGE\",\"id\":\"t-s\",\"name\":\"S\",\"manufacturer\":\"T\",\"evil\":1}]}".getBytes()));
        assertNotNull(unknownField.getMessage());
        DataFormatException invalidValue = assertThrows(DataFormatException.class, () -> codec.readCatalog(
                "{\"schemaVersion\":1,\"components\":[{\"category\":\"GPU\",\"id\":\"t-g\",\"name\":\"G\",\"manufacturer\":\"T\",\"lengthMm\":-5}]}".getBytes()));
        assertTrue(invalidValue.getMessage().contains("lengthMm"), invalidValue.getMessage());
        assertThrows(DataFormatException.class, () -> codec.readCatalog(
                "{\"schemaVersion\":1,\"components\":[{\"id\":\"t-g\",\"name\":\"G\",\"manufacturer\":\"T\"}]}".getBytes()));
        assertThrows(DataFormatException.class, () -> codec.readCatalog("{\"schemaVersion\":1,\"components\":[]} {}".getBytes()));
    }

    @Test
    void catalogIsCreatedFromSeedAndMutationsPersist() throws IOException {
        Path file = dir.resolve("catalog.json");
        JsonCatalogRepository repo = JsonCatalogRepository.open(file, codec, Optional.of(seed()), clock);
        assertTrue(Files.exists(file));
        repo.add(Fixtures.nvme("t-ssd-new"));
        repo.delete("t-psu-450");

        JsonCatalogRepository reopened = JsonCatalogRepository.open(file, codec, Optional.empty(), clock);
        assertTrue(reopened.findById("t-ssd-new").isPresent());
        assertTrue(reopened.findById("t-psu-450").isEmpty());
        assertTrue(reopened.recoveryNote().isEmpty());
        try (var files = Files.list(dir)) {
            assertTrue(files.noneMatch(p -> p.getFileName().toString().endsWith(".tmp")), "no temp files left behind");
        }
    }

    @Test
    void failedImportLeavesMemoryAndFileUnchanged() throws IOException {
        Path file = dir.resolve("catalog.json");
        JsonCatalogRepository repo = JsonCatalogRepository.open(file, codec, Optional.of(seed()), clock);
        byte[] before = Files.readAllBytes(file);

        assertThrows(DuplicateIdException.class,
                () -> repo.importAll(List.of(Fixtures.nvme("t-new-1"), Fixtures.cpuAm5()), ImportMode.ADD_ONLY));
        assertThrows(DuplicateIdException.class,
                () -> repo.importAll(List.of(Fixtures.nvme("t-new-2"), Fixtures.nvme("t-new-2")), ImportMode.UPSERT));
        assertThrows(ValidationException.class,
                () -> repo.importAll(List.of(Fixtures.nvme("t-cpu-am5")), ImportMode.UPSERT), "category change rejected");

        assertTrue(repo.findById("t-new-1").isEmpty());
        assertArrayEquals(before, Files.readAllBytes(file));
        assertEquals(2, repo.importAll(List.of(Fixtures.nvme("t-new-1"), Fixtures.cpu("t-cpu-am5", "AM5", null, 120, true)),
                ImportMode.UPSERT));
        assertEquals(120, ((Processor) repo.findById("t-cpu-am5").orElseThrow()).getTdpW());
    }

    @Test
    void corruptedCatalogRecoversFromBackupAndQuarantinesFile() throws IOException {
        Path file = dir.resolve("catalog.json");
        JsonCatalogRepository repo = JsonCatalogRepository.open(file, codec, Optional.of(seed()), clock);
        repo.add(Fixtures.nvme("t-ssd-new")); // creates .bak with the seed state
        Files.writeString(file, "{ broken", StandardCharsets.UTF_8);

        JsonCatalogRepository recovered = JsonCatalogRepository.open(file, codec, Optional.empty(), clock);
        assertTrue(recovered.recoveryNote().isPresent());
        assertEquals(Fixtures.catalog().size(), recovered.findAll().size(), "backup holds the last good snapshot");
        assertTrue(Files.exists(dir.resolve("catalog.json.corrupt-" + clock.millis())));
        assertDoesNotThrow(() -> codec.readCatalog(Files.readAllBytes(file)), "main file is valid again");
    }

    @Test
    void corruptedCatalogWithoutBackupFailsInsteadOfStartingEmpty() throws IOException {
        Path file = dir.resolve("catalog.json");
        Files.writeString(file, "[]", StandardCharsets.UTF_8);
        assertThrows(DataFormatException.class, () -> JsonCatalogRepository.open(file, codec, Optional.of(seed()), clock));
        assertEquals("[]", Files.readString(file), "file not overwritten by seed");
    }
}
