package ua.forge.server.copilot;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

class CopilotControllerTest {
    @Test
    void disconnectedClientFreesItsQueuedSlotWhileModelIsBusy() throws Exception {
        var running = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var workers = new CopilotExecutors().copilotModelWork();
        var service = mock(CopilotService.class);
        try {
            workers.execute(() -> {
                running.countDown();
                try {
                    release.await();
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                }
            });
            assertTrue(running.await(2, TimeUnit.SECONDS));
            for (int i = 0; i < 3; i++) workers.execute(() -> { });

            var response = new CopilotController(service, workers)
                    .chat("{\"message\":\"Check compatibility\"}".getBytes(StandardCharsets.UTF_8));
            var disconnected = new OutputStream() {
                private int flushes;

                @Override
                public void write(int value) { }

                @Override
                public void flush() throws IOException {
                    if (++flushes == 2) {
                        assertEquals(4, workers.getQueue().size());
                        assertThrows(RejectedExecutionException.class, () -> workers.execute(() -> { }));
                        throw new IOException("Client disconnected during heartbeat");
                    }
                }
            };
            assertThrows(IOException.class, () -> response.getBody().writeTo(disconnected));
            assertEquals(3, workers.getQueue().size());
            assertDoesNotThrow(() -> workers.execute(() -> { }));
            verify(service, never()).answer(any(), any());
        } finally {
            workers.shutdownNow();
            release.countDown();
        }
    }
}
