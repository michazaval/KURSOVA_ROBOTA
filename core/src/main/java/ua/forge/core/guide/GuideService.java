package ua.forge.core.guide;

import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.guide.GuideDocuments.GlossaryDocument;
import ua.forge.core.guide.GuideDocuments.GuideDocument;
import ua.forge.core.persistence.DataFormatException;
import ua.forge.core.persistence.JsonCodec;

import java.text.Collator;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Offline guides and glossary (PRD FR08). Content is loaded once from versioned JSON, validated strictly, and
 * cross-checked: every glossary/related id exists and every rule id belongs to the compatibility engine.
 */
public final class GuideService {
    public record StepProgress(String stepId, Boolean done) {
    }

    private final Map<String, Guide> guides;
    private final List<Guide> orderedGuides;
    private final Map<String, GlossaryEntry> glossary;
    private final List<GlossaryEntry> orderedGlossary;

    private GuideService(List<Guide> guides, List<GlossaryEntry> glossary) {
        this.orderedGuides = List.copyOf(guides);
        this.guides = new HashMap<>();
        guides.forEach(g -> this.guides.put(g.id(), g));
        Collator collator = Collator.getInstance(Locale.forLanguageTag("uk"));
        List<GlossaryEntry> sorted = new ArrayList<>(glossary);
        sorted.sort((a, b) -> collator.compare(a.term(), b.term()));
        this.orderedGlossary = List.copyOf(sorted);
        this.glossary = new HashMap<>();
        glossary.forEach(e -> this.glossary.put(e.id(), e));
    }

    /**
     * @param knownRuleIds ids of the compatibility rules a step may reference
     * @throws DataFormatException on any invalid, inconsistent or unsupported content
     */
    public static GuideService load(byte[] guidesJson, byte[] glossaryJson, Set<String> knownRuleIds, JsonCodec codec) {
        GuideDocument guideDoc = codec.read(guidesJson, GuideDocument.class);
        GlossaryDocument glossaryDoc = codec.read(glossaryJson, GlossaryDocument.class);
        for (int version : new int[]{guideDoc.schemaVersion(), glossaryDoc.schemaVersion()}) {
            if (version != GuideDocuments.SCHEMA_VERSION) {
                throw new DataFormatException("unsupported content schemaVersion " + version);
            }
        }
        try {
            Set<String> glossaryIds = new HashSet<>();
            Set<String> terms = new HashSet<>();
            for (GlossaryEntry entry : glossaryDoc.entries()) {
                if (entry == null || !glossaryIds.add(entry.id())) {
                    throw new ValidationException("duplicate glossary id");
                }
                if (!terms.add(entry.term().toLowerCase(Locale.ROOT))) {
                    throw new ValidationException("duplicate glossary term " + entry.term());
                }
            }
            for (GlossaryEntry entry : glossaryDoc.entries()) {
                for (String related : entry.related()) {
                    if (!glossaryIds.contains(related) || related.equals(entry.id())) {
                        throw new ValidationException("glossary " + entry.id() + " has an invalid related id " + related);
                    }
                }
            }
            Set<String> guideIds = new HashSet<>();
            for (Guide guide : guideDoc.guides()) {
                if (guide == null || !guideIds.add(guide.id())) {
                    throw new ValidationException("duplicate guide id");
                }
                for (GuideStep step : guide.steps()) {
                    for (String id : step.glossaryIds()) {
                        if (!glossaryIds.contains(id)) {
                            throw new ValidationException("step " + step.id() + " references unknown glossary id " + id);
                        }
                    }
                    for (String id : step.ruleIds()) {
                        if (!knownRuleIds.contains(id)) {
                            throw new ValidationException("step " + step.id() + " references unknown rule id " + id);
                        }
                    }
                }
            }
        } catch (ValidationException e) {
            throw new DataFormatException("invalid guide content: " + e.getMessage(), e);
        }
        return new GuideService(guideDoc.guides(), glossaryDoc.entries());
    }

    public List<Guide> guides() {
        return orderedGuides;
    }

    public Optional<Guide> guide(String id) {
        return Optional.ofNullable(id == null ? null : guides.get(id));
    }

    public Optional<GlossaryEntry> term(String id) {
        return Optional.ofNullable(id == null ? null : glossary.get(id));
    }

    /** All terms sorted by Ukrainian collation, or those matching every whitespace-separated token of {@code query}. */
    public List<GlossaryEntry> glossary(String query) {
        if (query == null || query.isBlank()) {
            return orderedGlossary;
        }
        if (query.length() > 100) {
            throw new ValidationException("query is too long");
        }
        List<String> tokens = List.of(searchForm(query).replaceAll("(?U)\\s+", " ").strip().split(" "));
        return orderedGlossary.stream().filter(e -> {
            String haystack = searchForm(e.term() + " " + String.join(" ", e.aliases()) + " " + e.shortText());
            return tokens.stream().allMatch(haystack::contains);
        }).toList();
    }

    /** Lower case with every apostrophe variant (', U+2019, U+02BC, U+2018, `) folded to U+0027. */
    static String searchForm(String text) {
        return text.toLowerCase(Locale.ROOT).replace('\u2019', '\'').replace('\u02BC', '\'').replace('\u2018', '\'').replace('`', '\'');
    }

    /** A step with a category is done when the build contains a part of that category; general steps are null. */
    public List<StepProgress> progress(Guide guide, PCBuild build) {
        return guide.steps().stream().map(step -> new StepProgress(step.id(),
                step.category() == null ? null : !build.entriesOf(step.category()).isEmpty())).toList();
    }
}
