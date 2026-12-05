# FORGE Server — B2.1

Build the optional Spring Boot origin with Java 21 and Maven. It uses the curated catalog and types from `forge-core`, and the default offline reactor remains unchanged.

```bash
mvn -B -Pb2 -pl server -am clean verify
java -jar server/target/forge-server-0.1.0-SNAPSHOT.jar
curl -i --max-time 3 'http://127.0.0.1:8080/api/v1/health?probe=local'
```

The origin listens on IPv4 loopback. Local validation can override the port with `--server.port=<test-port>`. The exact health GET is anonymous and returns HTTP 200, JSON, `Cache-Control: no-store`, API version 1 and UTC time. Both capabilities initially report `down` until real service adapters provide readiness. This is a valid `degraded` response. The anonymous route has an origin-wide bucket of 120 immediately available requests with 600 requests/minute steady-state, independent of protected routes. Unauthenticated failures use a separate budget from validated tokens. The tunnel can forward many clients through one loopback peer, so the origin ignores forwarded identity headers. A Cloudflare path-level limit can add per-client protection.

All other requests require a bearer JWT signed with RS256 by an owner-controlled issuer. Set `FORGE_TOKEN_PUBLIC_KEY` to an X.509 RSA public-key PEM file (2048+ bits) and `FORGE_TOKEN_ISSUER` to the exact issuer string. The audience is `forge-copilot`. Tokens must include a subject, issue and expiry times, and last at most five minutes. The origin only validates tokens. When no key is configured, protected routes return 401. Keep the signing key with the issuer, outside Git, the origin, the desktop package and logs. A secure delivery flow for short-lived tokens is a dependency of the Copilot client.

Limits include an 8 KiB request header, a 64 KiB declared protected body, rejection of chunked uploads, a three-second socket idle limit for headers/body and a bounded MVC worker pool. Protected application endpoints use asynchronous MVC work, with a default 12-second response timeout. Streaming Copilot work will additionally need cancellation and Java/model deadlines. This phase exposes no model, token-issuance or business endpoint.

See the [Spring Security JWT validation documentation](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html).
