package ua.forge.core.recommendation;

import ua.forge.core.domain.*;

import java.util.Comparator;
import java.util.function.Function;

/**
 * Transparent per-purpose ranking from catalog attributes. Higher is better unless stated; unknown values rank
 * last; ties are broken by component id. These are ordering heuristics, not performance claims.
 */
final class PurposeRanking {
    private PurposeRanking() {
    }

    static Comparator<Component> forCategory(ComponentCategory category, Purpose purpose) {
        Comparator<Component> order = switch (category) {
            case CPU -> purpose == Purpose.WORKSTATION
                    ? desc(c -> ((Processor) c).getCores()).thenComparing(desc(c -> ((Processor) c).getBoostClockGhz()))
                    : purpose == Purpose.GAMING
                    ? desc(c -> ((Processor) c).getBoostClockGhz()).thenComparing(desc(c -> ((Processor) c).getCores()))
                    : desc(c -> ((Processor) c).getCores()).thenComparing(asc(c -> ((Processor) c).getTdpW()));
            case GPU -> purpose == Purpose.BALANCED
                    ? asc(c -> ((GraphicsCard) c).getBoardPowerW()).thenComparing(desc(c -> ((GraphicsCard) c).getVramGb()))
                    : desc(c -> ((GraphicsCard) c).getVramGb()).thenComparing(desc(c -> ((GraphicsCard) c).getBoardPowerW()));
            case MEMORY -> purpose == Purpose.GAMING
                    ? desc(c -> ((Memory) c).getSpeedMts()).thenComparing(desc(c -> ((Memory) c).totalCapacityGb()))
                    : desc(c -> ((Memory) c).totalCapacityGb()).thenComparing(desc(c -> ((Memory) c).getSpeedMts()));
            case STORAGE -> asc((Component c) -> ((Storage) c).getStorageInterface() == null ? null
                    : ((Storage) c).getStorageInterface().ordinal())
                    .thenComparing(desc(c -> ((Storage) c).getCapacityGb()));
            // PSU: smallest sufficient unit is preferred; sufficiency is enforced by the strategy.
            case PSU -> asc(c -> ((PowerSupply) c).getWattage());
            case CASE -> desc(c -> ((ComputerCase) c).getMaxGpuLengthMm());
            case COOLER -> asc((Component c) -> ((Cooler) c).getCoolerType() == null ? null
                    : purpose == Purpose.BALANCED ? ((Cooler) c).getCoolerType().ordinal()
                    : -((Cooler) c).getCoolerType().ordinal());
            case MOTHERBOARD -> desc(c -> ((Motherboard) c).getM2Slots())
                    .thenComparing(desc(c -> ((Motherboard) c).getMaxMemoryGb()));
        };
        return order.thenComparing(Component::getId);
    }

    private static <T extends Comparable<T>> Comparator<Component> desc(Function<Component, T> key) {
        return Comparator.comparing(key, Comparator.nullsLast(Comparator.<T>reverseOrder()));
    }

    private static <T extends Comparable<T>> Comparator<Component> asc(Function<Component, T> key) {
        return Comparator.comparing(key, Comparator.nullsLast(Comparator.<T>naturalOrder()));
    }
}
