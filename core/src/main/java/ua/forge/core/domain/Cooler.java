package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Map;
import java.util.OptionalInt;
import java.util.Set;

/** Охолодження процесора: повітряне або рідинне, підтримувані сокети, висота чи довжина радіатора. */
public final class Cooler extends Component {
    static final int ESTIMATED_DRAW_AIR_W = 5;
    static final int ESTIMATED_DRAW_AIO_W = 15;

    private final CoolerType coolerType;
    private final Set<String> sockets;
    private final Integer heightMm;
    private final Integer radiatorSizeMm;

    @JsonCreator
    public Cooler(String id, String name, String manufacturer, String mpn, Verification verification,
                  String sourceUrl, CoolerType coolerType, Set<String> sockets, Integer heightMm,
                  Integer radiatorSizeMm) {
        super(id, name, manufacturer, mpn, verification, sourceUrl);
        this.coolerType = coolerType;
        this.sockets = Checks.tokens(sockets, "sockets");
        this.heightMm = Checks.positive(heightMm, "heightMm", 300);
        this.radiatorSizeMm = Checks.positive(radiatorSizeMm, "radiatorSizeMm", 560);
        if (coolerType == CoolerType.AIR && radiatorSizeMm != null) {
            throw new ValidationException("AIR cooler cannot declare radiatorSizeMm");
        }
    }

    @Override
    public ComponentCategory category() {
        return ComponentCategory.COOLER;
    }

    @Override
    public OptionalInt estimatedPowerDrawW() {
        if (coolerType == null) {
            return OptionalInt.empty();
        }
        return OptionalInt.of(coolerType == CoolerType.AIO ? ESTIMATED_DRAW_AIO_W : ESTIMATED_DRAW_AIR_W);
    }

    @Override
    protected void putSpecs(Map<String, Object> specs) {
        specs.put("coolerType", coolerType);
        specs.put("heightMm", heightMm);
        specs.put("radiatorSizeMm", radiatorSizeMm);
    }

    public CoolerType getCoolerType() { return coolerType; }
    public Set<String> getSockets() { return sockets; }
    public Integer getHeightMm() { return heightMm; }
    public Integer getRadiatorSizeMm() { return radiatorSizeMm; }
}
