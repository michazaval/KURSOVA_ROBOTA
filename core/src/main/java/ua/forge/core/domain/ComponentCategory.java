package ua.forge.core.domain;

/** Hardware categories supported by the P0 catalog. Extended categories are added deliberately later. */
public enum ComponentCategory {
    CPU("Процесор"),
    MOTHERBOARD("Материнська плата"),
    MEMORY("Оперативна пам'ять"),
    GPU("Відеокарта"),
    STORAGE("Накопичувач"),
    PSU("Блок живлення"),
    CASE("Корпус"),
    COOLER("Охолодження");

    private final String displayNameUk;

    ComponentCategory(String displayNameUk) {
        this.displayNameUk = displayNameUk;
    }

    public String displayNameUk() {
        return displayNameUk;
    }
}
