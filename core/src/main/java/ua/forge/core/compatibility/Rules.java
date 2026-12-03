package ua.forge.core.compatibility;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Small builder that keeps rule implementations short and their output uniform. */
final class Rules {
    private Rules() {
    }

    static RuleResult result(String ruleId, CompatibilityStatus status, String message, List<String> ids,
                             Object... evidencePairs) {
        Map<String, String> evidence = new LinkedHashMap<>();
        for (int i = 0; i + 1 < evidencePairs.length; i += 2) {
            evidence.put(String.valueOf(evidencePairs[i]), evidencePairs[i + 1] == null ? "невідомо" : String.valueOf(evidencePairs[i + 1]));
        }
        return new RuleResult(ruleId, status, message, ids, evidence);
    }
}
