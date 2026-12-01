package ua.forge.core.persistence;

/** Stored or imported JSON is unreadable, has an unsupported schema version or violates domain validation. */
public class DataFormatException extends RuntimeException {
    public DataFormatException(String message, Throwable cause) {
        super(message, cause);
    }

    public DataFormatException(String message) {
        super(message);
    }
}
