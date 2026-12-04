package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Map;
import java.util.OptionalInt;

/** Комплект пам’яті, як продається: {@code modules} планок по {@code capacityPerModuleGb} ГБ. */
public final class Memory extends Component {
    static final int ESTIMATED_DRAW_PER_MODULE_W = 5;

    private final MemoryType memoryType;
    private final Integer modules;
    private final Integer capacityPerModuleGb;
    private final Integer speedMts;

    @JsonCreator
    public Memory(String id, String name, String manufacturer, String mpn, Verification verification,
                  String sourceUrl, MemoryType memoryType, Integer modules, Integer capacityPerModuleGb,
                  Integer speedMts) {
        super(id, name, manufacturer, mpn, verification, sourceUrl);
        this.memoryType = memoryType;
        this.modules = Checks.positive(modules, "modules", 16);
        this.capacityPerModuleGb = Checks.positive(capacityPerModuleGb, "capacityPerModuleGb", 1024);
        this.speedMts = Checks.positive(speedMts, "speedMts", 20000);
    }

    @Override
    public ComponentCategory category() {
        return ComponentCategory.MEMORY;
    }

    @Override
    public OptionalInt estimatedPowerDrawW() {
        return modules == null ? OptionalInt.empty() : OptionalInt.of(modules * ESTIMATED_DRAW_PER_MODULE_W);
    }

    @Override
    protected void putSpecs(Map<String, Object> specs) {
        specs.put("memoryType", memoryType);
        specs.put("modules", modules);
        specs.put("capacityPerModuleGb", capacityPerModuleGb);
        specs.put("totalCapacityGb", totalCapacityGb());
        specs.put("speedMts", speedMts);
    }

    /** Загальний обсяг комплекту або null, якщо невідомий хоч один множник. */
    public Integer totalCapacityGb() {
        return modules == null || capacityPerModuleGb == null ? null : modules * capacityPerModuleGb;
    }

    public MemoryType getMemoryType() { return memoryType; }
    public Integer getModules() { return modules; }
    public Integer getCapacityPerModuleGb() { return capacityPerModuleGb; }
    public Integer getSpeedMts() { return speedMts; }
}
