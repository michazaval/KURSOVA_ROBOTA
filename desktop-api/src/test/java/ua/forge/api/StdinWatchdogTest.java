package ua.forge.api;

import org.junit.jupiter.api.Test;

import java.io.PipedInputStream;
import java.io.PipedOutputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

class StdinWatchdogTest {
    @Test
    void firesOnlyWhenTheInputEnds() throws Exception {
        PipedOutputStream parent = new PipedOutputStream();
        PipedInputStream in = new PipedInputStream(parent);
        CountDownLatch closed = new CountDownLatch(1);
        StdinWatchdog.watch(in, closed::countDown);
        parent.write("keep-alive".getBytes());
        parent.flush();
        assertFalse(closed.await(300, TimeUnit.MILLISECONDS), "data on stdin must not stop the API");
        parent.close();
        assertTrue(closed.await(3, TimeUnit.SECONDS), "EOF means the parent is gone");
    }
}
