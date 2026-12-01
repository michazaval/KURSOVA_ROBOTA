package ua.forge.core.persistence;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;
import ua.forge.core.domain.Component;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;

/**
 * Strict JSON (de)serialization for catalog and builds. Unknown properties and missing type ids are rejected
 * so that malformed or tampered files cannot be partially accepted.
 */
public final class JsonCodec {
    public static final int CATALOG_SCHEMA_VERSION = 1;
    public static final int BUILD_SCHEMA_VERSION = 1;
    /** Upper bound for a single imported document; protects against accidental huge files. */
    public static final int MAX_DOCUMENT_BYTES = 16 * 1024 * 1024;

    private final JsonMapper mapper = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(SerializationFeature.INDENT_OUTPUT)
            .build();

    public JsonMapper mapper() {
        return mapper;
    }

    public CatalogDocument readCatalog(byte[] json) {
        CatalogDocument doc = read(json, CatalogDocument.class);
        requireVersion(doc.schemaVersion(), CATALOG_SCHEMA_VERSION, "catalog");
        return doc;
    }

    public byte[] writeCatalog(CatalogDocument doc) {
        return mapper.writeValueAsBytes(doc);
    }

    /** Strictly parses a single component (category discriminator required). */
    public Component readComponent(byte[] json) {
        return read(json, Component.class);
    }

    public BuildDocument readBuild(byte[] json) {
        BuildDocument doc = read(json, BuildDocument.class);
        requireVersion(doc.schemaVersion(), BUILD_SCHEMA_VERSION, "build");
        if (doc.build() == null) {
            throw new DataFormatException("build document has no build");
        }
        return doc;
    }

    public byte[] writeBuild(PCBuild build) {
        return mapper.writeValueAsBytes(new BuildDocument(BUILD_SCHEMA_VERSION, build));
    }

    private <T> T read(byte[] json, Class<T> type) {
        if (json == null || json.length == 0) {
            throw new DataFormatException("empty document");
        }
        if (json.length > MAX_DOCUMENT_BYTES) {
            throw new DataFormatException("document exceeds " + MAX_DOCUMENT_BYTES + " bytes");
        }
        try {
            T value = mapper.readValue(json, type);
            if (value == null) {
                throw new DataFormatException("document is null");
            }
            return value;
        } catch (JacksonException e) {
            Throwable root = rootCause(e);
            String reason = root instanceof ValidationException ? root.getMessage() : e.getOriginalMessage();
            throw new DataFormatException("invalid " + type.getSimpleName() + ": " + reason, e);
        }
    }

    private static void requireVersion(int actual, int supported, String what) {
        if (actual != supported) {
            throw new DataFormatException("unsupported " + what + " schemaVersion " + actual + " (supported: " + supported + ")");
        }
    }

    private static Throwable rootCause(Throwable t) {
        Throwable cause = t;
        while (cause.getCause() != null && cause.getCause() != cause) {
            cause = cause.getCause();
        }
        return cause;
    }
}
