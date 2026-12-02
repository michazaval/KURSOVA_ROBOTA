package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/**
 * Same socket does not guarantee BIOS support. Missing support data stays UNKNOWN; a CPU absent from a known
 * support list is a WARNING (it may need a BIOS update), not a hard conflict.
 */
public final class BiosRule implements CompatibilityRule {
    public static final String ID = "bios";

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        Optional<Processor> cpu = build.cpu();
        Optional<Motherboard> board = build.motherboard();
        if (cpu.isEmpty() || board.isEmpty()) {
            return RuleResult.notApplicable(ID, "Потрібні процесор і материнська плата.");
        }
        String cpuSocket = cpu.get().getSocket();
        if (cpuSocket != null && !cpuSocket.equals(board.get().getSocket())) {
            return RuleResult.notApplicable(ID, "Сокети різні — див. перевірку сокета.");
        }
        List<String> ids = List.of(cpu.get().getId(), board.get().getId());
        Set<String> supported = board.get().getSupportedCpuIds();
        if (supported == null) {
            return result(ID, UNKNOWN, "Немає даних про підтримку цього процесора BIOS плати.", ids,
                    "motherboard.supportedCpuIds", null);
        }
        if (supported.contains(cpu.get().getId())) {
            return result(ID, PASS, "Процесор є у списку підтримки плати.", ids, "motherboard.supportedCpuIds", "містить " + cpu.get().getId());
        }
        return result(ID, WARNING, "Процесора немає у списку підтримки плати — може знадобитися оновлення BIOS.", ids,
                "motherboard.supportedCpuIds", "не містить " + cpu.get().getId());
    }
}
