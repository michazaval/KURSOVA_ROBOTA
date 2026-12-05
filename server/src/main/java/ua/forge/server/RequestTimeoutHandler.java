package ua.forge.server;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestTimeoutException;

@RestControllerAdvice
final class RequestTimeoutHandler {
    @ExceptionHandler({AsyncRequestTimeoutException.class, InterruptedException.class})
    ProblemDetail timedOut() {
        var problem = ProblemDetail.forStatus(HttpStatus.SERVICE_UNAVAILABLE);
        problem.setProperty("code", "request-timeout");
        return problem;
    }
}
