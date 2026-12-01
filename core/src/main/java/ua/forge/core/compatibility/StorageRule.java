package ua.forge.core.compatibility;

import ua.forge.core.domain.*;

import java.util.*;

import static ua.forge.core.compatibility.CompatibilityStatus.*;
import static ua.forge.core.compatibility.Rules.result;

/** Drives consume M.2 slots or SATA ports; their count must not exceed what the board offers. */
public final class StorageRule implements CompatibilityRule {
    public static final String ID = "storage";

    @Override
    public String id() { return ID; }

    @Override
    public RuleResult evaluate(ResolvedBuild build) {
        List<ResolvedBuild.Item<Storage>> drives = build.storage();
        Optional<Motherboard> board = build.motherboard();
        if (drives.isEmpty() || board.isEmpty()) {
            return RuleResult.notApplicable(ID, "Потрібні накопичувач і плата.");
        }
        List<String> ids = new ArrayList<>(List.of(board.get().getId()));
        int m2 = 0;
        int sata = 0;
        boolean unknown = false;
        for (ResolvedBuild.Item<Storage> drive : drives) {
            ids.add(drive.component().getId());
            StorageInterface iface = drive.component().getStorageInterface();
            if (iface == null) {
                unknown = true;
            } else if (iface.usesM2Slot()) {
                m2 += drive.quantity();
            } else {
                sata += drive.quantity();
            }
        }
        Integer m2Slots = board.get().getM2Slots();
        Integer sataPorts = board.get().getSataPorts();
        if (m2 > 0 && m2Slots == null || sata > 0 && sataPorts == null) {
            unknown = true;
        }
        if (m2Slots != null && m2 > m2Slots) {
            return result(ID, CONFLICT, "M.2-накопичувачів " + m2 + ", а слотів M.2 на платі " + m2Slots + ".", ids,
                    "storage.m2", m2, "motherboard.m2Slots", m2Slots);
        }
        if (sataPorts != null && sata > sataPorts) {
            return result(ID, CONFLICT, "SATA-накопичувачів " + sata + ", а портів SATA " + sataPorts + ".", ids,
                    "storage.sata", sata, "motherboard.sataPorts", sataPorts);
        }
        if (unknown) {
            return result(ID, UNKNOWN, "Інтерфейс накопичувача або кількість слотів плати невідомі.", ids,
                    "storage.m2", m2, "storage.sata", sata);
        }
        return result(ID, PASS, "Достатньо слотів: M.2 " + m2 + "/" + m2Slots + ", SATA " + sata + "/" + sataPorts + ".", ids,
                "storage.m2", m2, "storage.sata", sata);
    }
}
