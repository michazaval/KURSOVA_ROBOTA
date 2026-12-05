package ua.forge.server;

import java.io.IOException;
import java.time.Clock;
import java.util.concurrent.TimeUnit;
import org.apache.coyote.http11.AbstractHttp11Protocol;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.web.servlet.config.annotation.AsyncSupportConfigurer;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.persistence.JsonCodec;

@EnableScheduling
@SpringBootApplication
public class ForgeServer {
    public static void main(String[] args) {
        SpringApplication.run(ForgeServer.class, args);
    }

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    InMemoryCatalog catalog() throws IOException {
        try (var source = new ClassPathResource("seed/catalog.json").getInputStream()) {
            return new InMemoryCatalog(new JsonCodec().readCatalog(source.readAllBytes()).components());
        }
    }

    @Bean
    WebServerFactoryCustomizer<TomcatServletWebServerFactory> uploadTimeout() {
        return factory -> factory.addConnectorCustomizers(connector -> {
            if (connector.getProtocolHandler() instanceof AbstractHttp11Protocol<?> protocol) {
                protocol.setDisableUploadTimeout(false);
                protocol.setConnectionUploadTimeout((int) TimeUnit.SECONDS.toMillis(3));
            }
        });
    }

    @Bean
    ThreadPoolTaskExecutor forgeRequestExecutor() {
        var executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(4);
        executor.setMaxPoolSize(8);
        executor.setQueueCapacity(16);
        executor.setThreadNamePrefix("forge-request-");
        return executor;
    }

    @Bean
    WebMvcConfigurer configureExecutor(ThreadPoolTaskExecutor forgeRequestExecutor) {
        return new WebMvcConfigurer() {
            @Override
            public void configureAsyncSupport(AsyncSupportConfigurer configurer) {
                configurer.setTaskExecutor(forgeRequestExecutor);
            }
        };
    }
}
