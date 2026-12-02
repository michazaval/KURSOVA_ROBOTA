package ua.forge.api;

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;

/**
 * Lets the desktop shell own the process lifetime: when the environment variable {@code FORGE_EXIT_ON_STDIN_CLOSE}
 * is {@code 1}, the API exits as soon as its standard input reaches end of file. Electron keeps the pipe open, so the pipe
 * closes when Electron exits for any reason (including a crash or a kill), and no orphaned Java process stays behind.
 */
@Component
public class StdinWatchdog {
    static final String ENV = "FORGE_EXIT_ON_STDIN_CLOSE";

    @EventListener(ApplicationReadyEvent.class)
    void start() {
        if ("1".equals(System.getenv(ENV))) {
            watch(System.in, () -> System.exit(0));
        }
    }

    /** Starts a daemon thread that calls {@code onClose} when {@code in} ends or fails. */
    static Thread watch(InputStream in, Runnable onClose) {
        Thread thread = new Thread(() -> {
            try {
                byte[] buffer = new byte[256];
                while (in.read(buffer) != -1) {
                    // discard
                }
            } catch (IOException ignored) {
                // a broken pipe means the parent is gone as well
            }
            onClose.run();
        }, "forge-stdin-watchdog");
        thread.setDaemon(true);
        thread.start();
        return thread;
    }
}
