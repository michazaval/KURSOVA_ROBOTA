package ua.forge.api.web;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ua.forge.api.network.NetworkMonitor;
import ua.forge.api.network.NetworkStatus;

/** ONLINE/OFFLINE indicator data; never waits for the network. */
@RestController
@RequestMapping("/api/v1/network")
public class NetworkController {
    private final NetworkMonitor monitor;

    public NetworkController(NetworkMonitor monitor) {
        this.monitor = monitor;
    }

    @GetMapping
    public NetworkStatus status() {
        return monitor.status();
    }

    /** Schedules an immediate re-check and returns the current (not yet updated) status. */
    @PostMapping("/check")
    public NetworkStatus check() {
        return monitor.checkNow();
    }
}
