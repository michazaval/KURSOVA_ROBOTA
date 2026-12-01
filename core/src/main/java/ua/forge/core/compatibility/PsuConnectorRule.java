package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/**
 * GPU auxiliary power connectors versus native PSU connectors. An 8-pin (6+2) PSU plug can serve a 6-pin socket.
 * A 12V-2x6 socket without a native PSU plug is a WARNING when at least three spare 8-pin plugs exist
 * (adapter use), otherwise a CONFLICT.
 */
public final class PsuConnectorRule implements CompatibilityRule {
    public static final String ID = "psu-connectors";

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        List<ResolvedBuild.Item<GraphicsCard>> gpus = build.gpus();
        Optional<PowerSupply> psu = build.psu();
        if (gpus.isEmpty() || psu.isEmpty()) {
            return RuleResult.notApplicable(ID, "Потрібні відеокарта і блок живлення.");
        }
        List<String> ids = new ArrayList<>(List.of(psu.get().getId()));
        Map<PowerConnector, Integer> need = new EnumMap<>(PowerConnector.class);
        boolean unknownGpu = false;
        for (ResolvedBuild.Item<GraphicsCard> gpu : gpus) {
            ids.add(gpu.component().getId());
            Map<PowerConnector, Integer> required = gpu.component().getPowerConnectors();
            if (required == null) {
                unknownGpu = true; // keep evaluating known GPUs: a known shortage is still a CONFLICT
                continue;
            }
            required.forEach((k, v) -> need.merge(k, v * gpu.quantity(), Integer::sum));
        }
        Map<PowerConnector, Integer> have = psu.get().getConnectors();
        if (have == null) {
            return result(ID, UNKNOWN, "Невідомі роз'єми живлення блока.", ids, "required", need);
        }
        int hv = have.getOrDefault(PowerConnector.PCIE_12V_2X6, 0);
        int nv = need.getOrDefault(PowerConnector.PCIE_12V_2X6, 0);
        int eight = have.getOrDefault(PowerConnector.PCIE_8PIN, 0) - need.getOrDefault(PowerConnector.PCIE_8PIN, 0);
        int sixSpare = have.getOrDefault(PowerConnector.PCIE_6PIN, 0) - need.getOrDefault(PowerConnector.PCIE_6PIN, 0);
        if (eight < 0) {
            return result(ID, CONFLICT, "Бракує 8-pin PCIe роз'ємів: потрібно " + need.get(PowerConnector.PCIE_8PIN)
                    + ", є " + have.getOrDefault(PowerConnector.PCIE_8PIN, 0) + ".", ids, "required", need, "available", have);
        }
        if (sixSpare < 0) {
            eight += sixSpare; // 6+2 plugs cover missing 6-pin sockets
            if (eight < 0) {
                return result(ID, CONFLICT, "Бракує 6-pin/8-pin PCIe роз'ємів.", ids, "required", need, "available", have);
            }
        }
        if (nv > hv) {
            RuleResult adapterResult;
            int missing = nv - hv;
            if (eight >= missing * 3) {
                adapterResult = result(ID, WARNING, "Блок не має рідного 12V-2x6: потрібен перехідник із " + (missing * 3)
                        + " × 8-pin (зазвичай у комплекті відеокарти).", ids, "required", need, "available", have);
                return unknownGpu ? unknownResult(ids, need, have) : adapterResult;
            }
            return result(ID, CONFLICT, "Бракує роз'єму 12V-2x6 і вільних 8-pin для перехідника.", ids,
                    "required", need, "available", have);
        }
        if (unknownGpu) {
            return unknownResult(ids, need, have);
        }
        return result(ID, PASS, "Роз'ємів живлення відеокарти достатньо.", ids, "required", need, "available", have);
    }

    private static RuleResult unknownResult(List<String> ids, Map<PowerConnector, Integer> need, Map<PowerConnector, Integer> have) {
        return result(ID, UNKNOWN, "Роз'єми живлення частини відеокарт невідомі; для відомих карт роз'ємів достатньо.", ids,
                "required(known)", need, "available", have);
    }
}
