package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/** Each GPU length must not exceed the case maximum. */
public final class GpuClearanceRule implements CompatibilityRule {
    public static final String ID = "gpu-clearance";

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        List<ResolvedBuild.Item<GraphicsCard>> gpus = build.gpus();
        Optional<ComputerCase> pcCase = build.computerCase();
        if (gpus.isEmpty() || pcCase.isEmpty()) {
            return RuleResult.notApplicable(ID, "Потрібні відеокарта і корпус.");
        }
        Integer max = pcCase.get().getMaxGpuLengthMm();
        boolean unknown = max == null;
        int longest = 0;
        List<String> ids = new ArrayList<>(List.of(pcCase.get().getId()));
        List<String> tooLong = new ArrayList<>(); // every card that does not fit takes part in the conflict
        int tooLongMm = 0;
        for (ResolvedBuild.Item<GraphicsCard> gpu : gpus) {
            ids.add(gpu.component().getId());
            Integer length = gpu.component().getLengthMm();
            if (length == null) {
                unknown = true;
                continue;
            }
            longest = Math.max(longest, length);
            if (max != null && length > max) {
                tooLong.add(gpu.component().getId());
                tooLongMm = Math.max(tooLongMm, length);
            }
        }
        if (!tooLong.isEmpty()) {
            tooLong.add(pcCase.get().getId());
            return result(ID, CONFLICT, "Відеокарта довжиною " + tooLongMm + " мм не поміщається: максимум корпусу "
                    + max + " мм.", tooLong, "gpu.lengthMm", tooLongMm, "case.maxGpuLengthMm", max);
        }
        if (unknown) {
            return result(ID, UNKNOWN, "Довжина відеокарти або допустима довжина в корпусі невідома.", ids,
                    "gpu.lengthMm", longest == 0 ? null : longest, "case.maxGpuLengthMm", max);
        }
        return result(ID, PASS, "Відеокарта " + longest + " мм поміщається (запас " + (max - longest) + " мм).", ids,
                "gpu.lengthMm", longest, "case.maxGpuLengthMm", max);
    }
}
