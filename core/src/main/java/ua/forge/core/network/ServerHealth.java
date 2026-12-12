package ua.forge.core.network;

import java.util.Map;

/**
 * Remote server health body, frozen by PRD v1.1 "Connectivity validation":
 * {@code {"service":"forge-server","apiVersion":1,"status":"ok"|"degraded","serverTime":"<ISO-8601>",
 * "services":{"market":"ok"|"down","assistant":"ok"|"down"}}}. The future Java server serializes this record.
 */
public record ServerHealth(String service, int apiVersion, String status, String serverTime, Map<String, String> services) {
    public static final String SERVICE_NAME = "forge-server";
    public static final int API_VERSION = 1;
}
