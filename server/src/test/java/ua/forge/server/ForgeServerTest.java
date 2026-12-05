package ua.forge.server;

import static java.net.http.HttpRequest.BodyPublishers.noBody;
import static java.net.http.HttpRequest.BodyPublishers.ofByteArray;
import static java.net.http.HttpRequest.BodyPublishers.ofInputStream;
import static java.net.http.HttpResponse.BodyHandlers.ofString;
import static org.junit.jupiter.api.Assertions.*;

import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPrivateKey;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.ObjectMapper;
import ua.forge.core.catalog.InMemoryCatalog;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.mvc.async.request-timeout=200ms"
})
@Import(ForgeServerTest.Support.class)
class ForgeServerTest {
    private static final String HEALTH = "/api/v1/health";
    private static final String ECHO = "/api/v1/test-only/echo";
    private static final String SLOW = "/api/v1/test-only/slow";
    private static final KeyPair SIGNER;
    private static final KeyPair OTHER_SIGNER;
    private static final Path PUBLIC_KEY;

    static {
        try {
            var keyGenerator = KeyPairGenerator.getInstance("RSA");
            keyGenerator.initialize(2048);
            SIGNER = keyGenerator.generateKeyPair();
            OTHER_SIGNER = keyGenerator.generateKeyPair();
            PUBLIC_KEY = Files.createTempFile("forge-public-key-", ".pem");
            Files.writeString(PUBLIC_KEY, "-----BEGIN PUBLIC KEY-----\n"
                    + Base64.getMimeEncoder(64, new byte[]{'\n'}).encodeToString(SIGNER.getPublic().getEncoded())
                    + "\n-----END PUBLIC KEY-----\n");
        } catch (Exception ex) {
            throw new ExceptionInInitializerError(ex);
        }
    }

    private final HttpClient client = HttpClient.newHttpClient();
    private final ObjectMapper json = new ObjectMapper();
    @LocalServerPort
    private int port;
    @Autowired
    private AvailabilityFixture availability;
    @Autowired
    private InMemoryCatalog catalog;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("forge.auth.public-key", PUBLIC_KEY::toString);
    }

    @AfterAll
    static void removeKey() throws Exception {
        Files.deleteIfExists(PUBLIC_KEY);
    }

    @Test
    void healthIsAnonymousNonCacheableAndHasOnlyTheContractFields() throws Exception {
        var response = send("GET", HEALTH + "?_=" + System.nanoTime(), noBody(), null);
        assertEquals(200, response.statusCode());
        assertEquals("no-store", response.headers().firstValue("Cache-Control").orElseThrow());
        assertTrue(response.headers().firstValue("Content-Type").orElseThrow().startsWith("application/json"));
        var body = json.readTree(response.body());
        assertEquals(Set.of("service", "apiVersion", "status", "serverTime", "services"), new HashSet<>(body.propertyNames()));
        assertEquals("forge-server", body.get("service").asString());
        assertEquals(1, body.get("apiVersion").asInt());
        assertTrue(Duration.between(Instant.parse(body.get("serverTime").asString()), Instant.now()).abs().toSeconds() < 5);
        assertEquals("degraded", body.get("status").asString());
        assertEquals(Set.of("market", "assistant"), new HashSet<>(body.get("services").propertyNames()));
        assertEquals("down", body.get("services").get("market").asString());
        assertEquals("down", body.get("services").get("assistant").asString());
        assertTrue(catalog.findAll().size() >= 61);
    }

    @Test
    void overallStatusIsOkOnlyWhenBothServicesAreOk() throws Exception {
        try {
            availability.market.set(true);
            var partial = json.readTree(send("GET", HEALTH, noBody(), "Bearer invalid").body());
            assertEquals("degraded", partial.get("status").asString());
            assertEquals("ok", partial.get("services").get("market").asString());
            assertEquals("down", partial.get("services").get("assistant").asString());
            availability.assistant.set(true);
            var ready = json.readTree(send("GET", HEALTH, noBody(), null).body());
            assertEquals("ok", ready.get("status").asString());
        } finally {
            availability.market.set(false);
            availability.assistant.set(false);
        }
    }

    @Test
    void onlyExactHealthGetBypassesAuthorization() throws Exception {
        for (String endpoint : Set.of(ECHO, "/api/v1/health/", "/api/v1/assistant", "/")) {
            assertEquals(401, send("GET", endpoint, noBody(), null).statusCode(), endpoint);
        }
        assertEquals(401, send("POST", HEALTH, noBody(), null).statusCode());
        assertEquals(401, send("HEAD", HEALTH, noBody(), null).statusCode());
        var denied = send("POST", ECHO, noBody(), "Bearer malformed");
        assertEquals(401, denied.statusCode());
        assertEquals("Bearer", denied.headers().firstValue("WWW-Authenticate").orElseThrow());
        assertEquals(404, send("GET", "/api/v1/assistant", noBody(), validToken()).statusCode());
    }

    @Test
    void rejectsExpiredLongLivedWrongAudienceAndBadSignatureTokens() throws Exception {
        Instant now = Instant.now();
        var invalid = Set.of(
                token(SIGNER, "forge-owner", "forge-copilot", now.minusSeconds(30), now.minusSeconds(1)),
                token(SIGNER, "forge-owner", "forge-copilot", now, now.plusSeconds(301)),
                token(SIGNER, "other-issuer", "forge-copilot", now, now.plusSeconds(80)),
                token(SIGNER, "forge-owner", "other-audience", now, now.plusSeconds(80)),
                token(SIGNER, "forge-owner", "forge-copilot", now.plusSeconds(30), now.plusSeconds(80)),
                token(OTHER_SIGNER, "forge-owner", "forge-copilot", now, now.plusSeconds(80)));
        for (String authorization : invalid) {
            assertEquals(401, send("POST", ECHO, ofByteArray(new byte[]{1}), authorization).statusCode());
        }
        assertEquals(204, send("POST", ECHO, ofByteArray(new byte[]{1}), validToken()).statusCode());
    }

    @Test
    void boundsPayloadSizeAndRejectsChunkedBodies() throws Exception {
        String token = validToken();
        byte[] maximum = new byte[RequestGuard.MAX_REQUEST_BYTES];
        assertEquals(204, send("POST", ECHO, ofByteArray(maximum), token).statusCode());
        assertEquals(413, send("POST", ECHO, ofByteArray(new byte[maximum.length + 1]), token).statusCode());
        assertEquals(411, send("POST", ECHO, ofInputStream(() -> new ByteArrayInputStream(new byte[]{1})), token).statusCode());
    }

    @Test
    void timesOutSlowProtectedAsyncWork() throws Exception {
        assertEquals(503, send("POST", SLOW, noBody(), validToken()).statusCode());
        assertEquals(200, send("GET", HEALTH, noBody(), null).statusCode());
    }

    private static String validToken() throws Exception {
        Instant now = Instant.now();
        return token(SIGNER, "forge-owner", "forge-copilot", now, now.plusSeconds(120));
    }

    private static String token(KeyPair pair, String issuer, String audience, Instant issued, Instant expires) throws Exception {
        var claims = new JWTClaimsSet.Builder().subject("test-client").issuer(issuer).audience(audience)
                .issueTime(Date.from(issued)).expirationTime(Date.from(expires)).build();
        var jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).type(JOSEObjectType.JWT).build(), claims);
        jwt.sign(new RSASSASigner((RSAPrivateKey) pair.getPrivate()));
        return "Bearer " + jwt.serialize();
    }

    private HttpResponse<String> send(String method, String path, HttpRequest.BodyPublisher body,
                                       String authorization) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(4)).method(method, body);
        if (authorization != null) {
            request.header("Authorization", authorization);
        }
        return client.send(request.build(), ofString());
    }

    private static final class AvailabilityFixture implements HealthController.Availability {
        private final AtomicBoolean market = new AtomicBoolean();
        private final AtomicBoolean assistant = new AtomicBoolean();

        public boolean marketReady() {
            return market.get();
        }

        public boolean assistantReady() {
            return assistant.get();
        }
    }

    @TestConfiguration
    static class Support {
        @Bean
        AvailabilityFixture availability() {
            return new AvailabilityFixture();
        }

        @Bean
        ProtectedProbe protectedProbe() {
            return new ProtectedProbe();
        }
    }

    @TestComponent
    @RestController
    static class ProtectedProbe {
        @PostMapping("/api/v1/test-only/echo")
        ResponseEntity<Void> echo(@RequestBody byte[] payload) {
            return ResponseEntity.noContent().build();
        }

        @PostMapping("/api/v1/test-only/slow")
        Callable<ResponseEntity<Void>> slow() {
            return () -> {
                Thread.sleep(3000);
                return ResponseEntity.noContent().build();
            };
        }
    }
}
