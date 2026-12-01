package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/** PSU form factor must be accepted by the case. */
public final class PsuFormFactorRule implements CompatibilityRule {
    public static final String ID = "psu-form-factor";

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        Optional<PowerSupply> psu = build.psu();
        Optional<ComputerCase> pcCase = build.computerCase();
        if (psu.isEmpty() || pcCase.isEmpty()) {
            return RuleResult.notApplicable(ID, "Потрібні блок живлення і корпус.");
        }
        List<String> ids = List.of(psu.get().getId(), pcCase.get().getId());
        PsuFormFactor ff = psu.get().getFormFactor();
        Set<PsuFormFactor> accepted = pcCase.get().getPsuFormFactors();
        if (ff == null || accepted == null) {
            return result(ID, UNKNOWN, "Формат блока живлення або корпусу невідомий.", ids,
                    "psu.formFactor", ff, "case.psuFormFactors", accepted);
        }
        if (!accepted.contains(ff)) {
            return result(ID, CONFLICT, "Корпус не приймає блок живлення формату " + ff + ".", ids,
                    "psu.formFactor", ff, "case.psuFormFactors", accepted);
        }
        return result(ID, PASS, "Блок живлення " + ff + " поміщається в корпус.", ids,
                "psu.formFactor", ff, "case.psuFormFactors", accepted);
    }
}
