package ua.forge.api;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** End-to-end over real loopback HTTP: guard filter, controllers, core and JSON files in a temp data dir. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class DesktopApiIntegrationTest {
    static final String TOKEN = "test-token-0123456789abcdef0123456789abcdef";

    @TempDir
    static Path dataDir;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) {
        registry.add("forge.data-dir", () -> dataDir.resolve("run-" + System.nanoTime()).toString());
        registry.add("forge.api-token", () -> TOKEN);
    }

    @Value("${local.server.port}")
    int port;

    @Autowired
    ForgeProperties props;

    Path currentDataDir;

    final HttpClient http = HttpClient.newHttpClient();
    final JsonMapper json = JsonMapper.builder().build();

    record Res(int status, JsonNode body, String raw) {
    }

    Res call(String method, String path, String body, String token) throws IOException, InterruptedException {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body))
                .header("Content-Type", "application/json");
        if (token != null) {
            b.header("X-Forge-Token", token);
        }
        HttpResponse<String> r = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
        JsonNode node = r.body().isBlank() ? null : json.readTree(r.body());
        return new Res(r.statusCode(), node, r.body());
    }

    Res call(String method, String path, String body) throws IOException, InterruptedException {
        return call(method, path, body, TOKEN);
    }

    static String enc(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }

    List<String> ids(JsonNode items) {
        List<String> ids = new ArrayList<>();
        items.forEach(i -> ids.add(i.get("id").asString()));
        return ids;
    }

    @BeforeEach
    void sanity() {
        assertTrue(port > 0);
        currentDataDir = props.dataDir();
    }

    @Test
    void everyRequestRequiresTheLaunchToken() throws Exception {
        assertEquals(401, call("GET", "/api/v1/health", null, null).status());
        Res wrong = call("GET", "/api/v1/health", null, "wrong-token");
        assertEquals(401, wrong.status());
        assertEquals("unauthorized", wrong.body().get("code").asString());
        assertEquals(401, call("GET", "/v3/api-docs", null, null).status());
    }

    @Test
    void healthReportsSeededCatalog() throws Exception {
        Res health = call("GET", "/api/v1/health", null);
        assertEquals(200, health.status());
        assertEquals("UP", health.body().get("status").asString());
        assertEquals(17, health.body().get("catalogSize").asInt());
        assertTrue(Files.exists(currentDataDir.resolve("catalog.json")));
    }

    @Test
    void searchCombinesCategoryRangeEqualsAndSort() throws Exception {
        Res gpus = call("GET", "/api/v1/catalog/components?category=GPU&range=" + enc("lengthMm::300"), null);
        assertEquals(200, gpus.status(), gpus.raw());
        assertEquals(List.of("demo-gpu-mid"), ids(gpus.body().get("items")));
        assertEquals("GPU", gpus.body().get("items").get(0).get("category").asString());

        Res cpus = call("GET", "/api/v1/catalog/components?category=CPU&eq=" + enc("socket:am5") + "&range="
                + enc("cores:6:") + "&sort=cores&desc=true", null);
        assertEquals(List.of("demo-cpu-am5-8c", "demo-cpu-am5-6c"), ids(cpus.body().get("items")));

        Res none = call("GET", "/api/v1/catalog/components?q=" + enc("no such part"), null);
        assertEquals(0, none.body().get("total").asInt());

        assertEquals(400, call("GET", "/api/v1/catalog/components?range=" + enc("cores:x:"), null).status());
        assertEquals(400, call("GET", "/api/v1/catalog/components?category=TOASTER", null).status());
    }

    @Test
    void buildLifecycleWithCompatibilityAndStaleRevision() throws Exception {
        Res created = call("POST", "/api/v1/builds", "{\"name\":\"Мій ПК\"}");
        assertEquals(201, created.status(), created.raw());
        String id = created.body().get("build").get("id").asString();

        String[] parts = {"demo-cpu-am5-6c", "demo-mb-am5-atx", "demo-ram-ddr5-2x16", "demo-gpu-mid", "demo-ssd-nvme-1tb",
                "demo-psu-650", "demo-case-atx-mid", "demo-cooler-tower"};
        Res last = null;
        for (String part : parts) {
            last = call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"" + part + "\"}");
            assertEquals(200, last.status(), last.raw());
        }
        JsonNode report = last.body().get("compatibility");
        assertEquals("PASS", report.get("overall").asString(), report.toString());
        assertTrue(report.get("complete").asBoolean());
        long revision = last.body().get("build").get("revision").asLong();
        assertEquals(8, revision);

        Res conflict = call("POST", "/api/v1/builds/" + id + "/items",
                "{\"componentId\":\"demo-mb-lga1700-matx\",\"expectedRevision\":" + revision + "}");
        assertEquals(200, conflict.status(), conflict.raw());
        assertEquals("CONFLICT", conflict.body().get("compatibility").get("overall").asString());

        Res stale = call("PUT", "/api/v1/builds/" + id + "/items/demo-ram-ddr5-2x16",
                "{\"quantity\":2,\"expectedRevision\":" + revision + "}");
        assertEquals(409, stale.status());
        assertEquals("stale-build", stale.body().get("code").asString());
        assertEquals(revision + 1, stale.body().get("currentRevision").asLong());

        Res singleSlot = call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-psu-850\",\"quantity\":2}");
        assertEquals(400, singleSlot.status());
        assertEquals(revision + 1, call("GET", "/api/v1/builds/" + id, null).body().get("build").get("revision").asLong(),
                "rejected change leaves build untouched");

        assertEquals(400, call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"missing-part\"}").status());
        assertEquals(404, call("GET", "/api/v1/builds/b-unknown", null).status());
    }

    @Test
    void buildsSurviveRestartAndExportImportRoundTrips() throws Exception {
        String id = call("POST", "/api/v1/builds", "{\"name\":\"Office\"}").body().get("build").get("id").asString();
        call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-ssd-nvme-1tb\",\"quantity\":2}");
        Path file = currentDataDir.resolve("builds").resolve(id + ".json");
        assertTrue(Files.exists(file));

        Res exported = call("GET", "/api/v1/builds/" + id + "/export", null);
        assertEquals(1, exported.body().get("schemaVersion").asInt());
        Res imported = call("POST", "/api/v1/builds/import", exported.raw());
        assertEquals(201, imported.status(), imported.raw());
        assertNotEquals(id, imported.body().get("build").get("id").asString(), "import never overwrites");
        assertEquals(2, imported.body().get("build").get("entries").get(0).get("quantity").asInt());

        Res dup = call("POST", "/api/v1/builds/" + id + "/duplicate", "{\"name\":\"Office 2\"}");
        assertEquals(201, dup.status());
        assertEquals(3, call("GET", "/api/v1/builds", null).body().size());

        assertEquals(400, call("POST", "/api/v1/builds/import", "{\"schemaVersion\":1,\"build\":{\"id\":\"x\"").status());
        assertEquals(204, call("DELETE", "/api/v1/builds/" + id, null).status());
        assertFalse(Files.exists(file));
    }

    @Test
    void catalogCrudValidatesAndNeverDamagesExistingData() throws Exception {
        Path catalogFile = currentDataDir.resolve("catalog.json");
        byte[] before = Files.readAllBytes(catalogFile);

        Res invalid = call("POST", "/api/v1/catalog/components",
                "{\"category\":\"GPU\",\"id\":\"x-gpu\",\"name\":\"G\",\"manufacturer\":\"M\",\"lengthMm\":-1}");
        assertEquals(400, invalid.status());
        assertEquals("invalid-document", invalid.body().get("code").asString());
        Res unknownField = call("POST", "/api/v1/catalog/components",
                "{\"category\":\"GPU\",\"id\":\"x-gpu\",\"name\":\"G\",\"manufacturer\":\"M\",\"isAdmin\":true}");
        assertEquals(400, unknownField.status());
        Res dup = call("POST", "/api/v1/catalog/components",
                "{\"category\":\"GPU\",\"id\":\"demo-gpu-mid\",\"name\":\"G\",\"manufacturer\":\"M\"}");
        assertEquals(409, dup.status());
        Res badImport = call("POST", "/api/v1/catalog/import",
                "{\"schemaVersion\":1,\"components\":[{\"category\":\"STORAGE\",\"id\":\"x-new\",\"name\":\"N\",\"manufacturer\":\"M\"},"
                        + "{\"category\":\"CPU\",\"id\":\"demo-cpu-am5-6c\",\"name\":\"C\",\"manufacturer\":\"M\"}]}");
        assertEquals(409, badImport.status());
        assertArrayEquals(before, Files.readAllBytes(catalogFile), "rejected writes leave the file byte-identical");
        assertEquals(404, call("GET", "/api/v1/catalog/components/x-new", null).status());

        Res created = call("POST", "/api/v1/catalog/components",
                "{\"category\":\"STORAGE\",\"id\":\"x-ssd\",\"name\":\"New SSD\",\"manufacturer\":\"M\",\"storageInterface\":\"NVME_M2\",\"capacityGb\":2000}");
        assertEquals(201, created.status(), created.raw());
        Res mismatch = call("PUT", "/api/v1/catalog/components/demo-ssd-nvme-1tb",
                "{\"category\":\"STORAGE\",\"id\":\"x-ssd\",\"name\":\"S\",\"manufacturer\":\"M\"}");
        assertEquals(400, mismatch.status());
        Res updated = call("PUT", "/api/v1/catalog/components/x-ssd",
                "{\"category\":\"STORAGE\",\"id\":\"x-ssd\",\"name\":\"Renamed SSD\",\"manufacturer\":\"M\",\"capacityGb\":4000}");
        assertEquals(200, updated.status(), updated.raw());
        assertEquals(4000, call("GET", "/api/v1/catalog/components/x-ssd", null).body().get("capacityGb").asInt());
        assertEquals(204, call("DELETE", "/api/v1/catalog/components/x-ssd", null).status());
        assertEquals(404, call("DELETE", "/api/v1/catalog/components/x-ssd", null).status());

        Res export = call("GET", "/api/v1/catalog/export", null);
        assertEquals(17, export.body().get("components").size());
    }

    @Test
    void everyErrorFollowsTheProblemContract() throws Exception { // review P2-5
        Res unknownPath = call("GET", "/api/v1/nope", null);
        assertEquals(404, unknownPath.status());
        assertEquals("not-found", unknownPath.body().get("code").asString(), unknownPath.raw());
        Res wrongMethod = call("DELETE", "/api/v1/health", null);
        assertEquals(405, wrongMethod.status());
        assertEquals("method-not-allowed", wrongMethod.body().get("code").asString());
        HttpRequest plain = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/builds"))
                .header("X-Forge-Token", TOKEN).header("Content-Type", "text/plain")
                .POST(HttpRequest.BodyPublishers.ofString("x")).build();
        HttpResponse<String> media = http.send(plain, HttpResponse.BodyHandlers.ofString());
        assertEquals(415, media.statusCode());
        assertEquals("unsupported-media-type", json.readTree(media.body()).get("code").asString());
        Res badJson = call("POST", "/api/v1/builds", "{not json");
        assertEquals(400, badJson.status());
        assertEquals("malformed-request", badJson.body().get("code").asString());
        assertFalse(badJson.raw().contains("Exception"), "no internals leaked");
    }

    @Test
    void quantityAndDuplicateEdgeCases() throws Exception { // review P2-3, P2-6
        String longName = "Б".repeat(119);
        String id = call("POST", "/api/v1/builds", "{\"name\":\"" + longName + "\"}").body().get("build").get("id").asString();
        call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-ssd-nvme-1tb\",\"quantity\":3}");
        Res negative = call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-ssd-nvme-1tb\",\"quantity\":-2}");
        assertEquals(400, negative.status());
        Res zero = call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-ssd-nvme-1tb\",\"quantity\":0}");
        assertEquals(400, zero.status());
        JsonNode build = call("GET", "/api/v1/builds/" + id, null).body().get("build");
        assertEquals(3, build.get("entries").get(0).get("quantity").asInt());
        assertEquals(1, build.get("revision").asLong());

        Res dup = call("POST", "/api/v1/builds/" + id + "/duplicate", null);
        assertEquals(201, dup.status(), dup.raw());
        String copyName = dup.body().get("build").get("name").asString();
        assertTrue(copyName.endsWith(" (копія)") && copyName.length() <= 120, copyName);
    }

    @Test
    void requestBodiesAreParsedStrictly() throws Exception { // round 2, P2-A
        String id = call("POST", "/api/v1/builds", "{\"name\":\"Strict\"}").body().get("build").get("id").asString();
        String items = "/api/v1/builds/" + id + "/items";
        for (String body : List.of(
                "{\"componentId\":\"demo-hdd-2tb\",\"quantity\":2.9}",
                "{\"componentId\":\"demo-hdd-2tb\",\"quantity\":\"2\"}",
                "{\"componentId\":\"demo-hdd-2tb\",\"componentId\":\"demo-ssd-nvme-1tb\"}",
                "{\"componentId\":\"demo-hdd-2tb\",\"evil\":1}",
                "{\"componentId\":\"demo-hdd-2tb\"} trailing")) {
            Res r = call("POST", items, body);
            assertEquals(400, r.status(), body + " -> " + r.raw());
            assertEquals("malformed-request", r.body().get("code").asString());
        }
        assertEquals(400, call("POST", "/api/v1/builds", "{\"name\":\"X\",\"name\":\"Y\"}").status());
        assertEquals(0, call("GET", "/api/v1/builds/" + id, null).body().get("build").get("revision").asLong(),
                "no rejected body changed the build");
        assertEquals(200, call("POST", items, "{\"componentId\":\"demo-hdd-2tb\",\"quantity\":2}").status());
    }

    @Test
    void compatibilityReportQualifiesUnverifiedData() throws Exception {
        Res imported = call("POST", "/api/v1/builds/import", Files.readString(Path.of("..", "data", "samples", "build.sample.json")));
        JsonNode report = imported.body().get("compatibility");
        assertEquals("PASS", report.get("overall").asString());
        assertTrue(report.get("verifiedCompatible").asBoolean(), report.toString());
        assertEquals(8, report.get("unverifiedComponentIds").size());
    }

    @Test
    void compatibleOnlySearchUsesTheBuild() throws Exception {
        String id = call("POST", "/api/v1/builds", "{\"name\":\"AM5\"}").body().get("build").get("id").asString();
        call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-cpu-am5-6c\"}");
        Res boards = call("GET", "/api/v1/catalog/components?category=MOTHERBOARD&compatibleWith=" + id, null);
        assertEquals(List.of("demo-mb-am5-atx"), ids(boards.body().get("items")));
        assertEquals(404, call("GET", "/api/v1/catalog/components?compatibleWith=b-missing", null).status());
    }

    @Test
    void openApiDocumentIsServedAndSaved() throws Exception {
        Res docs = call("GET", "/v3/api-docs", null);
        assertEquals(200, docs.status());
        assertTrue(docs.body().get("paths").has("/api/v1/builds/{id}/items"));
        Path out = Path.of("target", "openapi.json");
        Files.createDirectories(out.getParent());
        Files.writeString(out, json.writerWithDefaultPrettyPrinter().writeValueAsString(docs.body()));
    }
}
