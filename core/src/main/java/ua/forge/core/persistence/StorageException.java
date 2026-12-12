package ua.forge.core.persistence;

/** I/O failure while reading or writing local data. */
public class StorageException extends RuntimeException {
    public StorageException(String message, Throwable cause) {
        super(message, cause);
    }
}
