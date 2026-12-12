package ua.forge.core.domain;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.OptionalInt;

/**
 * Абстрактна основа ієрархії комплектуючих (абстракція й успадкування). Клас запечатаний: підкласів рівно вісім, по
 * одному на категорію. Об’єкти незмінні, спільні поля перевіряються тут, типізовані — у підкласах. Значення
 * {@code null} у характеристиці означає «невідомо» і ніколи не вважається сумісним.
 * <p>У JSON поле {@code category} визначає конкретний тип, наприклад {@code {"category":"CPU", ...}}.
 */
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "category")
@JsonSubTypes({
        @JsonSubTypes.Type(value = Processor.class, name = "CPU"),
        @JsonSubTypes.Type(value = Motherboard.class, name = "MOTHERBOARD"),
        @JsonSubTypes.Type(value = Memory.class, name = "MEMORY"),
        @JsonSubTypes.Type(value = GraphicsCard.class, name = "GPU"),
        @JsonSubTypes.Type(value = Storage.class, name = "STORAGE"),
        @JsonSubTypes.Type(value = PowerSupply.class, name = "PSU"),
        @JsonSubTypes.Type(value = ComputerCase.class, name = "CASE"),
        @JsonSubTypes.Type(value = Cooler.class, name = "COOLER")
})
@JsonInclude(JsonInclude.Include.NON_NULL)
@JsonPropertyOrder({"id", "name", "manufacturer", "mpn", "verification", "sourceUrl"})
public abstract sealed class Component
        permits Processor, Motherboard, Memory, GraphicsCard, Storage, PowerSupply, ComputerCase, Cooler {

    private final String id;
    private final String name;
    private final String manufacturer;
    private final String mpn;
    private final Verification verification;
    private final String sourceUrl;

    protected Component(String id, String name, String manufacturer, String mpn,
                        Verification verification, String sourceUrl) {
        this.id = Checks.id(id, "id");
        this.name = Checks.text(name, "name", 160);
        this.manufacturer = Checks.text(manufacturer, "manufacturer", 80);
        this.mpn = Checks.optionalText(mpn, "mpn", 80);
        this.verification = verification == null ? Verification.UNVERIFIED : verification;
        this.sourceUrl = Checks.httpsUrl(sourceUrl, "sourceUrl");
        if (this.verification == Verification.VERIFIED && this.sourceUrl == null) {
            throw new ValidationException("VERIFIED component " + id + " requires sourceUrl");
        }
    }

    /** Категорія визначається конкретним типом, тому не може йому суперечити. */
    @JsonIgnore
    public abstract ComponentCategory category();

    /**
     * Оцінка тривалого споживання у ватах для правила живлення; порожньо, якщо невідомо. Кожен підклас
     * рахує її по-своєму (поліморфізм). Це оцінка, а не вимірювання.
     */
    @JsonIgnore
    public abstract OptionalInt estimatedPowerDrawW();

    /**
     * Характеристики для пошуку, фільтрів і показу; невідомі пропускаються. «Шаблонний метод»: спільна частина тут,
     * а характеристики категорії додає {@link #putSpecs(Map)} підкласу.
     */
    @JsonIgnore
    public final Map<String, Object> specs() {
        Map<String, Object> specs = new LinkedHashMap<>();
        specs.put("manufacturer", manufacturer);
        putSpecs(specs);
        specs.values().removeIf(Objects::isNull);
        return specs;
    }

    protected abstract void putSpecs(Map<String, Object> specs);

    public String getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public String getManufacturer() {
        return manufacturer;
    }

    public String getMpn() {
        return mpn;
    }

    public Verification getVerification() {
        return verification;
    }

    public String getSourceUrl() {
        return sourceUrl;
    }

    @Override
    public final boolean equals(Object o) {
        return o instanceof Component other && id.equals(other.id) && category() == other.category();
    }

    @Override
    public final int hashCode() {
        return id.hashCode();
    }

    @Override
    public String toString() {
        return category() + "[" + id + ", " + name + "]";
    }
}
