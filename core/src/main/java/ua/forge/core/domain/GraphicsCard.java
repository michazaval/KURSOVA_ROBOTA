package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Map;
import java.util.OptionalInt;

/** Відеокарта: графічний чип, обсяг відеопам’яті, довжина, споживання плати та роз’єми живлення. */
public final class GraphicsCard extends Component {
    private final String gpuChip;
    private final Integer vramGb;
    private final Integer lengthMm;
    private final Integer boardPowerW;
    private final Map<PowerConnector, Integer> powerConnectors;

    /** @param powerConnectors потрібні додаткові роз’єми; порожня мапа — не потрібні, null — невідомо */
    @JsonCreator
    public GraphicsCard(String id, String name, String manufacturer, String mpn, Verification verification,
                        String sourceUrl, String gpuChip, Integer vramGb, Integer lengthMm, Integer boardPowerW,
                        Map<PowerConnector, Integer> powerConnectors) {
        super(id, name, manufacturer, mpn, verification, sourceUrl);
        this.gpuChip = Checks.optionalText(gpuChip, "gpuChip", 80);
        this.vramGb = Checks.positive(vramGb, "vramGb", 256);
        this.lengthMm = Checks.positive(lengthMm, "lengthMm", 600);
        this.boardPowerW = Checks.positive(boardPowerW, "boardPowerW", 1500);
        this.powerConnectors = Checks.counts(powerConnectors, "powerConnectors");
    }

    @Override
    public ComponentCategory category() {
        return ComponentCategory.GPU;
    }

    /** Береться опубліковане виробником споживання всієї плати. */
    @Override
    public OptionalInt estimatedPowerDrawW() {
        return boardPowerW == null ? OptionalInt.empty() : OptionalInt.of(boardPowerW);
    }

    @Override
    protected void putSpecs(Map<String, Object> specs) {
        specs.put("gpuChip", gpuChip);
        specs.put("vramGb", vramGb);
        specs.put("lengthMm", lengthMm);
        specs.put("boardPowerW", boardPowerW);
    }

    public String getGpuChip() { return gpuChip; }
    public Integer getVramGb() { return vramGb; }
    public Integer getLengthMm() { return lengthMm; }
    public Integer getBoardPowerW() { return boardPowerW; }
    public Map<PowerConnector, Integer> getPowerConnectors() { return powerConnectors; }
}
