package ua.forge.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/** Local desktop API. Started by the Electron main process; listens on loopback only. */
@SpringBootApplication
@ConfigurationPropertiesScan
public class ForgeApiApplication {
    public static void main(String[] args) {
        SpringApplication.run(ForgeApiApplication.class, args);
    }
}
