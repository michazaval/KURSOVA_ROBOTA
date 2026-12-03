package ua.forge.core.price;

/**
 * Where the unit price used for a component came from (PRD v1.2 "Offline budget flow").
 * Release: {@link #MANUAL} (user-entered per build) and {@link #LOCAL} (shipped or imported price file).
 * {@link #LIVE} and {@link #STALE} are reserved for bonus B1 (live market adapter) and unused in the offline release.
 * Precedence: LIVE &gt; MANUAL &gt; LOCAL &gt; STALE &gt; unknown.
 */
public enum PriceSource { LIVE, MANUAL, LOCAL, STALE }
