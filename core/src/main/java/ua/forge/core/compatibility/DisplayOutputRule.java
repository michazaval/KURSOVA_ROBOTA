package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/** Without a discrete GPU the CPU must have integrated graphics, otherwise the PC has no video output. */
public final class DisplayOutputRule implements CompatibilityRule {
    public static final String ID = "display-output";

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        if (!build.gpus().isEmpty() || build.cpu().isEmpty()) {
            return RuleResult.notApplicable(ID, "Відеокарта вибрана або процесора немає.");
        }
        Processor cpu = build.cpu().get();
        Boolean igpu = cpu.getIntegratedGraphics();
        if (igpu == null) {
            return result(ID, UNKNOWN, "Невідомо, чи має процесор вбудовану графіку.", List.of(cpu.getId()),
                    "cpu.integratedGraphics", null);
        }
        if (!igpu) {
            return result(ID, CONFLICT, "Процесор без вбудованої графіки: потрібна відеокарта для виводу зображення.",
                    List.of(cpu.getId()), "cpu.integratedGraphics", false);
        }
        return result(ID, PASS, "Зображення виводиться через вбудовану графіку процесора.", List.of(cpu.getId()),
                "cpu.integratedGraphics", true);
    }
}
