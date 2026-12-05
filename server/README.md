# FORGE Server

Build the optional Spring Boot origin with Java 21 and Maven. It uses the curated catalog and types from `forge-core`, and the default offline reactor remains unchanged.

```bash
mvn -B -Pb2 -pl server -am clean verify
java -jar server/target/forge-server-0.1.0-SNAPSHOT.jar
curl -i --max-time 3 'http://127.0.0.1:8080/api/v1/health?probe=local'
```

The origin listens on IPv4 loopback. Local validation can override the port with `--server.port=<test-port>`. The exact health GET is anonymous and returns HTTP 200, JSON, `Cache-Control: no-store`, API version 1 and UTC time. The market reports `down` pending an adapter. The assistant reports its readiness independently. When either service is down, health reports `degraded`. The anonymous route has an origin-wide bucket of 120 immediately available requests with 600 requests/minute steady-state, independent of protected routes. Unauthenticated failures use a separate budget from validated tokens. The tunnel can forward many clients through one loopback peer, so the origin ignores forwarded identity headers. A Cloudflare path-level limit can add per-client protection.

All other requests require a bearer JWT signed with RS256 by an owner-controlled issuer. Set `FORGE_TOKEN_PUBLIC_KEY` to an X.509 RSA public-key PEM file (2048+ bits) and `FORGE_TOKEN_ISSUER` to the exact issuer string. The audience is `forge-copilot`. Tokens must include a subject, issue and expiry times, and last at most five minutes. The origin only validates tokens. When no key is configured, protected routes return 401. Keep the signing key with the issuer, outside Git, the origin, the desktop package and logs. A secure delivery flow for short-lived tokens is a dependency of the Copilot client.

Limits include an 8 KiB request header, a 64 KiB declared protected body, rejection of chunked uploads, a three-second socket idle limit for headers/body and a bounded MVC worker pool. Protected application endpoints use asynchronous MVC work. The server exposes no raw model or token-issuance endpoint.

See the [Spring Security JWT validation documentation](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html).

## Copilot request (B2.3)

The protected `POST /api/v1/assistant/chat` accepts a JSON object with `message` (up to 2,000 characters) and an optional `build` snapshot. The snapshot can contain `entries` (component ID and quantity) and `manualPrices` keyed by component ID. The server processes it in memory. Keep the client's active build and bearer token outside request logs.

The response is NDJSON with `started`, zero or more `working` heartbeats, and exactly one terminal `result` or `error` for a connected client. A result includes the selected tool's name, canonical Java facts, and possibly a proposal. Treat all proposals as read-only suggestions until the user explicitly confirms and the client's local Java revalidates the updated snapshot. All six tools have bounded, typed arguments. The model picks one allowed tool. FORGE renders the returned Java evidence and ignores model-generated claims or extra calls. On a closed connection, heartbeat writes cancel the worker. The model deadline is 20 seconds, the stream's work limit is 25 seconds, and the MVC response timeout is 30 seconds.

Ollama may listen on a different local test port via `FORGE_OLLAMA_PORT`. The client in this module is pinned to IPv4 loopback, refuses redirects, disables proxy discovery, and bounds response bytes and time. The assistant health flag comes from the advertised exact 4B Q4_K_M model tag. A model outage does not stop the Java health endpoint or the offline application.
