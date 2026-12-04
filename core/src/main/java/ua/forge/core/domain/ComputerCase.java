package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Map;
import java.util.OptionalInt;
import java.util.Set;

/** Корпус: підтримувані форм-фактори плати й блока живлення, місце для відеокарти, кулера та радіаторів. */
public final class ComputerCase extends Component {
    private final Set<FormFactor> motherboardFormFactors;
    private final Set<PsuFormFactor> psuFormFactors;
    private final Integer maxGpuLengthMm;
    private final Integer maxCoolerHeightMm;
    private final Set<Integer> radiatorSizesMm;

    @JsonCreator
    public ComputerCase(String id, String name, String manufacturer, String mpn, Verification verification,
                        String sourceUrl, Set<FormFactor> motherboardFormFactors,
                        Set<PsuFormFactor> psuFormFactors, Integer maxGpuLengthMm, Integer maxCoolerHeightMm,
                        Set<Integer> radiatorSizesMm) {
        super(id, name, manufacturer, mpn, verification, sourceUrl);
        this.motherboardFormFactors = Checks.enumSet(motherboardFormFactors, FormFactor.class, "motherboardFormFactors");
        this.psuFormFactors = Checks.enumSet(psuFormFactors, PsuFormFactor.class, "psuFormFactors");
        this.maxGpuLengthMm = Checks.positive(maxGpuLengthMm, "maxGpuLengthMm", 800);
        this.maxCoolerHeightMm = Checks.positive(maxCoolerHeightMm, "maxCoolerHeightMm", 300);
        if (radiatorSizesMm != null) {
            radiatorSizesMm.forEach(size -> Checks.positive(size, "radiatorSizesMm", 560));
            this.radiatorSizesMm = Set.copyOf(radiatorSizesMm);
        } else {
            this.radiatorSizesMm = null;
        }
    }

    @Override
    public ComponentCategory category() {
        return ComponentCategory.CASE;
    }

    @Override
    public OptionalInt estimatedPowerDrawW() {
        return OptionalInt.of(0);
    }

    @Override
    protected void putSpecs(Map<String, Object> specs) {
        specs.put("maxGpuLengthMm", maxGpuLengthMm);
        specs.put("maxCoolerHeightMm", maxCoolerHeightMm);
    }

    public Set<FormFactor> getMotherboardFormFactors() { return motherboardFormFactors; }
    public Set<PsuFormFactor> getPsuFormFactors() { return psuFormFactors; }
    public Integer getMaxGpuLengthMm() { return maxGpuLengthMm; }
    public Integer getMaxCoolerHeightMm() { return maxCoolerHeightMm; }
    /** Підтримувані довжини радіаторів (240, 360 тощо); порожня множина — кріплень немає, null — невідомо. */
    public Set<Integer> getRadiatorSizesMm() { return radiatorSizesMm; }
}
