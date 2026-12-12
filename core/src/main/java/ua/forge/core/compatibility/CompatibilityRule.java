package ua.forge.core.compatibility;

/**
 * Одна перевірка сумісності, жорстка чи рекомендаційна («Стратегія»). Реалізації не мають стану і, якщо бракує
 * потрібного факту, повертають {@link CompatibilityStatus#UNKNOWN}, а не PASS.
 */
public interface CompatibilityRule {
    /** Сталий ідентифікатор правила, наприклад для посилань із гайдів. */
    String id();

    /** Перевіряє збірку й повертає статус, пояснення, задіяні компоненти та порівняні значення. */
    RuleResult evaluate(ResolvedBuild build);
}
