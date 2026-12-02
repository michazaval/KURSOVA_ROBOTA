package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/**
 * Without a discrete GPU the CPU needs integrated graphics to produce video output. A CPU without it and no GPU
 * yet is a WARNING, not a CONFLICT: the build is merely not finished (a GPU is added later), and a hard conflict would
 * hide every such CPU from compatible-only search and from recommendations.
 */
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
            return result(ID, WARNING, "Процесор без вбудованої графіки: додайте відеокарту, інакше не буде виводу зображення.",
                    List.of(cpu.getId()), "cpu.integratedGraphics", false);
        }
        return result(ID, PASS, "Зображення виводиться через вбудовану графіку процесора.", List.of(cpu.getId()),
                "cpu.integratedGraphics", true);
    }
}
