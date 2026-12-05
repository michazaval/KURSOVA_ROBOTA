package ua.forge.server.copilot;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class CopilotExecutors {
    @Bean(destroyMethod = "shutdownNow")
    ExecutorService copilotModelWork() {
        return new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(4),
                Thread.ofPlatform().name("forge-model-", 0).factory());
    }
}
