package ua.forge.core.domain;

/**
 * Data provenance status. UNVERIFIED records (fixtures, manual entries without a source) must never be
 * presented as confirmed manufacturer specifications.
 */
public enum Verification { UNVERIFIED, VERIFIED }
