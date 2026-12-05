package ua.forge.server.copilot;

import java.util.List;
import tools.jackson.databind.JsonNode;

interface ModelChoice {
    JsonNode choose(String question, List<ToolRegistry.Tool> definitions) throws ModelUnavailable;

    final class ModelUnavailable extends Exception {
        ModelUnavailable(Throwable cause) {
            super("The local model did not return a usable response", cause);
        }
    }
}
