package ua.forge.core.guide;

import ua.forge.core.domain.Checks;
import ua.forge.core.domain.ComponentCategory;

import java.util.List;

/**
 * One step of a guide.
 *
 * @param category    component category this step is about; null for general steps (goal, final check)
 * @param why         why the step matters, in plain Ukrainian
 * @param whatToCheck concrete things to look at in the catalog
 * @param ruleIds     compatibility rule ids that guard this step (validated against the engine when loaded)
 * @param glossaryIds glossary entries explaining the terms used (validated when loaded)
 */
public record GuideStep(String id, String title, ComponentCategory category, String why, List<String> whatToCheck,
                        List<String> ruleIds, List<String> glossaryIds) {
    public GuideStep {
        Checks.id(id, "step id");
        title = Text.required(title, "step title", 120);
        why = Text.required(why, "step why", 600);
        whatToCheck = Text.list(whatToCheck, "whatToCheck", 8, 240);
        ruleIds = Text.ids(ruleIds, "ruleIds", 8);
        glossaryIds = Text.ids(glossaryIds, "glossaryIds", 12);
    }
}
