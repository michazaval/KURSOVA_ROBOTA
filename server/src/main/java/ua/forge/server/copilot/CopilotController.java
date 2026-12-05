package ua.forge.server.copilot;

import java.io.IOException;
import java.io.OutputStream;
import java.time.Duration;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import tools.jackson.databind.json.JsonMapper;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.persistence.JsonCodec;

@RestController
final class CopilotController {
    private static final String NDJSON = "application/x-ndjson";
    private static final long DEADLINE_NANOS = Duration.ofSeconds(25).toNanos();

    private record Event(String type, Object data) {}
    private record Error(String code) {}

    private final JsonMapper json = JsonCodec.strictBuilder().build();
    private final CopilotService service;
    private final ThreadPoolExecutor modelWork;

    CopilotController(CopilotService service, @Qualifier("copilotModelWork") ThreadPoolExecutor modelWork) {
        this.service = service;
        this.modelWork = modelWork;
    }

    @PostMapping(path = "/api/v1/assistant/chat", consumes = MediaType.APPLICATION_JSON_VALUE, produces = NDJSON)
    ResponseEntity<StreamingResponseBody> chat(@RequestBody byte[] body) {
        final CopilotService.Request request;
        final PCBuild snapshot;
        try {
            request = json.readValue(body, CopilotService.Request.class);
            snapshot = service.validate(request);
        } catch (RuntimeException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Copilot input");
        }
        StreamingResponseBody stream = output -> respond(output, request.message(), snapshot);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .contentType(MediaType.parseMediaType(NDJSON)).body(stream);
    }

    private void respond(OutputStream output, String message, PCBuild snapshot) throws IOException {
        var work = new FutureTask<>(() -> service.answer(message, snapshot));
        try {
            modelWork.execute(work);
        } catch (RejectedExecutionException ex) {
            write(output, new Event("error", new Error("assistant-busy")));
            return;
        }

        long deadline = System.nanoTime() + DEADLINE_NANOS;
        try {
            write(output, new Event("started", null));
            while (true) {
                try {
                    var result = work.get(1, TimeUnit.SECONDS);
                    write(output, new Event("result", result));
                    return;
                } catch (TimeoutException ex) {
                    if (System.nanoTime() - deadline >= 0) {
                        write(output, new Event("error", new Error("tool-timeout")));
                        return;
                    }
                    // Detect client disconnect during inference as soon as the transport accepts a heartbeat.
                    write(output, new Event("working", null));
                }
            }
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        } catch (ExecutionException ex) {
            String code = ex.getCause() instanceof ValidationException ? "unverified-assistant-response" : "assistant-unavailable";
            write(output, new Event("error", new Error(code)));
        } finally {
            work.cancel(true);
            modelWork.remove(work);
        }
    }

    private void write(OutputStream output, Event event) throws IOException {
        output.write(json.writeValueAsBytes(event));
        output.write('\n');
        output.flush();
    }
}
