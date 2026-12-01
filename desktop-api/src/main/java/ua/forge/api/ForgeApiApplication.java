package ua.forge.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/** Local desktop API. Started by the Electron main process; listens on loopback only. */
@SpringBootApplication
@ConfigurationPropertiesScan
public class ForgeApiApplication {
    /**
     * On startup failure prints one machine-readable line, {@code FORGE_API_FAILED reason=<text>}, and exits with
     * status 1, so the Electron shell can show a meaningful message instead of a silently dead process.
     */
    public static void main(String[] args) {
        try {
            SpringApplication.run(ForgeApiApplication.class, args);
        } catch (Throwable t) {
            Throwable root = t;
            while (root.getCause() != null && root.getCause() != root) {
                root = root.getCause();
            }
            String reason = (root.getClass().getSimpleName() + ": " + root.getMessage()).replaceAll("[\\r\\n]+", " ");
            System.out.println("FORGE_API_FAILED reason=" + reason);
            System.out.flush();
            System.exit(1);
        }
    }
}
