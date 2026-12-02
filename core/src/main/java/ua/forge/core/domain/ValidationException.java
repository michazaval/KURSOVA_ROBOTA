package ua.forge.core.domain;

/** Thrown when domain input violates a typed constraint. The message is safe to show to the user. */
public class ValidationException extends IllegalArgumentException {
    public ValidationException(String message) {
        super(message);
    }
}
