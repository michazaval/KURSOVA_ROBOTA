package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/** Motherboard form factor must be accepted by the case. */
public final class FormFactorRule implements CompatibilityRule {
    public static final String ID = "form-factor";

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        Optional<Motherboard> board = build.motherboard();
        Optional<ComputerCase> pcCase = build.computerCase();
        if (board.isEmpty() || pcCase.isEmpty()) {
            return RuleResult.notApplicable(ID, "Потрібні плата і корпус.");
        }
        List<String> ids = List.of(board.get().getId(), pcCase.get().getId());
        FormFactor ff = board.get().getFormFactor();
        Set<FormFactor> accepted = pcCase.get().getMotherboardFormFactors();
        if (ff == null || accepted == null) {
            return result(ID, UNKNOWN, "Форм-фактор плати або підтримувані корпусом формати невідомі.", ids,
                    "motherboard.formFactor", ff, "case.motherboardFormFactors", accepted);
        }
        if (!accepted.contains(ff)) {
            return result(ID, CONFLICT, "Корпус не підтримує плати формату " + ff + ".", ids,
                    "motherboard.formFactor", ff, "case.motherboardFormFactors", accepted);
        }
        return result(ID, PASS, "Плата " + ff + " поміщається в корпус.", ids,
                "motherboard.formFactor", ff, "case.motherboardFormFactors", accepted);
    }
}
