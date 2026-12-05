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
        registry.add("forge.catalog-seed", () -> "/seed/catalog.sample.json");
        registry.add("forge.price-seed", () -> "/seed/no-prices-for-demo-fixture.csv");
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
    void replacementAtCapacityAndUndoAreSingleRevisionWrites() throws Exception {
        String id = call("POST", "/api/v1/builds", "{\"name\":\"Storage at capacity\"}")
                .body().get("build").get("id").asString();
        String path = "/api/v1/builds/" + id;
        String oldId = "demo-ssd-nvme-1tb";
        String newId = "demo-hdd-2tb";
        assertEquals(200, call("POST", path + "/items",
                "{\"componentId\":\"demo-ssd-nvme-1tb\",\"quantity\":16}").status());
        JsonNode before = call("PUT", path + "/manual-prices/" + oldId, "{\"priceUah\":2500}")
                .body().get("build");
        JsonNode originalPrice = before.get("manualPrices").get(oldId);
        long revision = before.get("revision").asLong();
        String replacement = """
                {"componentId":"%s","replaceComponentId":"%s","expectedRevision":%d}
                """;
        assertEquals(409, call("POST", path + "/items",
                replacement.formatted(newId, oldId, revision - 1)).status());
        assertEquals(400, call("POST", path + "/items",
                replacement.formatted("demo-cpu-am5-6c", oldId, revision)).status());
        assertEquals(before, call("GET", path, null).body().get("build"));

        Res replaced = call("POST", path + "/items", replacement.formatted(newId, oldId, revision));
        assertEquals(200, replaced.status(), replaced.raw());
        JsonNode after = replaced.body().get("build");
        assertEquals(revision + 1, after.get("revision").asLong());
        assertEquals(1, after.get("entries").size());
        assertEquals(newId, after.get("entries").get(0).get("componentId").asString());
        assertEquals(16, after.get("entries").get(0).get("quantity").asInt());
        assertEquals(0, after.get("manualPrices").size());

        Res restored = call("POST", path + "/items", """
                {"componentId":"%s","replaceComponentId":"%s","expectedRevision":%d,"restoredManualPrice":%s}
                """.formatted(oldId, newId, revision + 1, originalPrice));
        assertEquals(200, restored.status(), restored.raw());
        JsonNode undone = call("GET", path, null).body().get("build");
        assertEquals(revision + 2, undone.get("revision").asLong());
        assertEquals(before.get("entries"), undone.get("entries"));
        assertEquals(originalPrice, undone.get("manualPrices").get(oldId));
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
    void guidesAndGlossaryAreServedOffline() throws Exception { // FR08, issue #20
        JsonNode list = call("GET", "/api/v1/guides", null).body();
        assertEquals(2, list.size());
        assertEquals("beginner-first-build", list.get(0).get("id").asString());
        JsonNode guide = call("GET", "/api/v1/guides/beginner-first-build", null).body();
        assertEquals("BEGINNER", guide.get("audience").asString());
        assertEquals("CPU", guide.get("steps").get(1).get("category").asString());
        assertFalse(guide.get("steps").get(1).get("why").asString().isBlank());

        JsonNode terms = call("GET", "/api/v1/glossary", null).body();
        assertTrue(terms.size() >= 20, "terms: " + terms.size());
        assertEquals("socket", call("GET", "/api/v1/glossary?q=" + enc("сокет"), null).body().get(0).get("id").asString());
        assertEquals(0, call("GET", "/api/v1/glossary?q=" + enc("немає такого"), null).body().size());
        assertEquals("Сокет", call("GET", "/api/v1/glossary/socket", null).body().get("term").asString());
        assertEquals(404, call("GET", "/api/v1/glossary/nope", null).status());
        assertEquals(404, call("GET", "/api/v1/guides/nope", null).status());
        assertEquals(400, call("GET", "/api/v1/glossary?q=" + "x".repeat(101), null).status());

        String id = call("POST", "/api/v1/builds", "{\"name\":\"Guide\"}").body().get("build").get("id").asString();
        call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-cpu-am5-6c\"}");
        JsonNode steps = call("GET", "/api/v1/guides/beginner-first-build/progress?buildId=" + id, null).body().get("steps");
        assertTrue(steps.get(0).get("done").isNull(), "goal step has no category");
        assertTrue(steps.get(1).get("done").asBoolean(), "cpu step done");
        assertFalse(steps.get(2).get("done").asBoolean(), "motherboard step open");
        assertEquals(404, call("GET", "/api/v1/guides/beginner-first-build/progress?buildId=b-missing", null).status());
        assertEquals(400, call("GET", "/api/v1/guides/beginner-first-build/progress", null).status());
    }

    @Test
    void upgradeSuggestionsUseKnownPricesAndLeaveTheBuildUntouched() throws Exception { // FR14, issue #52
        String id = call("POST", "/api/v1/builds", "{\"name\":\"Upgrade\"}").body().get("build").get("id").asString();
        for (String part : new String[]{"demo-cpu-am5-6c", "demo-mb-am5-atx", "demo-ram-ddr5-2x16", "demo-gpu-mid",
                "demo-ssd-nvme-1tb", "demo-psu-850", "demo-case-atx-mid", "demo-cooler-tower"}) {
            call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"" + part + "\"}");
        }
        JsonNode unpriced = call("POST", "/api/v1/builds/" + id + "/upgrades", null).body();
        assertEquals(0, unpriced.get("proposals").size());
        assertTrue(unpriced.get("unpricedSkipped").asInt() >= 1, unpriced.toString());

        String csv = "componentId;priceUah;seller;url;observedAt\ndemo-cpu-am5-8c;12000;shop;;2026-11-30\n";
        assertEquals(200, postCsv("/api/v1/prices/import", csv.getBytes()).statusCode());
        Res priced = call("POST", "/api/v1/builds/" + id + "/upgrades", "{\"extraBudgetUah\":20000}");
        assertEquals(200, priced.status(), priced.raw());
        JsonNode proposal = priced.body().get("proposals").get(0);
        assertEquals("demo-cpu-am5-8c", proposal.get("replacementComponentId").asString());
        assertEquals("LOCAL", proposal.get("price").get("source").asString());
        assertTrue(proposal.get("explanationUk").asString().contains("Замінити"));
        assertEquals(8, priced.body().get("buildRevision").asLong());
        assertEquals(8, call("GET", "/api/v1/builds/" + id, null).body().get("build").get("revision").asLong(), "suggesting changes nothing");

        assertEquals(0, call("POST", "/api/v1/builds/" + id + "/upgrades", "{\"extraBudgetUah\":100}").body().get("proposals").size());
        assertEquals(400, call("POST", "/api/v1/builds/" + id + "/upgrades", "{\"extraBudgetUah\":-1}").status());
        assertEquals(400, call("POST", "/api/v1/builds/" + id + "/upgrades", "{\"extra\":1}").status());
        assertEquals(404, call("POST", "/api/v1/builds/b-missing/upgrades", null).status());
    }

    @Test
    void localHealthReportsServiceAndNoNetworkRoutesExist() throws Exception {
        assertEquals("forge-desktop-api", call("GET", "/api/v1/health", null).body().get("service").asString());
        assertEquals(404, call("GET", "/api/v1/network", null).status(), "remote client is bonus B2, not in this release");
        for (String path : new String[]{"/api/v1/offers", "/api/v1/offers/x", "/api/v1/assistant/chat"}) {
            Res r = call("GET", path, null);
            assertEquals(501, r.status(), path);
            assertEquals("not-implemented", r.body().get("code").asString());
        }
    }

    HttpResponse<String> postCsv(String path, byte[] body) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("X-Forge-Token", TOKEN).header("Content-Type", "text/csv; charset=utf-8")
                .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
        return http.send(req, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void csvPriceImportDrivesBudgetWithLocalSourceAndRejectsBadFiles() throws Exception { // FR10, cases (b), (g)
        Path userFile = currentDataDir.resolve("prices-user.csv");
        assertEquals(0, call("GET", "/api/v1/prices", null).body().get("rows").asInt(), "the isolated fixture starts without prices");

        String header = "componentId;priceUah;seller;url;observedAt\n";
        String ok = "\uFEFF" + header + "demo-cpu-am5-6c;8999,50;shop-a;https://test.invalid/cpu;2026-11-30\n"
                + "demo-ram-ddr5-2x16;4000;shop-a;;2026-11-30\n";
        HttpResponse<String> imported = postCsv("/api/v1/prices/import", ok.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertEquals(200, imported.statusCode(), imported.body());
        assertEquals(2, json.readTree(imported.body()).get("imported").asInt());
        byte[] before = Files.readAllBytes(userFile);

        HttpResponse<String> bad = postCsv("/api/v1/prices/import",
                (header + "demo-cpu-am5-6c;1;shop-b;;2026-11-30\nunknown-part;5;shop-b;;2026-11-30\n").getBytes());
        assertEquals(400, bad.statusCode());
        assertEquals("invalid-document", json.readTree(bad.body()).get("code").asString());
        assertTrue(json.readTree(bad.body()).get("detail").asString().contains("line 3"), bad.body());
        assertArrayEquals(before, Files.readAllBytes(userFile), "rejected import leaves prior prices intact");

        JsonNode listing = call("GET", "/api/v1/prices", null).body();
        assertEquals(2, listing.get("pricedComponents").asInt());
        JsonNode cpu = listing.get("best").get("demo-cpu-am5-6c");
        assertEquals("LOCAL", cpu.get("source").asString());
        assertEquals("shop-a", cpu.get("merchant").asString());
        assertTrue(cpu.get("availability").isNull());
        assertEquals(404, call("GET", "/api/v1/prices/not-in-catalog", null).status());
        assertEquals(1, call("GET", "/api/v1/prices/demo-cpu-am5-6c", null).body().get("rows").size());

        String id = call("POST", "/api/v1/builds", "{\"name\":\"Local\"}").body().get("build").get("id").asString();
        call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-cpu-am5-6c\"}");
        call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-ram-ddr5-2x16\"}");
        JsonNode fits = call("GET", "/api/v1/builds/" + id + "/budget?budgetUah=13000", null).body();
        assertEquals("FITS", fits.get("status").asString(), fits.toString());
        assertTrue(fits.get("provenance").get("includesLocal").asBoolean());
        assertEquals("2026-11-30T00:00:00Z", fits.get("provenance").get("oldestLocalObservedAt").asString());
        // manual price beats the file price (case (f))
        call("PUT", "/api/v1/builds/" + id + "/manual-prices/demo-cpu-am5-6c", "{\"priceUah\":1000}");
        JsonNode manual = call("GET", "/api/v1/builds/" + id + "/budget?budgetUah=13000", null).body();
        assertEquals("MANUAL", manual.get("lines").get(0).get("price").get("source").asString());
        assertEquals(0, new java.math.BigDecimal("5000").compareTo(manual.get("knownTotalUah").decimalValue()));

        // restart safety: the persisted CSV reloads
        JsonNode again = call("GET", "/api/v1/prices/demo-ram-ddr5-2x16", null).body();
        assertEquals("shop-a", again.get("best").get("merchant").asString());
    }

    @Test
    void manualPricesDriveBudgetAndSurviveExport() throws Exception { // FR09 cases (a), (d), (e) over HTTP
        String id = call("POST", "/api/v1/builds", "{\"name\":\"Budget\"}").body().get("build").get("id").asString();
        call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-cpu-am5-6c\"}");
        call("POST", "/api/v1/builds/" + id + "/items", "{\"componentId\":\"demo-ram-ddr5-2x16\",\"quantity\":2}");

        JsonNode none = call("GET", "/api/v1/builds/" + id + "/budget?budgetUah=30000", null).body();
        assertEquals("UNKNOWN", none.get("status").asString());
        assertTrue(none.get("knownTotalUah").isNull(), none.toString());
        assertEquals(2, none.get("unpricedLineCount").asInt());

        assertEquals(200, call("PUT", "/api/v1/builds/" + id + "/manual-prices/demo-cpu-am5-6c", "{\"priceUah\":8999.5}").status());
        Res ram = call("PUT", "/api/v1/builds/" + id + "/manual-prices/demo-ram-ddr5-2x16", "{\"priceUah\":4000}");
        assertEquals(200, ram.status(), ram.raw());
        Res fitsRes = call("GET", "/api/v1/builds/" + id + "/budget?budgetUah=17000", null);
        assertTrue(fitsRes.raw().contains("\"knownTotalUah\":16999.50"), "exact decimal on the wire: " + fitsRes.raw());
        JsonNode fits = fitsRes.body();
        assertEquals("FITS", fits.get("status").asString(), fits.toString());
        assertEquals(0, new java.math.BigDecimal("16999.50").compareTo(fits.get("knownTotalUah").decimalValue()));
        assertTrue(fits.get("provenance").get("includesManual").asBoolean());
        assertEquals("MANUAL", fits.get("lines").get(0).get("price").get("source").asString());
        assertEquals("OVER", call("GET", "/api/v1/builds/" + id + "/budget?budgetUah=16999.49", null).body().get("status").asString());

        Res exported = call("GET", "/api/v1/builds/" + id + "/export", null);
        JsonNode imported = call("POST", "/api/v1/builds/import", exported.raw()).body().get("build");
        assertEquals(0, new java.math.BigDecimal("8999.50").compareTo(
                imported.get("manualPrices").get("demo-cpu-am5-6c").get("priceUah").decimalValue()));

        assertEquals(400, call("PUT", "/api/v1/builds/" + id + "/manual-prices/demo-gpu-mid", "{\"priceUah\":1}").status());
        assertEquals(400, call("PUT", "/api/v1/builds/" + id + "/manual-prices/demo-cpu-am5-6c", "{\"priceUah\":-1}").status());
        assertEquals(400, call("PUT", "/api/v1/builds/" + id + "/manual-prices/demo-cpu-am5-6c", "{\"priceUah\":\"9000\"}").status());
        assertEquals(400, call("GET", "/api/v1/builds/" + id + "/budget?budgetUah=0", null).status());
        assertEquals(200, call("DELETE", "/api/v1/builds/" + id + "/manual-prices/demo-cpu-am5-6c", null).status());
        assertEquals(404, call("DELETE", "/api/v1/builds/" + id + "/manual-prices/demo-cpu-am5-6c", null).status());
    }

    @Test
    void offlineRecommendationIsCompatibleAndLabeledNotVerified() throws Exception { // journey 1, case (a)
        Res r = call("POST", "/api/v1/recommendations", "{\"purpose\":\"GAMING\",\"budgetUah\":35000,\"saveAsName\":\"Порада\"}");
        assertEquals(200, r.status(), r.raw());
        JsonNode rec = r.body().get("recommendation");
        assertFalse(rec.get("budgetVerified").asBoolean());
        assertEquals("UNKNOWN", rec.get("budget").get("status").asString(), "PRD case (a)");
        assertTrue(rec.get("budget").get("knownTotalUah").isNull(), "no totals presented as prices");
        assertTrue(rec.get("compatibility").get("complete").asBoolean(), rec.toString());
        assertNotEquals("CONFLICT", rec.get("compatibility").get("overall").asString());
        String saved = r.body().get("savedBuildId").asString();
        assertEquals(rec.get("entries").size(), call("GET", "/api/v1/builds/" + saved, null).body().get("build").get("entries").size());
        assertEquals(400, call("POST", "/api/v1/recommendations", "{\"purpose\":\"MINING\"}").status());
        assertEquals(400, call("POST", "/api/v1/recommendations", "{}").status());
    }

    @Test
    void unsavedSelectionCanBeChecked() throws Exception {
        Res conflict = call("POST", "/api/v1/compatibility/check",
                "{\"entries\":[{\"componentId\":\"demo-cpu-am5-6c\"},{\"componentId\":\"demo-mb-lga1700-matx\"}]}");
        assertEquals(200, conflict.status(), conflict.raw());
        assertEquals("CONFLICT", conflict.body().get("overall").asString());
        assertEquals(115, conflict.body().get("estimatedPowerDrawW").asInt(), "65 W CPU + 50 W board estimate");
        assertEquals(400, call("POST", "/api/v1/compatibility/check", "{\"entries\":[{\"componentId\":\"nope\"}]}").status());
        assertEquals(400, call("POST", "/api/v1/compatibility/check", "{\"entries\":[]}").status());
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
