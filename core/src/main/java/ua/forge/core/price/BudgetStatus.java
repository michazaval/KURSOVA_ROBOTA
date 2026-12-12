package ua.forge.core.price;

/**
 * FITS only when every line has a known price and the total is within budget; OVER when known prices alone exceed
 * it; otherwise UNKNOWN. An unknown price is never treated as zero or as within budget.
 */
public enum BudgetStatus { FITS, OVER, UNKNOWN }
