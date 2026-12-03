package ua.forge.api;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Guard for the offline release (PRD v1.2, issue #13): no production class of the API or the core may reference a
 * JDK HTTP client, URL connection or raw socket client. The remote health client is bonus B2 and lives on a separate
 * branch; reintroducing it here must be a deliberate, reviewed change that updates this test.
 */
class NoOutboundNetworkTest {
    private static final List<String> FORBIDDEN = List.of(
            "java/net/http/HttpClient", "java/net/HttpURLConnection", "javax/net/ssl/HttpsURLConnection",
            "java/net/Socket", "java/nio/channels/SocketChannel", "org/springframework/web/client/RestTemplate",
            "org/springframework/web/reactive/function/client/WebClient", "org/springframework/web/client/RestClient");
    /** Method references are stored as class + member name in the constant pool: flag classes that use both. */
    private static final List<String> URL_CLIENT_MEMBERS = List.of("openConnection", "openStream");

    @Test
    void productionClassesContainNoOutboundNetworkClients() throws IOException {
        Path apiClasses = Path.of("target", "classes");
        Path coreClasses = Path.of("..", "core", "target", "classes");
        assertTrue(Files.isDirectory(apiClasses) && Files.isDirectory(coreClasses), "compiled classes must exist");
        int scanned = 0;
        for (Path root : List.of(apiClasses, coreClasses)) {
            try (Stream<Path> files = Files.walk(root)) {
                for (Path file : files.filter(p -> p.toString().endsWith(".class")).toList()) {
                    String constantPool = new String(Files.readAllBytes(file), StandardCharsets.ISO_8859_1);
                    for (String forbidden : FORBIDDEN) {
                        assertFalse(constantPool.contains(forbidden), file + " references " + forbidden);
                    }
                    if (constantPool.contains("java/net/URL;") || constantPool.contains("java/net/URL\u0001") || constantPool.contains("java/net/URL")) {
                        for (String member : URL_CLIENT_MEMBERS) {
                            assertFalse(constantPool.contains(member), file + " uses java.net.URL." + member);
                        }
                    }
                    scanned++;
                }
            }
        }
        assertTrue(scanned > 50, "scan must cover the application, scanned " + scanned);
    }

    @Test
    void defaultConfigurationNamesNoRemoteServer() throws IOException {
        String properties = Files.readString(Path.of("src", "main", "resources", "application.properties"));
        assertFalse(properties.contains("http://") || properties.contains("https://"), "no URL in default configuration");
        assertFalse(properties.toLowerCase().contains("forge.network"), "no network switch exists in the offline release");
    }
}
