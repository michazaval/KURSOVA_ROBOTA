package ua.forge.core.catalog;

public enum ImportMode {
    /** Any id already present rejects the whole import. */
    ADD_ONLY,
    /** Existing ids are replaced (category must match); new ids are added. */
    UPSERT
}
