package ua.forge.core.search;

import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.domain.*;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class SearchServiceTest {
    final InMemoryCatalog catalog = new InMemoryCatalog(Fixtures.catalog());
    final SearchService search = new SearchService(catalog, CompatibilityEngine.withDefaultRules());
    final Instant now = Instant.parse("2026-12-01T10:00:00Z");

    static SearchQuery q(String text, ComponentCategory cat, List<AttributeFilter> filters, String sort, boolean desc,
                         boolean compatibleOnly) {
        return new SearchQuery(text, cat, filters, sort, desc, compatibleOnly, 100);
    }

    List<String> ids(SearchResult r) {
        return r.items().stream().map(Component::getId).toList();
    }

    @Test
    void textMatchesAllTokensCaseInsensitively() {
        assertEquals(List.of("t-cpu-am5"), ids(search.search(q("test CPU AM5", null, List.of(), null, false, false), null)));
    }

    @Test
    void combinedCategoryRangeAndEqualsFilters() {
        SearchResult r = search.search(q(null, ComponentCategory.GPU,
                List.of(new AttributeFilter.Range("lengthMm", null, 330.0), new AttributeFilter.Range("boardPowerW", 200.0, 250.0)),
                null, false, false), null);
        assertEquals(List.of("t-gpu-mid"), ids(r));

        SearchResult sockets = search.search(q(null, ComponentCategory.MOTHERBOARD,
                List.of(new AttributeFilter.Equals("socket", "am5"), new AttributeFilter.Equals("formFactor", "ATX")),
                null, false, false), null);
        assertEquals(List.of("t-mb-am5"), ids(sockets));
    }

    @Test
    void emptyResultIsNotAnError() {
        SearchResult r = search.search(q("nonexistent", null, List.of(new AttributeFilter.Range("cores", 1000.0, null)),
                null, false, false), null);
        assertEquals(0, r.total());
        assertTrue(r.items().isEmpty());
    }

    @Test
    void unknownAttributeNeverMatchesFilter() {
        catalog.add(Fixtures.cpu("t-cpu-unknown-tdp", "AM5", null, null, null));
        SearchResult r = search.search(q(null, ComponentCategory.CPU, List.of(new AttributeFilter.Range("tdpW", 0.0, 1000.0)),
                null, false, false), null);
        assertFalse(ids(r).contains("t-cpu-unknown-tdp"));
    }

    @Test
    void sortsNumericallyWithUnknownLastAndStableTieBreak() {
        catalog.add(Fixtures.gpu("t-gpu-unknown", null, 100, null));
        SearchResult asc = search.search(q(null, ComponentCategory.GPU, List.of(), "lengthMm", false, false), null);
        assertEquals(List.of("t-gpu-mid", "t-gpu-long", "t-gpu-unknown"), ids(asc));
        SearchResult desc = search.search(q(null, ComponentCategory.GPU, List.of(), "lengthMm", true, false), null);
        assertEquals(List.of("t-gpu-long", "t-gpu-mid", "t-gpu-unknown"), ids(desc));
    }

    @Test
    void compatibleOnlyExcludesConflictingCandidates() {
        PCBuild build = PCBuild.create("b-1", "B", now);
        build.add(Fixtures.cpuAm5(), 1, now);
        build.add(Fixtures.caseAtx(), 1, now);
        long revision = build.getRevision();

        List<String> boards = ids(search.search(q(null, ComponentCategory.MOTHERBOARD, List.of(), null, false, true), build));
        assertEquals(List.of("t-mb-am5"), boards);

        List<String> gpus = ids(search.search(q(null, ComponentCategory.GPU, List.of(), null, false, true), build));
        assertEquals(List.of("t-gpu-mid"), gpus, "360 mm GPU does not fit a 330 mm case");

        assertEquals(revision, build.getRevision(), "what-if checks must not mutate the build");
    }

    @Test
    void compatibleOnlyKeepsCandidatesWhenUnrelatedConflictExists() {
        PCBuild build = PCBuild.create("b-1", "B", now);
        build.add(Fixtures.cpuAm5(), 1, now);
        build.add(Fixtures.boardLga1700(), 1, now); // existing, unrelated conflict
        List<String> cases = ids(search.search(q(null, ComponentCategory.CASE, List.of(), null, false, true), build));
        assertEquals(List.of("t-case-atx"), cases, "ATX board does not fit the ITX case, but the socket conflict must not hide the ATX case");
    }

    @Test
    void compatibleOnlyRequiresBuildAndQueryValidatesInput() {
        assertThrows(ValidationException.class, () -> search.search(q(null, null, List.of(), null, false, true), null));
        assertThrows(ValidationException.class, () -> new SearchQuery(null, null, List.of(), null, false, false, 0));
        assertThrows(ValidationException.class, () -> new AttributeFilter.Range("x", 5.0, 1.0));
        assertThrows(ValidationException.class, () -> new AttributeFilter.Range("bad attr", 1.0, null));
    }

    @Test
    void limitKeepsTotal() {
        SearchResult r = search.search(new SearchQuery(null, null, List.of(), null, false, false, 2), null);
        assertEquals(2, r.items().size());
        assertEquals(Fixtures.catalog().size(), r.total());
    }
}
