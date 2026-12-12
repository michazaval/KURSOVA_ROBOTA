package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Map;
import java.util.OptionalInt;
import java.util.Set;

/** Процесор: сокет, ядра й потоки, частота, теплові межі, підтримувані типи пам’яті та вбудована графіка. */
public final class Processor extends Component {
    private final String socket;
    private final Integer cores;
    private final Integer threads;
    private final Double boostClockGhz;
    private final Integer tdpW;
    private final Set<MemoryType> memoryTypes;
    private final Boolean integratedGraphics;
    private final Integer maxPowerW;
    private final Boolean boxCoolerIncluded;

    @JsonCreator
    public Processor(String id, String name, String manufacturer, String mpn, Verification verification,
                     String sourceUrl, String socket, Integer cores, Integer threads, Double boostClockGhz,
                     Integer tdpW, Set<MemoryType> memoryTypes, Boolean integratedGraphics, Integer maxPowerW,
                     Boolean boxCoolerIncluded) {
        super(id, name, manufacturer, mpn, verification, sourceUrl);
        this.socket = Checks.token(socket, "socket");
        this.cores = Checks.positive(cores, "cores", 256);
        this.threads = Checks.positive(threads, "threads", 512);
        if (cores != null && threads != null && threads < cores) {
            throw new ValidationException("threads must be >= cores");
        }
        this.boostClockGhz = Checks.positive(boostClockGhz, "boostClockGhz", 10.0);
        this.tdpW = Checks.positive(tdpW, "tdpW", 1000);
        this.memoryTypes = Checks.enumSet(memoryTypes, MemoryType.class, "memoryTypes");
        this.integratedGraphics = integratedGraphics;
        this.maxPowerW = Checks.positive(maxPowerW, "maxPowerW", 1500);
        if (maxPowerW != null && tdpW != null && maxPowerW < tdpW) {
            throw new ValidationException("maxPowerW must be >= tdpW");
        }
        this.boxCoolerIncluded = boxCoolerIncluded;
    }

    @Override
    public ComponentCategory category() {
        return ComponentCategory.CPU;
    }

    /**
     * Ліміт потужності процесора (package power, PPT/PL2) від виробника, якщо відомий, інакше номінальний TDP,
     * який може бути значно нижчим за реальне тривале споживання. Яке значення взято, повідомляє
     * {@link #powerEstimateBasis()}.
     */
    @Override
    public OptionalInt estimatedPowerDrawW() {
        if (maxPowerW != null) {
            return OptionalInt.of(maxPowerW);
        }
        return tdpW == null ? OptionalInt.empty() : OptionalInt.of(tdpW);
    }

    public String powerEstimateBasis() {
        return maxPowerW != null ? "maxPowerW" : tdpW != null ? "tdpW" : "unknown";
    }

    @Override
    protected void putSpecs(Map<String, Object> specs) {
        specs.put("socket", socket);
        specs.put("cores", cores);
        specs.put("threads", threads);
        specs.put("boostClockGhz", boostClockGhz);
        specs.put("tdpW", tdpW);
        specs.put("integratedGraphics", integratedGraphics);
        specs.put("maxPowerW", maxPowerW);
        specs.put("boxCoolerIncluded", boxCoolerIncluded);
    }

    public boolean supportsMemory(MemoryType type) {
        return memoryTypes != null && memoryTypes.contains(type);
    }

    public String getSocket() { return socket; }
    public Integer getCores() { return cores; }
    public Integer getThreads() { return threads; }
    public Double getBoostClockGhz() { return boostClockGhz; }
    public Integer getTdpW() { return tdpW; }
    public Set<MemoryType> getMemoryTypes() { return memoryTypes; }
    public Boolean getIntegratedGraphics() { return integratedGraphics; }
    public Integer getMaxPowerW() { return maxPowerW; }
    public Boolean getBoxCoolerIncluded() { return boxCoolerIncluded; }
}
