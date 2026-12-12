package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Map;
import java.util.OptionalInt;

/** Накопичувач: інтерфейс і місткість. Споживання оцінюється за типом інтерфейсу. */
public final class Storage extends Component {
    static final int ESTIMATED_DRAW_SSD_W = 8;
    static final int ESTIMATED_DRAW_HDD_W = 10;

    private final StorageInterface storageInterface;
    private final Integer capacityGb;

    @JsonCreator
    public Storage(String id, String name, String manufacturer, String mpn, Verification verification,
                   String sourceUrl, StorageInterface storageInterface, Integer capacityGb) {
        super(id, name, manufacturer, mpn, verification, sourceUrl);
        this.storageInterface = storageInterface;
        this.capacityGb = Checks.positive(capacityGb, "capacityGb", 1_000_000);
    }

    @Override
    public ComponentCategory category() {
        return ComponentCategory.STORAGE;
    }

    @Override
    public OptionalInt estimatedPowerDrawW() {
        if (storageInterface == null) {
            return OptionalInt.empty();
        }
        return OptionalInt.of(storageInterface == StorageInterface.SATA_35 ? ESTIMATED_DRAW_HDD_W : ESTIMATED_DRAW_SSD_W);
    }

    @Override
    protected void putSpecs(Map<String, Object> specs) {
        specs.put("storageInterface", storageInterface);
        specs.put("capacityGb", capacityGb);
    }

    public StorageInterface getStorageInterface() { return storageInterface; }
    public Integer getCapacityGb() { return capacityGb; }
}
