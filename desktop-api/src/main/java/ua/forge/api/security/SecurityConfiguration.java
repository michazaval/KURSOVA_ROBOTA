package ua.forge.api.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import ua.forge.api.ForgeProperties;

import java.security.SecureRandom;
import java.util.HexFormat;

@Configuration
public class SecurityConfiguration {
    private static final Logger log = LoggerFactory.getLogger(SecurityConfiguration.class);

    @Bean
    FilterRegistrationBean<ApiGuardFilter> apiGuard(ForgeProperties props) {
        String token = props.apiToken();
        if (token == null || token.isBlank()) {
            byte[] random = new byte[32];
            new SecureRandom().nextBytes(random);
            token = HexFormat.of().formatHex(random);
            // Only for manual development runs; Electron always supplies FORGE_API_TOKEN.
            log.warn("FORGE_API_TOKEN not set; generated a development token (printed once to stdout)");
            System.out.println("FORGE_DEV_TOKEN=" + token);
        } else if (token.length() < 32) {
            throw new IllegalStateException("FORGE_API_TOKEN must be at least 32 characters");
        }
        FilterRegistrationBean<ApiGuardFilter> bean = new FilterRegistrationBean<>(new ApiGuardFilter(token, props.maxRequestBytes()));
        bean.addUrlPatterns("/*");
        bean.setOrder(Ordered.HIGHEST_PRECEDENCE);
        return bean;
    }
}
