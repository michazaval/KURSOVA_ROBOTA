package ua.forge.server;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.interfaces.RSAPublicKey;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.converter.RsaKeyConverters;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;

@Component
final class AccessTokens {
    private static final String AUDIENCE = "forge-copilot";
    private static final Duration MAX_LIFETIME = Duration.ofMinutes(5);
    private final JwtDecoder decoder;

    AccessTokens(@Value("${forge.auth.public-key}") String publicKeyFile,
                 @Value("${forge.auth.issuer}") String issuer, Clock clock) throws Exception {
        if (publicKeyFile.isBlank()) {
            decoder = null;
            return;
        }
        try (var source = Files.newInputStream(Path.of(publicKeyFile))) {
            RSAPublicKey publicKey = RsaKeyConverters.x509().convert(source);
            if (publicKey == null || publicKey.getModulus().bitLength() < 2048) {
                throw new IllegalArgumentException("FORGE token public key must be at least 2048-bit RSA");
            }
            var verifier = NimbusJwtDecoder.withPublicKey(publicKey).signatureAlgorithm(SignatureAlgorithm.RS256).build();
            verifier.setJwtValidator(jwt -> validClaims(jwt, issuer, Instant.now(clock))
                    ? OAuth2TokenValidatorResult.success()
                    : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token")));
            decoder = verifier;
        }
    }

    boolean accepts(String authorization) {
        if (decoder == null || authorization == null || !authorization.regionMatches(true, 0, "Bearer ", 0, "Bearer ".length())) {
            return false;
        }
        try {
            decoder.decode(authorization.substring("Bearer ".length()));
            return true;
        } catch (JwtException | IllegalArgumentException ex) {
            return false;
        }
    }

    private static boolean validClaims(Jwt jwt, String issuer, Instant now) {
        Instant issuedAt = jwt.getIssuedAt();
        Instant expires = jwt.getExpiresAt();
        Instant notBefore = jwt.getNotBefore();
        String subject = jwt.getSubject();
        return issuer.equals(jwt.getClaimAsString("iss")) && jwt.getAudience() != null
                && jwt.getAudience().contains(AUDIENCE) && subject != null && !subject.isBlank()
                && issuedAt != null && !issuedAt.isAfter(now) && expires != null && expires.isAfter(now)
                && expires.isAfter(issuedAt) && !expires.isAfter(issuedAt.plus(MAX_LIFETIME))
                && (notBefore == null || !now.isBefore(notBefore));
    }
}
