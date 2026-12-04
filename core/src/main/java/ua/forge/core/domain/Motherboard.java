package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Map;
import java.util.OptionalInt;
import java.util.Set;

/** Материнська плата: сокет, форм-фактор, пам’ять, слоти накопичувачів і список підтримуваних процесорів. */
public final class Motherboard extends Component {
    /** Чипсет, VRM і вбудовані контролери: обережна оцінка для планування, а не вимірювання. */
    static final int ESTIMATED_DRAW_W = 50;

    private final String socket;
    private final String chipset;
    private final FormFactor formFactor;
    private final MemoryType memoryType;
    private final Integer memorySlots;
    private final Integer maxMemoryGb;
    private final Integer m2Slots;
    private final Integer sataPorts;
    private final Integer m2SataSlots;
    private final Set<String> supportedCpuIds;

    /**
     * @param m2SataSlots     скільки слотів M.2 приймають накопичувачі M.2 з інтерфейсом SATA; null — невідомо
     * @param supportedCpuIds id процесорів каталогу з підтвердженою підтримкою BIOS; null — невідомо
     */
    @JsonCreator
    public Motherboard(String id, String name, String manufacturer, String mpn, Verification verification,
                       String sourceUrl, String socket, String chipset, FormFactor formFactor,
                       MemoryType memoryType, Integer memorySlots, Integer maxMemoryGb, Integer m2Slots,
                       Integer sataPorts, Integer m2SataSlots, Set<String> supportedCpuIds) {
        super(id, name, manufacturer, mpn, verification, sourceUrl);
        this.socket = Checks.token(socket, "socket");
        this.chipset = Checks.token(chipset, "chipset");
        this.formFactor = formFactor;
        this.memoryType = memoryType;
        this.memorySlots = Checks.positive(memorySlots, "memorySlots", 16);
        this.maxMemoryGb = Checks.positive(maxMemoryGb, "maxMemoryGb", 8192);
        this.m2Slots = Checks.nonNegative(m2Slots, "m2Slots", 16);
        this.sataPorts = Checks.nonNegative(sataPorts, "sataPorts", 32);
        this.m2SataSlots = Checks.nonNegative(m2SataSlots, "m2SataSlots", 16);
        if (m2SataSlots != null && m2Slots != null && m2SataSlots > m2Slots) {
            throw new ValidationException("m2SataSlots cannot exceed m2Slots");
        }
        if (supportedCpuIds != null) {
            supportedCpuIds.forEach(cpu -> Checks.id(cpu, "supportedCpuIds"));
            this.supportedCpuIds = Set.copyOf(supportedCpuIds);
        } else {
            this.supportedCpuIds = null;
        }
    }

    @Override
    public ComponentCategory category() {
        return ComponentCategory.MOTHERBOARD;
    }

    @Override
    public OptionalInt estimatedPowerDrawW() {
        return OptionalInt.of(ESTIMATED_DRAW_W);
    }

    @Override
    protected void putSpecs(Map<String, Object> specs) {
        specs.put("socket", socket);
        specs.put("chipset", chipset);
        specs.put("formFactor", formFactor);
        specs.put("memoryType", memoryType);
        specs.put("memorySlots", memorySlots);
        specs.put("maxMemoryGb", maxMemoryGb);
        specs.put("m2Slots", m2Slots);
        specs.put("sataPorts", sataPorts);
        specs.put("m2SataSlots", m2SataSlots);
    }

    public String getSocket() { return socket; }
    public String getChipset() { return chipset; }
    public FormFactor getFormFactor() { return formFactor; }
    public MemoryType getMemoryType() { return memoryType; }
    public Integer getMemorySlots() { return memorySlots; }
    public Integer getMaxMemoryGb() { return maxMemoryGb; }
    public Integer getM2Slots() { return m2Slots; }
    public Integer getSataPorts() { return sataPorts; }
    public Integer getM2SataSlots() { return m2SataSlots; }
    public Set<String> getSupportedCpuIds() { return supportedCpuIds; }
}
