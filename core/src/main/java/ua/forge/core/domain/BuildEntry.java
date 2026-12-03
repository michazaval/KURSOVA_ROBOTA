package ua.forge.core.domain;

/** One line of a build: a catalog component reference and how many units of it are installed. */
public record BuildEntry(String componentId, ComponentCategory category, int quantity) {
    public BuildEntry {
        Checks.id(componentId, "componentId");
        if (category == null) {
            throw new ValidationException("category is required");
        }
        if (quantity < 1 || quantity > maxQuantity(category)) {
            throw new ValidationException("quantity " + quantity + " is not allowed for " + category
                    + " (1.." + maxQuantity(category) + ")");
        }
    }

    /** Upper bound of units per category in one build; single-slot categories allow exactly one. */
    public static int maxQuantity(ComponentCategory category) {
        return switch (category) {
            case CPU, MOTHERBOARD, PSU, CASE, COOLER -> 1;
            case MEMORY -> 8;
            case GPU -> 4;
            case STORAGE -> 16;
        };
    }

    public static boolean isSingleSlot(ComponentCategory category) {
        return maxQuantity(category) == 1;
    }

    BuildEntry withQuantity(int newQuantity) {
        return new BuildEntry(componentId, category, newQuantity);
    }
}
