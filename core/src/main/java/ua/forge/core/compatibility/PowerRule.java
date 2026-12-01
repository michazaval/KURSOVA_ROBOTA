package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/**
 * Compares the estimated sustained draw with PSU rating. Above 100% is a conflict, above 80% a warning
 * (transient spikes and ageing need headroom). Any unknown draw keeps the result UNKNOWN.
 */
public final class PowerRule implements CompatibilityRule {
    public static final String ID = "power";
    static final int WARNING_LOAD_PERCENT = 80;

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        Optional<PowerSupply> psu = build.psu();
        if (psu.isEmpty() || build.items().size() < 2) {
            return RuleResult.notApplicable(ID, "Потрібні блок живлення та інші компоненти.");
        }
        int total = 0;
        List<String> unknownIds = new ArrayList<>();
        List<String> ids = new ArrayList<>();
        for (ResolvedBuild.Item<Component> item : build.items()) {
            ids.add(item.component().getId());
            OptionalInt draw = item.component().estimatedPowerDrawW();
            if (draw.isEmpty()) {
                unknownIds.add(item.component().getId());
            } else {
                total += draw.getAsInt() * item.quantity();
            }
        }
        Integer wattage = psu.get().getWattage();
        String basis = build.cpu().map(Processor::powerEstimateBasis).orElse("none");
        if (wattage != null && total > wattage) {
            return result(ID, CONFLICT, "Оціночне споживання " + total + " Вт перевищує потужність блока " + wattage + " Вт.",
                    ids, "estimatedDrawW", total, "psu.wattage", wattage, "cpu.estimateBasis", basis);
        }
        if (wattage == null || !unknownIds.isEmpty()) {
            return result(ID, UNKNOWN, "Потужність блока або споживання частини компонентів невідомі.", ids,
                    "estimatedDrawW(known)", total, "psu.wattage", wattage, "unknownDraw", String.join(",", unknownIds));
        }
        int loadPercent = (int) Math.ceil(total * 100.0 / wattage);
        if (loadPercent > WARNING_LOAD_PERCENT) {
            return result(ID, WARNING, "Оціночне навантаження " + loadPercent + "% (" + total + " / " + wattage
                    + " Вт) — бажаний запас потужності.", ids, "estimatedDrawW", total, "psu.wattage", wattage,
                    "cpu.estimateBasis", basis);
        }
        return result(ID, PASS, "Оціночне навантаження " + loadPercent + "% (" + total + " / " + wattage + " Вт).", ids,
                "estimatedDrawW", total, "psu.wattage", wattage, "cpu.estimateBasis", basis);
    }
}
