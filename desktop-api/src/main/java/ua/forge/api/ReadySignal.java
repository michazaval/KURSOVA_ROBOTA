package ua.forge.api;

import org.springframework.boot.web.server.context.WebServerInitializedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.stereotype.Component;

/**
 * Prints one machine-readable line when the HTTP port is bound, so the Electron main process can start using the
 * API even when port 0 (ephemeral) is configured: {@code FORGE_API_READY port=<n>}.
 */
@Component
class ReadySignal implements ApplicationListener<WebServerInitializedEvent> {
    @Override
    public void onApplicationEvent(WebServerInitializedEvent event) {
        System.out.println("FORGE_API_READY port=" + event.getWebServer().getPort());
        System.out.flush();
    }
}
