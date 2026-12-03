package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/** CPU socket must equal motherboard socket (e.g. AM5 CPU on an LGA1700 board is a conflict). */
public final class SocketRule implements CompatibilityRule {
    public static final String ID = "socket";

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
        String boardSocket = board.get().getSocket();
        List<String> ids = List.of(cpu.get().getId(), board.get().getId());
        if (cpuSocket == null || boardSocket == null) {
            return result(ID, UNKNOWN, "Сокет процесора або плати невідомий — сумісність не підтверджено.", ids,
                    "cpu.socket", cpuSocket, "motherboard.socket", boardSocket);
        }
        if (!cpuSocket.equals(boardSocket)) {
            return result(ID, CONFLICT, "Процесор із сокетом " + cpuSocket + " не встановлюється в плату із сокетом "
                    + boardSocket + ".", ids, "cpu.socket", cpuSocket, "motherboard.socket", boardSocket);
        }
        return result(ID, PASS, "Сокет " + cpuSocket + " збігається.", ids,
                "cpu.socket", cpuSocket, "motherboard.socket", boardSocket);
    }
}
