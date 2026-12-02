package ua.forge.core.catalog;

import ua.forge.core.domain.ValidationException;

public class DuplicateIdException extends ValidationException {
    public DuplicateIdException(String id) {
        super("Component id already exists: " + id);
    }
}
