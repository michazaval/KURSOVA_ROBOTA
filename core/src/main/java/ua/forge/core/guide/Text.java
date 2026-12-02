package ua.forge.core.guide;

import ua.forge.core.domain.Checks;
import ua.forge.core.domain.ValidationException;

import java.util.List;

/** Validation of user-visible content strings: bounded, no control characters, no markup. */
final class Text {
    private Text() {
    }

    static String required(String value, String field, int max) {
        String text = Checks.text(value, field, max);
        text.codePoints().forEach(cp -> {
            int type = Character.getType(cp);
            boolean control = type == Character.CONTROL && cp != '\n';
            // FORMAT covers zero-width characters and bidi overrides; they can hide or reorder text.
            if (cp == '<' || cp == '>' || control || type == Character.FORMAT) {
                throw new ValidationException(field + " contains markup, control or invisible formatting characters");
            }
        });
        return text;
    }

    static List<String> list(List<String> values, String field, int maxItems, int maxLength) {
        if (values == null) {
            return List.of();
        }
        if (values.size() > maxItems) {
            throw new ValidationException(field + " has more than " + maxItems + " items");
        }
        return values.stream().map(v -> required(v, field, maxLength)).toList();
    }

    static List<String> ids(List<String> values, String field, int maxItems) {
        if (values == null) {
            return List.of();
        }
        if (values.size() > maxItems) {
            throw new ValidationException(field + " has more than " + maxItems + " items");
        }
        values.forEach(v -> Checks.id(v, field));
        if (values.stream().distinct().count() != values.size()) {
            throw new ValidationException(field + " contains duplicates");
        }
        return List.copyOf(values);
    }
}
