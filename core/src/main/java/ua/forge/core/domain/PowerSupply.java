package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonCreator;

import java.util.Map;
import java.util.OptionalInt;

/** Блок живлення: номінальна потужність, форм-фактор, клас ефективності та роз’єми для відеокарти. */
public final class PowerSupply extends Component {
    private final Integer wattage;
    private final PsuFormFactor formFactor;
    private final String efficiency;
    private final Map<PowerConnector, Integer> connectors;

    /** @param connectors наявні роз’єми живлення відеокарти (власні, без перехідників); null — невідомо */
    @JsonCreator
    public PowerSupply(String id, String name, String manufacturer, String mpn, Verification verification,
                       String sourceUrl, Integer wattage, PsuFormFactor formFactor, String efficiency,
                       Map<PowerConnector, Integer> connectors) {
        super(id, name, manufacturer, mpn, verification, sourceUrl);
        this.wattage = Checks.positive(wattage, "wattage", 3000);
        this.formFactor = formFactor;
        this.efficiency = Checks.optionalText(efficiency, "efficiency", 32);
        this.connectors = Checks.counts(connectors, "connectors");
    }

    @Override
    public ComponentCategory category() {
        return ComponentCategory.PSU;
    }

    /** Блок живлення віддає енергію; власні втрати не віднімаються від номінальної потужності. */
    @Override
    public OptionalInt estimatedPowerDrawW() {
        return OptionalInt.of(0);
    }

    @Override
    protected void putSpecs(Map<String, Object> specs) {
        specs.put("wattage", wattage);
        specs.put("formFactor", formFactor);
        specs.put("efficiency", efficiency);
    }

    public Integer getWattage() { return wattage; }
    public PsuFormFactor getFormFactor() { return formFactor; }
    public String getEfficiency() { return efficiency; }
    public Map<PowerConnector, Integer> getConnectors() { return connectors; }
}
