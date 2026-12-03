package ua.forge.core.guide;

import ua.forge.core.domain.Checks;

import java.util.List;

/**
 * @param shortText one-line explanation (tooltip)
 * @param detail    longer explanation for beginners
 * @param aliases   other spellings or abbreviations used for search
 * @param related   ids of related entries (validated when loaded)
 */
public record GlossaryEntry(String id, String term, String shortText, String detail, List<String> aliases, List<String> related) {
    public GlossaryEntry {
        Checks.id(id, "glossary id");
        term = Text.required(term, "term", 60);
        shortText = Text.required(shortText, "shortText", 160);
        detail = Text.required(detail, "detail", 800);
        aliases = Text.list(aliases, "aliases", 8, 40);
        related = Text.ids(related, "related", 8);
    }
}
