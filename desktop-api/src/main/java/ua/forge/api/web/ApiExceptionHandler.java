package ua.forge.api.web;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import ua.forge.core.catalog.DuplicateIdException;
import ua.forge.core.catalog.NotFoundException;
import ua.forge.core.domain.StaleBuildException;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.persistence.DataFormatException;
import ua.forge.core.persistence.StorageException;

/**
 * Uniform RFC 9457 error contract for every failure, including framework errors (unknown path, wrong method,
 * unsupported media type, unparsable body) and unexpected exceptions. Every body carries a stable {@code code};
 * internal details (paths, stack traces) are logged, not returned.
 */
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {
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

    @ExceptionHandler(Exception.class)
    ProblemDetail unexpected(Exception e) {
        log.error("Unexpected API failure", e);
        return problem(HttpStatus.INTERNAL_SERVER_ERROR, "internal", "Unexpected error");
    }

    /** Adds {@code code} to the problem bodies Spring MVC creates for framework exceptions. */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(Exception ex, Object body, HttpHeaders headers,
                                                             HttpStatusCode status, WebRequest request) {
        ProblemDetail detail = body instanceof ProblemDetail p ? p : ProblemDetail.forStatus(status);
        detail.setProperty("code", frameworkCode(status.value()));
        return super.handleExceptionInternal(ex, detail, headers, status, request);
    }

    static String frameworkCode(int status) {
        return switch (status) {
            case 400 -> "malformed-request";
            case 404 -> "not-found";
            case 405 -> "method-not-allowed";
            case 406 -> "not-acceptable";
            case 413 -> "payload-too-large";
            case 415 -> "unsupported-media-type";
            default -> status >= 500 ? "internal" : "http-" + status;
        };
    }

    private static ProblemDetail problem(HttpStatus status, String code, String detail) {
        ProblemDetail p = ProblemDetail.forStatusAndDetail(status, detail);
        p.setProperty("code", code);
        return p;
    }
}
