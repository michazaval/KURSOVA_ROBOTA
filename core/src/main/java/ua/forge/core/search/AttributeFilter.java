package ua.forge.core.search;

import ua.forge.core.domain.ValidationException;

import java.util.Locale;
import java.util.Map;

/**
 * A predicate over {@link ua.forge.core.domain.Component#specs()}. A component whose attribute is unknown
 * never matches a filter on that attribute.
 */
public sealed interface AttributeFilter {
    String attribute();

    boolean matches(Map<String, Object> specs);

    /** Inclusive numeric range; either bound may be null. */
    record Range(String attribute, Double min, Double max) implements AttributeFilter {
        public Range {
            requireAttribute(attribute);
            if (min == null && max == null) {
                throw new ValidationException("range filter on " + attribute + " needs min or max");
            }
            if (min != null && max != null && min > max) {
                throw new ValidationException("range filter on " + attribute + " has min > max");
            }
        }

        @Override
        public boolean matches(Map<String, Object> specs) {
            if (!(specs.get(attribute) instanceof Number number)) {
                return false;
            }
            double value = number.doubleValue();
            return (min == null || value >= min) && (max == null || value <= max);
        }
    }

    /** Case-insensitive equality on the textual form (enums, booleans, sockets). */
    record Equals(String attribute, String value) implements AttributeFilter {
        public Equals {
            requireAttribute(attribute);
            if (value == null || value.isBlank()) {
                throw new ValidationException("equals filter on " + attribute + " needs a value");
            }
        }

        @Override
        public boolean matches(Map<String, Object> specs) {
            Object actual = specs.get(attribute);
            return actual != null && String.valueOf(actual).equalsIgnoreCase(value.strip());
        }
    }

    private static void requireAttribute(String attribute) {
        if (attribute == null || !attribute.matches("[A-Za-z][A-Za-z0-9]{0,40}")) {
            throw new ValidationException("invalid filter attribute: " + attribute);
        }
    }

    static String normalize(String text) {
        return text.toLowerCase(Locale.ROOT);
    }
}
