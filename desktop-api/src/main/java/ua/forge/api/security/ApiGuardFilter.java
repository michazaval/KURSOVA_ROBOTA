package ua.forge.api.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Set;

/**
 * Local API guard, applied to every request:
 * <ul>
 *   <li>Host must be a loopback name (blocks DNS-rebinding from web pages);</li>
 *   <li>{@code X-Forge-Token} must equal the per-launch token (constant-time comparison);</li>
 *   <li>request bodies must declare a Content-Length within the configured limit.</li>
 * </ul>
 * No CORS headers are emitted: the renderer must call the API through the Electron main process.
 */
public final class ApiGuardFilter extends OncePerRequestFilter {
    public static final String TOKEN_HEADER = "X-Forge-Token";
    private static final Set<String> LOOPBACK_HOSTS = Set.of("127.0.0.1", "localhost", "[::1]");

    private final byte[] token;
    private final long maxRequestBytes;

    public ApiGuardFilter(String token, long maxRequestBytes) {
        this.token = token.getBytes(StandardCharsets.UTF_8);
        this.maxRequestBytes = maxRequestBytes;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!isLoopbackHost(request.getHeader("Host"))) {
            reject(response, HttpServletResponse.SC_FORBIDDEN, "forbidden-host", "Host is not a loopback address");
            return;
        }
        String presented = request.getHeader(TOKEN_HEADER);
        if (presented == null || !MessageDigest.isEqual(token, presented.getBytes(StandardCharsets.UTF_8))) {
            reject(response, HttpServletResponse.SC_UNAUTHORIZED, "unauthorized", "Missing or invalid " + TOKEN_HEADER);
            return;
        }
        if (hasBody(request)) {
            long length = request.getContentLengthLong();
            if (length < 0 && request.getHeader("Transfer-Encoding") == null) {
                length = 0; // no body at all (e.g. POST /duplicate without options)
            }
            if (length < 0) {
                reject(response, 411, "length-required", "Content-Length is required (chunked bodies are not accepted)");
                return;
            }
            if (length > maxRequestBytes) {
                reject(response, 413, "payload-too-large", "Request body exceeds " + maxRequestBytes + " bytes");
                return;
            }
        }
        chain.doFilter(request, response);
    }

    private static boolean hasBody(HttpServletRequest request) {
        String method = request.getMethod();
        return "POST".equals(method) || "PUT".equals(method) || "PATCH".equals(method);
    }

    static boolean isLoopbackHost(String hostHeader) {
        if (hostHeader == null) {
            return false;
        }
        String host = hostHeader;
        if (host.startsWith("[")) {
            int end = host.indexOf(']');
            host = end < 0 ? host : host.substring(0, end + 1);
        } else if (host.contains(":")) {
            host = host.substring(0, host.indexOf(':'));
        }
        return LOOPBACK_HOSTS.contains(host.toLowerCase(java.util.Locale.ROOT));
    }

    private static void reject(HttpServletResponse response, int status, String code, String detail) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("{\"status\":" + status + ",\"code\":\"" + code + "\",\"detail\":\"" + detail + "\"}");
    }
}
