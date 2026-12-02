package ua.forge.api;

import org.springframework.boot.jackson.autoconfigure.JsonMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import ua.forge.core.persistence.JsonCodec;

/**
 * Spring MVC uses the same strict JSON settings as file persistence, so API request DTOs reject unknown fields,
 * duplicate keys, truncated floats and coerced strings (CONTRACT.md "JSON is strict", NFR04). Applied as the last
 * customizer of Boot's own mapper, so Boot's ProblemDetail support and other modules stay registered.
 */
@Configuration
public class JsonConfiguration {
    @Bean
    @Order(Ordered.LOWEST_PRECEDENCE)
    JsonMapperBuilderCustomizer strictJson() {
        return JsonCodec::applyStrict;
    }
}
