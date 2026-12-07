package ua.forge.api;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

/** The API must listen on 127.0.0.1 whatever the inherited settings say (NFR04). */
class LoopbackBindingTest {
    @TempDir
    Path data;

    @Test
    void externalSettingsCannotWidenOrMoveTheListenAddress() throws IOException {
        // command-line arguments outrank environment variables, system properties and config files
        for (String address : new String[]{"0.0.0.0", "::", "127.0.0.3"}) {
            try (ConfigurableApplicationContext context = SpringApplication.run(ForgeApiApplication.class,
                    "--server.address=" + address, "--server.port=0", "--forge.data-dir=" + data.resolve("d"),
                    "--forge.api-token=0123456789012345678901234567890123456789")) {
                int port = context.getEnvironment().getRequiredProperty("local.server.port", Integer.class);
                connect("127.0.0.1", port);
                // a wildcard socket would accept this other loopback address too
                assertThrows(IOException.class, () -> connect("127.0.0.2", port), address);
            }
        }
    }

    private static void connect(String host, int port) throws IOException {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host, port), 2000);
        }
    }
}
