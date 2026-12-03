package ua.forge.core.upgrade;

import ua.forge.core.domain.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.function.Function;

/**
 * Which catalog attributes of a category are comparable ("higher is better"). Only quantitative attributes are used;
 * categories without a meaningful one (motherboard, case, cooler) get no upgrade proposals. A power supply is offered
 * only if it improves a power warning or conflict.
 */
record UpgradeMetric(String attribute, String labelUk, Function<Component, BigDecimal> value) {

    static List<UpgradeMetric> forCategory(ComponentCategory category) {
        return switch (category) {
            case CPU -> List.of(
                    metric("cores", "ядра", c -> ((Processor) c).getCores()),
                    metric("threads", "потоки", c -> ((Processor) c).getThreads()),
                    metric("boostClockGhz", "макс. частота, ГГц", c -> ((Processor) c).getBoostClockGhz()));
            case GPU -> List.of(metric("vramGb", "відеопам'ять, ГБ", c -> ((GraphicsCard) c).getVramGb()));
            case MEMORY -> List.of(
                    metric("totalCapacityGb", "обсяг, ГБ", c -> ((Memory) c).totalCapacityGb()),
                    metric("speedMts", "швидкість, МТ/с", c -> ((Memory) c).getSpeedMts()));
            case STORAGE -> List.of(metric("capacityGb", "обсяг, ГБ", c -> ((Storage) c).getCapacityGb()));
            case PSU -> List.of(metric("wattage", "потужність, Вт", c -> ((PowerSupply) c).getWattage()));
            case MOTHERBOARD, CASE, COOLER -> List.of();
        };
    }

    private static UpgradeMetric metric(String attribute, String labelUk, Function<Component, Number> getter) {
        return new UpgradeMetric(attribute, labelUk, c -> {
            Number n = getter.apply(c);
            return n == null ? null : new BigDecimal(n.toString());
        });
    }
}
