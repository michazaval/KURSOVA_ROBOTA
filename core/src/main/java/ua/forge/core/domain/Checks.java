package ua.forge.core.domain;

import java.net.URI;
import java.util.Collection;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Small validation helpers shared by domain constructors. Null numeric values mean "unknown" and are allowed. */
public final class Checks {
    public static final Pattern ID_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9-]{1,63}$");

    private Checks() {
    }

    public static String id(String value, String field) {
        if (value == null || !ID_PATTERN.matcher(value).matches()) {
            throw new ValidationException(field + " must match " + ID_PATTERN.pattern() + ": " + value);
        }
        return value;
    }

    public static String text(String value, String field, int maxLength) {
        if (value == null || value.isBlank()) {
            throw new ValidationException(field + " is required");
        }
        String trimmed = value.strip();
        if (trimmed.length() > maxLength) {
            throw new ValidationException(field + " is longer than " + maxLength + " characters");
        }
        return trimmed;
    }

    public static String optionalText(String value, String field, int maxLength) {
        return value == null || value.isBlank() ? null : text(value, field, maxLength);
    }

    /** Upper-cases socket/chipset style identifiers so that "am5" and "AM5" compare equal. */
    public static String token(String value, String field) {
        String text = optionalText(value, field, 32);
        return text == null ? null : text.toUpperCase(java.util.Locale.ROOT).replace(' ', '-');
    }

    public static Integer positive(Integer value, String field, int max) {
        if (value != null && (value <= 0 || value > max)) {
            throw new ValidationException(field + " must be in 1.." + max + ": " + value);
        }
        return value;
    }

    public static Integer nonNegative(Integer value, String field, int max) {
        if (value != null && (value < 0 || value > max)) {
            throw new ValidationException(field + " must be in 0.." + max + ": " + value);
        }
        return value;
    }

    public static Double positive(Double value, String field, double max) {
        if (value != null && (!(value > 0) || value > max)) {
            throw new ValidationException(field + " must be in (0, " + max + "]: " + value);
        }
        return value;
    }

    /** Only absolute https URLs are accepted, so the UI never opens javascript:, file: or plain-http links. */
    public static String httpsUrl(String value, String field) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            URI uri = new URI(value.strip());
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null) {
                throw new ValidationException(field + " must be an absolute https URL without credentials");
            }
            return uri.toString();
        } catch (java.net.URISyntaxException e) {
            throw new ValidationException(field + " is not a valid URL");
        }
    }

    /** Copies an enum set; null stays null (unknown), empty is rejected because it carries no information. */
    public static <E extends Enum<E>> Set<E> enumSet(Collection<E> values, Class<E> type, String field) {
        if (values == null) {
            return null;
        }
        if (values.isEmpty() || values.stream().anyMatch(java.util.Objects::isNull)) {
            throw new ValidationException(field + " must be omitted when unknown, not empty");
        }
        return Set.copyOf(EnumSet.copyOf(values));
    }

    public static Set<String> tokens(Collection<String> values, String field) {
        if (values == null) {
            return null;
        }
        if (values.isEmpty()) {
            throw new ValidationException(field + " must be omitted when unknown, not empty");
        }
        return values.stream().map(v -> {
            String t = token(v, field);
            if (t == null) {
                throw new ValidationException(field + " contains a blank value");
            }
            return t;
        }).collect(java.util.stream.Collectors.toUnmodifiableSet());
    }

    public static <K> Map<K, Integer> counts(Map<K, Integer> values, String field) {
        if (values == null) {
            return null;
        }
        values.forEach((k, v) -> {
            if (k == null || v == null || v < 0 || v > 16) {
                throw new ValidationException(field + " has an invalid entry: " + k + "=" + v);
            }
        });
        return Map.copyOf(values);
    }
}
