package ua.forge.core.guide;

import java.util.List;

/** On-disk formats of the shipped content; {@code schemaVersion} is checked before anything is accepted. */
public final class GuideDocuments {
    public static final int SCHEMA_VERSION = 1;

    private GuideDocuments() {
    }

    public record GuideDocument(int schemaVersion, List<Guide> guides) {
        public GuideDocument {
            guides = guides == null ? List.of() : List.copyOf(guides);
        }
    }

    public record GlossaryDocument(int schemaVersion, List<GlossaryEntry> entries) {
        public GlossaryDocument {
            entries = entries == null ? List.of() : List.copyOf(entries);
        }
    }
}
