package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/** Memory generation versus board and CPU, module count versus slots, and total capacity versus board maximum. */
public final class MemoryRule implements CompatibilityRule {
    public static final String ID = "memory";

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        List<ResolvedBuild.Item<Memory>> kits = build.memory();
        Optional<Motherboard> board = build.motherboard();
        if (kits.isEmpty() || (board.isEmpty() && build.cpu().isEmpty())) {
            return RuleResult.notApplicable(ID, "Потрібні пам'ять і плата або процесор.");
        }
        List<String> ids = new ArrayList<>();
        kits.forEach(k -> ids.add(k.component().getId()));
        board.ifPresent(b -> ids.add(b.getId()));
        build.cpu().ifPresent(c -> ids.add(c.getId()));

        boolean unknown = false;
        int modules = 0;
        int capacity = 0;
        for (ResolvedBuild.Item<Memory> kit : kits) {
            Memory memory = kit.component();
            MemoryType type = memory.getMemoryType();
            if (type == null) {
                unknown = true;
            } else {
                if (board.isPresent() && board.get().getMemoryType() != null && board.get().getMemoryType() != type) {
                    return result(ID, CONFLICT, "Пам'ять " + type + " не підходить до плати з " + board.get().getMemoryType() + ".",
                            ids, "memory.type", type, "motherboard.memoryType", board.get().getMemoryType());
                }
                if (build.cpu().isPresent() && build.cpu().get().getMemoryTypes() != null && !build.cpu().get().supportsMemory(type)) {
                    return result(ID, CONFLICT, "Процесор не підтримує пам'ять " + type + ".", ids,
                            "memory.type", type, "cpu.memoryTypes", build.cpu().get().getMemoryTypes());
                }
                if (board.isPresent() && board.get().getMemoryType() == null
                        || build.cpu().isPresent() && build.cpu().get().getMemoryTypes() == null) {
                    unknown = true;
                }
            }
            if (memory.getModules() == null || memory.totalCapacityGb() == null) {
                unknown = true;
            } else {
                modules += memory.getModules() * kit.quantity();
                capacity += memory.totalCapacityGb() * kit.quantity();
            }
        }
        if (board.isPresent()) {
            Integer slots = board.get().getMemorySlots();
            if (slots != null && modules > slots) {
                return result(ID, CONFLICT, "Модулів пам'яті " + modules + ", а слотів на платі " + slots + ".", ids,
                        "memory.modules", modules, "motherboard.memorySlots", slots);
            }
            Integer max = board.get().getMaxMemoryGb();
            if (max != null && capacity > max) {
                return result(ID, CONFLICT, "Обсяг " + capacity + " ГБ перевищує максимум плати " + max + " ГБ.", ids,
                        "memory.totalGb", capacity, "motherboard.maxMemoryGb", max);
            }
            if (slots == null || max == null) {
                unknown = true;
            }
        } else {
            unknown = true;
        }
        if (unknown) {
            return result(ID, UNKNOWN, "Частина характеристик пам'яті, плати чи процесора невідома.", ids,
                    "memory.modules", modules, "memory.totalGb", capacity);
        }
        return result(ID, PASS, "Тип пам'яті, кількість модулів (" + modules + ") і обсяг (" + capacity + " ГБ) сумісні.", ids,
                "memory.modules", modules, "memory.totalGb", capacity);
    }
}
