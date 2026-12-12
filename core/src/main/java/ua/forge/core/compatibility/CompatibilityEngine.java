package ua.forge.core.compatibility;

import ua.forge.core.domain.Component;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.domain.Verification;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static ua.forge.core.compatibility.CompatibilityStatus.*;

/**
 * Рушій сумісності: поліморфно виконує всі зареєстровані правила (композиція) і зводить детермінований звіт із
 * найгіршим статусом як загальним.
 */
public final class CompatibilityEngine {
    public static final String CATALOG_REFERENCE_RULE = "catalog-reference";
    static final List<ComponentCategory> REQUIRED = List.of(ComponentCategory.CPU, ComponentCategory.MOTHERBOARD,
            ComponentCategory.MEMORY, ComponentCategory.STORAGE, ComponentCategory.PSU, ComponentCategory.CASE);

    private final List<CompatibilityRule> rules;

    public CompatibilityEngine(List<CompatibilityRule> rules) {
        this.rules = List.copyOf(rules);
    }

    /** Рушій із повним набором правил застосунку. */
    public static CompatibilityEngine withDefaultRules() {
        return new CompatibilityEngine(List.of(new SocketRule(), new BiosRule(), new MemoryRule(), new FormFactorRule(),
                new PsuFormFactorRule(), new GpuClearanceRule(), new CoolerRule(), new StorageRule(), new PowerRule(),
                new PsuConnectorRule(), new DisplayOutputRule()));
    }

    public List<CompatibilityRule> rules() {
        return rules;
    }

    /** Звіт для збірки; посилання на відсутні в каталозі компоненти дають {@code UNKNOWN}. */
    public CompatibilityReport check(ResolvedBuild build) {
        List<RuleResult> results = new ArrayList<>();
        if (!build.missingIds().isEmpty()) {
            results.add(new RuleResult(CATALOG_REFERENCE_RULE, UNKNOWN,
                    "Компоненти відсутні в каталозі: " + String.join(", ", build.missingIds()),
                    build.missingIds(), Map.of()));
        }
        for (CompatibilityRule rule : rules) {
            results.add(rule.evaluate(build));
        }
        CompatibilityStatus overall = NOT_APPLICABLE;
        for (RuleResult r : results) {
            overall = CompatibilityStatus.worst(overall, r.status());
        }
        List<ComponentCategory> missing = REQUIRED.stream().filter(c -> !build.has(c)).toList();
        List<String> unverified = build.items().stream().map(ResolvedBuild.Item::component)
                .filter(c -> c.getVerification() != Verification.VERIFIED).map(Component::getId).toList();
        Integer power = 0;
        for (ResolvedBuild.Item<Component> item : build.items()) {
            var draw = item.component().estimatedPowerDrawW();
            if (draw.isEmpty()) {
                power = null;
                break;
            }
            power += draw.getAsInt() * item.quantity();
        }
        return new CompatibilityReport(overall, missing.isEmpty(), missing, results, unverified,
                build.items().isEmpty() ? null : power);
    }
}
