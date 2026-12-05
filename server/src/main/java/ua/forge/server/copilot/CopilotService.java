package ua.forge.server.copilot;

import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import ua.forge.core.compatibility.CompatibilityStatus;
import ua.forge.core.domain.BuildEntry;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.recommendation.RecommendationResult;
import ua.forge.core.upgrade.UpgradeResult;

@Service
final class CopilotService {
    record Request(String message, ToolRegistry.Snapshot build) {}
    record Change(String kind, String replaceComponentId, List<BuildEntry> entries) {}
    record Result(String tool, Object javaResult, List<Change> proposals) {}

    private final ToolRegistry tools;
    private final ModelChoice model;

    CopilotService(ToolRegistry tools, ModelChoice model) {
        this.tools = tools;
        this.model = model;
    }

    PCBuild validate(Request request) {
        if (request == null || request.message() == null || request.message().isBlank() || request.message().length() > 2000) {
            throw new ValidationException("Invalid Copilot question");
        }
        return tools.buildFrom(request.build());
    }

    Result answer(String question, PCBuild snapshot) throws ModelChoice.ModelUnavailable {
        JsonNode response = model.choose(question, tools.definitions());
        if (response == null || !response.isObject()) {
            throw new ValidationException("Invalid model response");
        }
        JsonNode message = response.path("message");
        JsonNode calls = message.path("tool_calls");
        if (!"assistant".equals(message.path("role").asString()) || !calls.isArray() || calls.size() != 1) {
            throw new ValidationException("Copilot requires one structured tool call");
        }
        JsonNode function = calls.get(0).path("function");
        JsonNode name = function.path("name");
        if (!name.isString()) throw new ValidationException("Invalid tool name");
        String tool = name.asString();
        Object facts = tools.call(tool, function.get("arguments"), snapshot);
        return new Result(tool, facts, proposals(facts));
    }

    private static List<Change> proposals(Object result) {
        if (result instanceof RecommendationResult recommendation && !recommendation.entries().isEmpty()
                && recommendation.compatibility().complete()
                && recommendation.compatibility().overall() == CompatibilityStatus.PASS) {
            return List.of(new Change("RECOMMEND", null, recommendation.entries()));
        }
        if (result instanceof UpgradeResult upgrades) {
            var proposals = new ArrayList<Change>();
            for (var item : upgrades.proposals()) {
                if (item.compatibility().complete() && item.compatibility().overall() == CompatibilityStatus.PASS) {
                    var entry = new BuildEntry(item.replacementComponentId(), item.category(), item.quantity());
                    proposals.add(new Change("REPLACE", item.currentComponentId(), List.of(entry)));
                }
            }
            return List.copyOf(proposals);
        }
        return List.of();
    }
}
