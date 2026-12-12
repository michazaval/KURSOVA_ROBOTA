package ua.forge.core.network;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Pure implementation of the PRD v1.1 health rule: ONLINE only for HTTP 200 + {@code application/json} + a body that
 * matches {@link ServerHealth} with the expected service and a supported apiVersion. Everything else - Cloudflare
 * error pages (52x / 1xxx), Access or bot challenges, redirects, 429, non-JSON, wrong service - is OFFLINE.
 * Transport failures (timeouts, TLS, refused) are mapped by the caller with {@link #transportFailure}.
 */
public final class HealthClassifier {
    public static final Duration CLOCK_SKEW_TOLERANCE = Duration.ofMinutes(5);
    static final int MAX_BODY_BYTES = 64 * 1024;
    private static final Set<String> STATUSES = Set.of("ok", "degraded");
    private static final Set<String> SERVICE_VALUES = Set.of("ok", "down");
    private static final Set<String> FIELDS = Set.of("service", "apiVersion", "status", "serverTime", "services");

    private final JsonMapper mapper = JsonMapper.builder()
            .enable(tools.jackson.core.StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .build();
    private final Set<Integer> supportedApiVersions;

    public HealthClassifier(Set<Integer> supportedApiVersions) {
        this.supportedApiVersions = Set.copyOf(supportedApiVersions);
    }

    public static HealthClassifier current() {
        return new HealthClassifier(Set.of(ServerHealth.API_VERSION));
    }

    public HealthClassification transportFailure(OfflineReason reason, String detail) {
        return HealthClassification.offline(reason, detail);
    }

    public HealthClassification classify(int httpStatus, String contentType, byte[] body, Instant localNow) {
        if (httpStatus >= 300 && httpStatus < 400) {
            return HealthClassification.offline(OfflineReason.REDIRECT, "HTTP " + httpStatus);
        }
        if (httpStatus != 200) {
            return HealthClassification.offline(OfflineReason.HTTP_STATUS, "HTTP " + httpStatus);
        }
        if (!isJson(contentType)) {
            return HealthClassification.offline(OfflineReason.NOT_JSON, "content-type " + contentType);
        }
        if (body == null || body.length == 0 || body.length > MAX_BODY_BYTES) {
            return HealthClassification.offline(OfflineReason.INVALID_BODY, "empty or oversized body");
        }
        JsonNode root;
        try {
            root = mapper.readTree(new String(body, StandardCharsets.UTF_8));
        } catch (JacksonException e) {
            return HealthClassification.offline(OfflineReason.NOT_JSON, "unparsable JSON");
        }
        if (root == null || !root.isObject()) {
            return HealthClassification.offline(OfflineReason.INVALID_BODY, "not a JSON object");
        }
        JsonNode service = root.get("service");
        if (service == null || !service.isString()) {
            return HealthClassification.offline(OfflineReason.INVALID_BODY, "missing service");
        }
        if (!ServerHealth.SERVICE_NAME.equals(service.asString())) {
            return HealthClassification.offline(OfflineReason.WRONG_SERVICE, "service " + service.asString());
        }
        JsonNode version = root.get("apiVersion");
        if (version == null || !version.isIntegralNumber() || !version.canConvertToInt()) {
            return HealthClassification.offline(OfflineReason.INVALID_BODY, "missing apiVersion");
        }
        if (!supportedApiVersions.contains(version.asInt())) {
            return HealthClassification.offline(OfflineReason.INCOMPATIBLE, "apiVersion " + version.asInt());
        }
        for (String field : FIELDS) {
            if (!root.has(field)) {
                return HealthClassification.offline(OfflineReason.INVALID_BODY, "missing " + field);
            }
        }
        String status = text(root.get("status"));
        if (status == null || !STATUSES.contains(status)) {
            return HealthClassification.offline(OfflineReason.INVALID_BODY, "status " + status);
        }
        Instant serverTime;
        try {
            serverTime = Instant.parse(text(root.get("serverTime")));
        } catch (DateTimeParseException | NullPointerException e) {
            return HealthClassification.offline(OfflineReason.INVALID_BODY, "serverTime is not ISO-8601");
        }
        JsonNode servicesNode = root.get("services");
        if (servicesNode == null || !servicesNode.isObject()) {
            return HealthClassification.offline(OfflineReason.INVALID_BODY, "services is not an object");
        }
        Map<String, ServiceState> services = new LinkedHashMap<>();
        for (String name : new String[]{"market", "assistant"}) {
            String value = text(servicesNode.get(name));
            if (value == null || !SERVICE_VALUES.contains(value)) {
                return HealthClassification.offline(OfflineReason.INVALID_BODY, "services." + name + "=" + value);
            }
            services.put(name, "ok".equals(value) ? ServiceState.OK : ServiceState.DOWN);
        }
        boolean anyDown = services.containsValue(ServiceState.DOWN);
        if ("ok".equals(status) == anyDown) {
            return HealthClassification.offline(OfflineReason.INVALID_BODY, "status inconsistent with services");
        }
        boolean skew = Duration.between(serverTime, localNow).abs().compareTo(CLOCK_SKEW_TOLERANCE) > 0;
        return new HealthClassification(NetworkMode.ONLINE, null, anyDown, services, skew,
                skew ? "clock_skew serverTime=" + serverTime : "ok");
    }

    /** {@code application/json} with optional parameters (e.g. charset); anything else is not JSON. */
    static boolean isJson(String contentType) {
        if (contentType == null) {
            return false;
        }
        String mediaType = contentType.split(";", 2)[0].strip().toLowerCase(Locale.ROOT);
        return mediaType.equals("application/json");
    }

    private static String text(JsonNode node) {
        return node != null && node.isString() ? node.asString() : null;
    }
}
