package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/**
 * Cooler must support the CPU socket and physically fit (air cooler height or AIO radiator mount). Without a
 * separate cooler the CPU needs a bundled box cooler; unknown bundling stays UNKNOWN.
 */
public final class CoolerRule implements CompatibilityRule {
    public static final String ID = "cooler";

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        Optional<Cooler> cooler = build.cooler();
        if (cooler.isEmpty()) {
            return withoutCooler(build);
        }
        Cooler c = cooler.get();
        List<String> ids = new ArrayList<>(List.of(c.getId()));
        boolean unknown = false;

        Optional<Processor> cpu = build.cpu();
        if (cpu.isPresent()) {
            ids.add(cpu.get().getId());
            String socket = cpu.get().getSocket();
            if (socket == null || c.getSockets() == null) {
                unknown = true;
            } else if (!c.getSockets().contains(socket)) {
                return result(ID, CONFLICT, "Кулер не має кріплення для сокета " + socket + ".", ids,
                        "cpu.socket", socket, "cooler.sockets", c.getSockets());
            }
        }
        Optional<ComputerCase> pcCase = build.computerCase();
        if (pcCase.isPresent()) {
            ids.add(pcCase.get().getId());
            if (c.getCoolerType() == null) {
                unknown = true;
            } else if (c.getCoolerType() == CoolerType.AIR) {
                Integer height = c.getHeightMm();
                Integer max = pcCase.get().getMaxCoolerHeightMm();
                if (height == null || max == null) {
                    unknown = true;
                } else if (height > max) {
                    return result(ID, CONFLICT, "Кулер висотою " + height + " мм не поміщається: максимум " + max + " мм.", ids,
                            "cooler.heightMm", height, "case.maxCoolerHeightMm", max);
                }
            } else {
                Integer radiator = c.getRadiatorSizeMm();
                Set<Integer> mounts = pcCase.get().getRadiatorSizesMm();
                if (radiator == null || mounts == null) {
                    unknown = true;
                } else if (!mounts.contains(radiator)) {
                    return result(ID, CONFLICT, "Корпус не має кріплення для радіатора " + radiator + " мм.", ids,
                            "cooler.radiatorSizeMm", radiator, "case.radiatorSizesMm", mounts);
                }
            }
        }
        if (cpu.isEmpty() && pcCase.isEmpty()) {
            return RuleResult.notApplicable(ID, "Потрібні процесор або корпус.");
        }
        if (unknown) {
            return result(ID, UNKNOWN, "Даних про кріплення або габарити кулера недостатньо.", ids);
        }
        return result(ID, PASS, "Кулер сумісний із сокетом і габаритами корпусу.", ids);
    }

    private static RuleResult withoutCooler(ResolvedBuild build) {
        Optional<Processor> cpu = build.cpu();
        if (cpu.isEmpty()) {
            return RuleResult.notApplicable(ID, "Процесор і кулер не вибрано.");
        }
        Boolean box = cpu.get().getBoxCoolerIncluded();
        List<String> ids = List.of(cpu.get().getId());
        if (box == null) {
            return result(ID, UNKNOWN, "Кулер не вибрано, і невідомо, чи є кулер у комплекті процесора.", ids,
                    "cpu.boxCoolerIncluded", null);
        }
        if (!box) {
            return result(ID, WARNING, "Процесор постачається без кулера — додайте систему охолодження.", ids,
                    "cpu.boxCoolerIncluded", false);
        }
        return result(ID, PASS, "Використовується комплектний кулер процесора.", ids, "cpu.boxCoolerIncluded", true);
    }
}
