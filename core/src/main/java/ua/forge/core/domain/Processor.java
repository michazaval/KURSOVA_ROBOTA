package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Map;
import java.util.OptionalInt;
import java.util.Set;

public final class Processor extends Component {
    private final String socket;
    private final Integer cores;
    private final Integer threads;
    private final Double boostClockGhz;
    private final Integer tdpW;
    private final Set<MemoryType> memoryTypes;
    private final Boolean integratedGraphics;

    @JsonCreator
    public Processor(String id, String name, String manufacturer, String mpn, Verification verification,
                     String sourceUrl, String socket, Integer cores, Integer threads, Double boostClockGhz,
                     Integer tdpW, Set<MemoryType> memoryTypes, Boolean integratedGraphics) {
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
    }

    @Override
    public ComponentCategory category() {
        return ComponentCategory.CPU;
    }

    /** Uses the rated TDP as the sustained estimate; short boost power can be higher. */
    @Override
    public OptionalInt estimatedPowerDrawW() {
        return tdpW == null ? OptionalInt.empty() : OptionalInt.of(tdpW);
    }

    @Override
    protected void putSpecs(Map<String, Object> specs) {
        specs.put("socket", socket);
        specs.put("cores", cores);
        specs.put("threads", threads);
        specs.put("boostClockGhz", boostClockGhz);
        specs.put("tdpW", tdpW);
        specs.put("integratedGraphics", integratedGraphics);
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
}
