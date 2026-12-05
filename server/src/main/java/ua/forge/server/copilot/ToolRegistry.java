package ua.forge.server.copilot;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import ua.forge.core.catalog.InMemoryCatalog;
import ua.forge.core.compatibility.CompatibilityEngine;
import ua.forge.core.compatibility.CompatibilityRule;
import ua.forge.core.compatibility.ResolvedBuild;
import ua.forge.core.domain.PCBuild;
import ua.forge.core.domain.ValidationException;
import ua.forge.core.domain.ComponentCategory;
import ua.forge.core.guide.GuideService;
import ua.forge.core.persistence.JsonCodec;
import ua.forge.core.price.BudgetEvaluator;
import ua.forge.core.price.LocalPriceStore;
import ua.forge.core.price.ManualPrice;
import ua.forge.core.price.Money;
import ua.forge.core.price.PriceCsv;
import ua.forge.core.price.PriceBook;
import ua.forge.core.recommendation.CompatibleFirstStrategy;
import ua.forge.core.recommendation.Purpose;
import ua.forge.core.recommendation.RecommendationRequest;
import ua.forge.core.search.SearchQuery;
import ua.forge.core.search.SearchService;
import ua.forge.core.upgrade.UpgradeAdvisor;

@Component
final class ToolRegistry {
    private static final Pattern ID = Pattern.compile("[a-z0-9][a-z0-9-]{1,63}");
    private static final Map<String, Object> MONEY = Map.of("type", "number", "exclusiveMinimum", 0);
    private static final Map<String, Object> ID_SCHEMA = Map.of("type", "string", "pattern", ID.pattern());
    private static final Map<String, Object> CATEGORY = Map.of("type", "string", "enum", ComponentCategory.values());
    private static final Map<String, Object> PURPOSE = Map.of("type", "string", "enum", Purpose.values());

    record Tool(String type, Function function) {}
    record Function(String name, String description, Map<String, Object> parameters) {}

    private static final List<Tool> TOOLS = List.of(
            tool("searchComponents", "Find catalog matches by description and category",
                    Map.of("query", Map.of("type", "string", "maxLength", 100), "category", CATEGORY), List.of()),
            tool("checkCompatibility", "Check the current build in Java", Map.of(), List.of()),
            tool("budget", "Evaluate the current build against a budget in UAH", Map.of("budgetUah", MONEY), List.of("budgetUah")),
            tool("recommend", "Find a compatible build for a purpose and optional UAH budget",
                    Map.of("purpose", PURPOSE, "budgetUah", MONEY), List.of("purpose")),
            tool("upgrades", "Find upgrades for the current build with an optional UAH limit",
                    Map.of("extraBudgetUah", MONEY), List.of()),
            tool("getAssemblyGuide", "Get an assembly guide by its exact ID", Map.of("guideId", ID_SCHEMA), List.of("guideId"))
    );

    record Part(String componentId, int quantity) {}
    record Snapshot(List<Part> entries, Map<String, ManualPrice> manualPrices) {}
    record SearchItem(String id, String name, ComponentCategory category) {}
    record SearchMatches(List<SearchItem> items, int total) {}

    private final InMemoryCatalog catalog;
    private final Clock clock;
    private final CompatibilityEngine compatibility = CompatibilityEngine.withDefaultRules();
    private final GuideService guides;
    private final SearchService search;
    private final PriceBook prices;
    private final CompatibleFirstStrategy recommendations;
    private final UpgradeAdvisor upgrades;

    ToolRegistry(InMemoryCatalog catalog, Clock clock) throws IOException {
        this.catalog = catalog;
        this.clock = clock;
        this.guides = GuideService.load(resource("seed/guides/guides.json"), resource("seed/guides/glossary.json"),
                compatibility.rules().stream().map(CompatibilityRule::id).collect(Collectors.toSet()), new JsonCodec());
        var priceResource = new ClassPathResource("seed/prices.csv");
        this.prices = LocalPriceStore.inMemory(priceResource.exists()
                ? PriceCsv.parseStored(resource("seed/prices.csv"), true).stream()
                    .filter(row -> catalog.findById(row.componentId()).isPresent()).toList()
                : List.of());
        this.search = new SearchService(catalog, compatibility);
        this.recommendations = new CompatibleFirstStrategy(catalog, compatibility, clock);
        this.upgrades = new UpgradeAdvisor(catalog, compatibility, clock);
    }

    private static byte[] resource(String path) throws IOException {
        try (var source = new ClassPathResource(path).getInputStream()) {
            return source.readAllBytes();
        }
    }

    List<Tool> definitions() {
        return TOOLS;
    }

    PCBuild buildFrom(Snapshot snapshot) {
        var now = clock.instant();
        var build = PCBuild.create("copilot-context", "Copilot", now);
        if (snapshot == null) return build;
        var entries = snapshot.entries() == null ? List.<Part>of() : snapshot.entries();
        var manualPrices = snapshot.manualPrices() == null ? Map.<String, ManualPrice>of() : snapshot.manualPrices();
        if (entries.size() > 40 || manualPrices.size() > entries.size()) {
            throw new ValidationException("Build snapshot is too large");
        }
        var seen = new HashSet<String>();
        var singleSlots = new HashSet<ComponentCategory>();
        for (Part part : entries) {
            if (part == null || part.componentId() == null || !ID.matcher(part.componentId()).matches()
                    || part.quantity() < 1 || part.quantity() > 16 || !seen.add(part.componentId())) {
                throw new ValidationException("Invalid build part");
            }
            var partSpec = catalog.findById(part.componentId())
                    .orElseThrow(() -> new ValidationException("The selected component is absent from the server catalog"));
            if (ua.forge.core.domain.BuildEntry.isSingleSlot(partSpec.category()) && !singleSlots.add(partSpec.category())) {
                throw new ValidationException("Repeated single-slot category");
            }
            build.add(partSpec, part.quantity(), now);
        }
        manualPrices.forEach((id, price) -> build.setManualPrice(id, price, now));
        return build;
    }

    Object call(String name, JsonNode arguments, PCBuild snapshot) {
        if (name == null || arguments == null || !arguments.isObject()) {
            throw new ValidationException("Invalid tool request");
        }
        var definition = TOOLS.stream().map(Tool::function).filter(tool -> tool.name().equals(name)).findFirst()
                .orElseThrow(() -> new ValidationException("Tool is not allowed"));
        var properties = (Map<?, ?>) definition.parameters().get("properties");
        if (!properties.keySet().containsAll(arguments.propertyNames())) {
            throw new ValidationException("Unknown tool argument");
        }
        var required = (List<?>) definition.parameters().get("required");
        if (!arguments.propertyNames().containsAll(required)) {
            throw new ValidationException("Required tool argument missing");
        }
        return switch (name) {
            case "searchComponents" -> search(arguments, snapshot);
            case "checkCompatibility" -> compatibility.check(ResolvedBuild.resolve(snapshot, catalog));
            case "budget" -> new BudgetEvaluator(prices, clock).evaluate(snapshot, amount(arguments, "budgetUah"));
            case "recommend" -> recommendations.recommend(new RecommendationRequest(
                    enumValue(arguments, "purpose", Purpose.class), amount(arguments, "budgetUah")), prices);
            case "upgrades" -> upgrades.suggest(snapshot, prices, amount(arguments, "extraBudgetUah"));
            case "getAssemblyGuide" -> guides.guide(text(arguments, "guideId", 64))
                    .orElseThrow(() -> new ValidationException("Unknown assembly guide"));
            default -> throw new ValidationException("Tool is not allowed");
        };
    }

    private SearchMatches search(JsonNode args, PCBuild snapshot) {
        var result = search.search(new SearchQuery(text(args, "query", 100),
                enumValue(args, "category", ComponentCategory.class), List.of(), "name", false, false, 8), snapshot);
        var matches = new ArrayList<SearchItem>();
        for (var item : result.items()) matches.add(new SearchItem(item.getId(), item.getName(), item.category()));
        return new SearchMatches(matches, result.total());
    }

    private static String text(JsonNode args, String key, int limit) {
        var value = args.get(key);
        if (value == null) return null;
        if (!value.isString() || value.asString().isBlank() || value.asString().length() > limit) {
            throw new ValidationException("Invalid text argument");
        }
        return value.asString();
    }

    private static BigDecimal amount(JsonNode args, String key) {
        var value = args.get(key);
        if (value == null) return null;
        if (!value.isNumber()) throw new ValidationException("Invalid money argument");
        return Money.uah(value.decimalValue(), key);
    }

    private static <T extends Enum<T>> T enumValue(JsonNode args, String key, Class<T> values) {
        String value = text(args, key, 30);
        if (value == null) return null;
        try {
            return Enum.valueOf(values, value);
        } catch (IllegalArgumentException ex) {
            throw new ValidationException("Invalid enum argument");
        }
    }

    private static Tool tool(String name, String description, Map<String, Object> properties, List<String> required) {
        return new Tool("function", new Function(name, description, Map.of(
                "type", "object", "properties", properties, "required", required, "additionalProperties", false)));
    }
}
