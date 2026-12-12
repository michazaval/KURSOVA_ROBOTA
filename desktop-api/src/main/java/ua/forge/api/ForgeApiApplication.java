package ua.forge.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.boot.web.server.ConfigurableWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.context.annotation.Bean;

import java.net.InetAddress;
import java.net.UnknownHostException;

/** Local desktop API. Started by the Electron main process; listens on loopback only. */
@SpringBootApplication
@ConfigurationPropertiesScan
public class ForgeApiApplication {
    /**
     * Pins the listener to 127.0.0.1. Unlike {@code server.address} in the configuration file this cannot be widened by
     * an inherited {@code SERVER_ADDRESS}, system property or argument: an unordered customizer runs after the one that
     * applies external settings.
     */
    @Bean
    WebServerFactoryCustomizer<ConfigurableWebServerFactory> loopbackOnly() throws UnknownHostException {
        InetAddress loopback = InetAddress.getByAddress(new byte[]{127, 0, 0, 1});
        return factory -> factory.setAddress(loopback);
    }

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
