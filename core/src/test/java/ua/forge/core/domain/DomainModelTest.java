package ua.forge.core.domain;

import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class DomainModelTest {
    final Instant t0 = Instant.parse("2026-12-01T10:00:00Z");
    final Instant t1 = t0.plusSeconds(60);

    @Test
    void invalidIdsAndTextsAreRejected() {
        assertThrows(ValidationException.class, () -> Fixtures.cpu("Bad Id", "AM5", Set.of(MemoryType.DDR5), 65, true));
        assertThrows(ValidationException.class, () -> Fixtures.cpu("../etc", "AM5", Set.of(MemoryType.DDR5), 65, true));
        assertThrows(ValidationException.class, () -> new Storage("t-s", " ", "T", null, null, null, null, 1));
    }

    @Test
    void invalidUnitsAreRejected() {
        assertThrows(ValidationException.class, () -> Fixtures.gpu("t-g", -1, 200, Map.of()));
        assertThrows(ValidationException.class, () -> Fixtures.cpu("t-c", "AM5", Set.of(), 65, true));
        assertThrows(ValidationException.class,
                () -> new Processor("t-c", "C", "T", null, null, null, "AM5", 8, 4, null, null, null, null, null, null));
        assertThrows(ValidationException.class,
                () -> new Cooler("t-c", "C", "T", null, null, null, CoolerType.AIR, Set.of("AM5"), 150, 240));
    }

    @Test
    void onlySafeHttpsSourceUrlsAreAccepted() {
        assertThrows(ValidationException.class, () -> new Storage("t-s", "S", "T", null, null, "javascript:alert(1)", null, 1));
        assertThrows(ValidationException.class, () -> new Storage("t-s", "S", "T", null, null, "http://example.com", null, 1));
        assertThrows(ValidationException.class, () -> new Storage("t-s", "S", "T", null, null, "https://user:pw@example.com", null, 1));
        assertEquals("https://example.com/p", new Storage("t-s", "S", "T", null, null, "https://example.com/p", null, 1).getSourceUrl());
    }

    @Test
    void verifiedRequiresSource() {
        assertThrows(ValidationException.class, () -> new Storage("t-s", "S", "T", null, Verification.VERIFIED, null, null, 1));
        assertEquals(Verification.UNVERIFIED, Fixtures.nvme("t-n").getVerification());
    }

    @Test
    void polymorphicBehaviourComesFromSubclasses() {
        List<Component> parts = Fixtures.compatibleAm5Parts();
        assertEquals(ComponentCategory.CPU, parts.get(0).category());
        assertEquals(105, parts.get(0).estimatedPowerDrawW().orElseThrow());
        assertEquals(10, Fixtures.ddr5Kit().estimatedPowerDrawW().orElseThrow());
        assertEquals(32, Fixtures.ddr5Kit().specs().get("totalCapacityGb"));
        assertFalse(Fixtures.cpu("t-c", "AM5", null, null, null).specs().containsKey("tdpW"), "unknown specs are omitted");
    }

    @Test
    void singleSlotCategoryIsReplaced() {
        PCBuild b = PCBuild.create("b-1", "Build", t0);
        b.add(Fixtures.cpuAm5(), 1, t0);
        b.add(Fixtures.cpuLga1700(), 1, t1);
        assertEquals(1, b.entriesOf(ComponentCategory.CPU).size());
        assertEquals("t-cpu-lga1700", b.entriesOf(ComponentCategory.CPU).getFirst().componentId());
        assertThrows(ValidationException.class, () -> b.add(Fixtures.boardAm5(), 2, t1));
    }

    @Test
    void quantitiesAccumulateWithinCategoryLimits() {
        PCBuild b = PCBuild.create("b-1", "Build", t0);
        b.add(Fixtures.gpuMid(), 2, t0);
        b.add(Fixtures.gpuMid(), 1, t0);
        assertEquals(3, b.findEntry("t-gpu-mid").orElseThrow().quantity());
        assertThrows(ValidationException.class, () -> b.add(Fixtures.gpu("t-g2", 300, 200, Map.of()), 2, t0));
        assertEquals(3, b.findEntry("t-gpu-mid").orElseThrow().quantity(), "failed add changes nothing");
        b.setQuantity("t-gpu-mid", 0, t1);
        assertTrue(b.isEmpty());
    }

    @Test
    void nonPositiveQuantitiesAreRejectedAndNoOpsKeepRevision() { // review P2-3
        PCBuild b = PCBuild.create("b-1", "Build", t0);
        b.add(Fixtures.nvme("t-n"), 3, t0);
        assertThrows(ValidationException.class, () -> b.add(Fixtures.nvme("t-n"), -2, t1));
        assertThrows(ValidationException.class, () -> b.add(Fixtures.nvme("t-n"), 0, t1));
        assertThrows(ValidationException.class, () -> b.setQuantity("t-n", -1, t1));
        long revision = b.getRevision();
        b.setQuantity("t-n", 3, t1);
        assertEquals(revision, b.getRevision());
        assertEquals(3, b.findEntry("t-n").orElseThrow().quantity());
    }

    @Test
    void revisionAndTimestampsTrackChanges() {
        PCBuild b = PCBuild.create("b-1", "Build", t0);
        assertEquals(0, b.getRevision());
        b.add(Fixtures.cpuAm5(), 1, t1);
        b.rename("Renamed", t1);
        assertEquals(2, b.getRevision());
        assertEquals(t1, b.getUpdatedAt());
        assertEquals(t0, b.getCreatedAt());
        assertThrows(StaleBuildException.class, () -> b.requireRevision(1));
        b.requireRevision(2);
        assertFalse(b.remove("missing", t1));
        assertEquals(2, b.getRevision());
    }

    @Test
    void duplicateAndCopyAreIndependent() {
        PCBuild b = PCBuild.create("b-1", "Build", t0);
        b.add(Fixtures.ddr5Kit(), 2, t0);
        PCBuild dup = b.duplicate("b-2", "Copy", t1);
        PCBuild copy = b.copy();
        assertEquals(0, dup.getRevision());
        dup.setQuantity("t-ram-ddr5", 1, t1);
        copy.remove("t-ram-ddr5", t1);
        assertEquals(2, b.findEntry("t-ram-ddr5").orElseThrow().quantity());
        assertEquals("b-2", dup.getId());
        assertEquals(b.getRevision(), b.copy().getRevision());
    }

    @Test
    void constructorRejectsInvalidEntryLists() {
        BuildEntry cpu = new BuildEntry("t-cpu-am5", ComponentCategory.CPU, 1);
        BuildEntry cpu2 = new BuildEntry("t-cpu-x", ComponentCategory.CPU, 1);
        assertThrows(ValidationException.class, () -> new PCBuild("b-1", "B", t0, t0, 0, List.of(cpu, cpu)));
        assertThrows(ValidationException.class, () -> new PCBuild("b-1", "B", t0, t0, 0, List.of(cpu, cpu2)));
        assertThrows(ValidationException.class, () -> new BuildEntry("t-cpu", ComponentCategory.CPU, 2));
        assertThrows(ValidationException.class, () -> new BuildEntry("t-ram", ComponentCategory.MEMORY, 0));
    }
}
