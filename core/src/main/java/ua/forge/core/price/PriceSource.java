package ua.forge.core.price;

/**
 * Where the unit price used for a component came from (PRD v1.1 "Offline budget flow").
 * Precedence: LIVE &gt; MANUAL &gt; STALE (cached snapshot) &gt; none (unknown).
 */
public enum PriceSource { LIVE, MANUAL, STALE }
