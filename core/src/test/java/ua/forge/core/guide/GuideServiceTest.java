package ua.forge.core.guide;

import org.junit.jupiter.api.Test;
import ua.forge.core.Fixtures;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityRule;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.persistence.DataFormatException;
import ua.forge.core.persistence.JsonCodec;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class GuideServiceTest {
    static final Path CONTENT = Path.of("..", "data", "guides");
    static final Set<String> RULES = CompatibilityEngine.withDefaultRules().rules().stream()
            .map(CompatibilityRule::id).collect(Collectors.toSet());
    final JsonCodec codec = new JsonCodec();

    GuideService shipped() throws IOException {
        return GuideService.load(Files.readAllBytes(CONTENT.resolve("guides.json")),
                Files.readAllBytes(CONTENT.resolve("glossary.json")), RULES, codec);
    }

    static byte[] b(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    static String step(String id, String extra) {
        return "{\"id\":\"" + id + "\",\"title\":\"T\",\"why\":\"W\"" + extra + "}";
    }

    static String guides(String steps) {
        return "{\"schemaVersion\":1,\"guides\":[{\"id\":\"g1\",\"title\":\"G\",\"summary\":\"S\",\"audience\":\"BEGINNER\",\"steps\":[" + steps + "]}]}";
    }

    static String term(String id, String name, String related) {
        return "{\"id\":\"" + id + "\",\"term\":\"" + name + "\",\"shortText\":\"s\",\"detail\":\"d\",\"related\":" + related + "}";
    }

    static String glossary(String... entries) {
        return "{\"schemaVersion\":1,\"entries\":[" + String.join(",", entries) + "]}";
    }

    GuideService load(String guides, String glossary) {
        return GuideService.load(b(guides), b(glossary), RULES, codec);
    }

    @Test
    void shippedContentCoversTheBeginnerFlowAndHasEnoughTerms() throws IOException {
        GuideService s = shipped();
        Guide beginner = s.guide("beginner-first-build").orElseThrow();
        assertEquals(Audience.BEGINNER, beginner.audience());
        Set<ComponentCategory> covered = beginner.steps().stream().map(GuideStep::category)
                .filter(java.util.Objects::nonNull).collect(Collectors.toCollection(() -> EnumSet.noneOf(ComponentCategory.class)));
        assertEquals(EnumSet.allOf(ComponentCategory.class), covered, "one step per category");
        assertTrue(beginner.steps().stream().allMatch(st -> !st.why().isBlank()), "every step says why it matters");
        assertTrue(s.glossary(null).size() >= 20, "at least 20 glossary terms, got " + s.glossary(null).size());
        assertTrue(s.guide("expert-compatibility-checklist").isPresent());
    }

    @Test
    void everyRuleOfTheEngineIsExplainedSomewhereInTheGuides() throws IOException {
        GuideService s = shipped();
        Set<String> used = s.guides().stream().flatMap(g -> g.steps().stream()).flatMap(st -> st.ruleIds().stream()).collect(Collectors.toSet());
        Set<String> missing = new java.util.TreeSet<>(RULES);
        missing.removeAll(used);
        missing.remove("catalog-reference"); // internal consistency check, not a user-facing step
        assertEquals(Set.of(), missing, "rules without guide coverage");
    }

    @Test
    void glossarySearchMatchesTermsAliasesAndShortTextCaseInsensitively() throws IOException {
        GuideService s = shipped();
        assertEquals("socket", s.glossary("сокет").getFirst().id());
        assertTrue(s.glossary("DDR5").stream().anyMatch(e -> e.id().equals("ddr")));
        assertTrue(s.glossary("uefi").stream().anyMatch(e -> e.id().equals("bios")));
        assertTrue(s.glossary("зовсім немає такого терміна xyz").isEmpty());
        assertEquals(s.glossary(null), s.glossary("   "));
        assertThrows(ValidationException.class, () -> s.glossary("x".repeat(101)));
        List<String> terms = s.glossary(null).stream().map(GlossaryEntry::term).toList();
        assertEquals(terms.stream().sorted(java.text.Collator.getInstance(java.util.Locale.forLanguageTag("uk"))).toList(), terms);
    }

    @Test
    void glossarySearchTreatsNonBreakingSpacesAsTokenSeparators() throws IOException {
        GuideService service = shipped();
        assertEquals(List.of("vram"), service.glossary("vram\u00a0відеопам’ять").stream()
                .map(GlossaryEntry::id).toList());
        assertEquals(service.glossary(null), service.glossary("\u00a0"));
    }

    @Test
    void searchFoldsApostropheVariants() throws IOException { // review P2-1
        GuideService s = shipped();
        for (String apostrophe : List.of("'", "\u2019", "\u02BC", "\u2018")) {
            assertTrue(s.glossary("пам" + apostrophe + "ять").stream().anyMatch(e -> e.id().equals("vram")),
                    "apostrophe U+" + Integer.toHexString(apostrophe.charAt(0)));
        }
    }

    @Test
    void progressFollowsTheBuildAndLeavesGeneralStepsUndetermined() throws IOException {
        GuideService s = shipped();
        Guide beginner = s.guide("beginner-first-build").orElseThrow();
        PCBuild build = PCBuild.create("b-1", "B", Instant.EPOCH);
        build.add(Fixtures.cpuAm5(), 1, Instant.EPOCH);
        var progress = s.progress(beginner, build);
        assertEquals(beginner.steps().size(), progress.size());
        assertNull(progress.stream().filter(p -> p.stepId().equals("goal")).findFirst().orElseThrow().done());
        assertTrue(progress.stream().filter(p -> p.stepId().equals("cpu")).findFirst().orElseThrow().done());
        assertFalse(progress.stream().filter(p -> p.stepId().equals("gpu")).findFirst().orElseThrow().done());
    }

    @Test
    void validContentLoads() {
        GuideService s = load(guides(step("s1", ",\"category\":\"CPU\",\"glossaryIds\":[\"t1\"],\"ruleIds\":[\"socket\"]")), glossary(term("t1", "Один", "[\"t2\"]"), term("t2", "Два", "[]")));
        assertEquals(1, s.guides().size());
        assertEquals(2, s.glossary(null).size());
    }

    void rejects(String reason, String guides, String glossary) {
        DataFormatException e = assertThrows(DataFormatException.class, () -> load(guides, glossary), reason);
        assertTrue(e.getMessage().contains(reason), "expected '" + reason + "' in: " + e.getMessage());
    }

    @Test
    void invalidContentIsRejectedForTheStatedReason() {
        String g = glossary(term("t1", "Один", "[]"));
        String okStep = step("s1", "");
        rejects("duplicate step id", guides(okStep + "," + okStep), g);
        rejects("unknown glossary id nope", guides(step("s1", ",\"glossaryIds\":[\"nope\"]")), g);
        rejects("unknown rule id made-up-rule", guides(step("s1", ",\"ruleIds\":[\"made-up-rule\"]")), g);
        rejects("MONITOR", guides(step("s1", ",\"category\":\"MONITOR\"")), g);
        rejects("needs 1..30 steps", guides(""), g);
        rejects("KID", guides(step("s1", "")).replace("\"BEGINNER\"", "\"KID\""), g);
        rejects("markup", guides(step("s1", "")).replace("\"title\":\"G\"", "\"title\":\"<b>G</b>\""), g);
        rejects("evil", guides(step("s1", ",\"evil\":1")), g);
        rejects("schemaVersion 2", guides(okStep).replace("\"schemaVersion\":1", "\"schemaVersion\":2"), g);
        rejects("duplicate glossary id", guides(okStep), glossary(term("t1", "Один", "[]"), term("t1", "Інший", "[]")));
        rejects("duplicate glossary term", guides(okStep), glossary(term("t1", "Один", "[]"), term("t2", "один", "[]")));
        rejects("invalid related id t9", guides(okStep), glossary(term("t1", "Один", "[\"t9\"]")));
        rejects("invalid related id t1", guides(okStep), glossary(term("t1", "Один", "[\"t1\"]")));
        rejects("longer than 800", guides(okStep), glossary(term("t1", "Один", "[]").replace("\"d\"", "\"" + "д".repeat(801) + "\"")));
        rejects("control", guides(okStep.replace("\"W\"", "\"line\\u0007bell\"")), g);
        rejects("invisible formatting", guides(okStep.replace("\"W\"", "\"zero\\u200Bwidth\"")), g);
        rejects("invisible formatting", guides(okStep.replace("\"W\"", "\"bidi\\u202Eoverride\"")), g);
        rejects("control", guides(okStep.replace("\"W\"", "\"c1\\u0085control\"")), g);
    }
}
