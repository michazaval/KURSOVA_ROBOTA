package ua.forge.api.web;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import ua.forge.core.catalog.DuplicateIdException;
import ua.forge.core.catalog.NotFoundException;
import ua.forge.core.domain.StaleBuildException;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.persistence.DataFormatException;
import ua.forge.core.persistence.StorageException;

/**
 * Uniform RFC 9457 error contract. Every error carries a stable {@code code} the UI can switch on;
 * internal details (paths, stack traces) are logged, not returned.
 */
@RestControllerAdvice
public class ApiExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(DuplicateIdException.class)
    ProblemDetail duplicate(DuplicateIdException e) {
        return problem(HttpStatus.CONFLICT, "duplicate-id", e.getMessage());
    }

    @ExceptionHandler(ValidationException.class)
    ProblemDetail validation(ValidationException e) {
        return problem(HttpStatus.BAD_REQUEST, "validation", e.getMessage());
    }

    @ExceptionHandler(DataFormatException.class)
    ProblemDetail format(DataFormatException e) {
        return problem(HttpStatus.BAD_REQUEST, "invalid-document", e.getMessage());
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class})
    ProblemDetail unreadable(Exception e) {
        return problem(HttpStatus.BAD_REQUEST, "malformed-request", "Request could not be parsed");
    }

    @ExceptionHandler(NotFoundException.class)
    ProblemDetail notFound(NotFoundException e) {
        return problem(HttpStatus.NOT_FOUND, "not-found", e.getMessage());
    }

    @ExceptionHandler(StaleBuildException.class)
    ProblemDetail stale(StaleBuildException e) {
        ProblemDetail p = problem(HttpStatus.CONFLICT, "stale-build", e.getMessage());
        p.setProperty("currentRevision", e.actual());
        return p;
    }

    @ExceptionHandler(StorageException.class)
    ProblemDetail storage(StorageException e) {
        log.error("Local storage failure", e);
        return problem(HttpStatus.INTERNAL_SERVER_ERROR, "storage", "Local data could not be read or written");
    }

    private static ProblemDetail problem(HttpStatus status, String code, String detail) {
        ProblemDetail p = ProblemDetail.forStatusAndDetail(status, detail);
        p.setProperty("code", code);
        return p;
    }
}
