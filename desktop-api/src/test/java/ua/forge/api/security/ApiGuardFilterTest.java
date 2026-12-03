package ua.forge.api.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

class ApiGuardFilterTest {
    static final String TOKEN = "t".repeat(40);
    final ApiGuardFilter filter = new ApiGuardFilter(TOKEN, 100);

    MockHttpServletResponse run(MockHttpServletRequest request) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }

    MockHttpServletRequest request(String method, String host) {
        MockHttpServletRequest r = new MockHttpServletRequest(method, "/api/v1/health");
        r.addHeader("Host", host);
        r.addHeader(ApiGuardFilter.TOKEN_HEADER, TOKEN);
        return r;
    }

    @Test
    void rejectsNonLoopbackHostToBlockDnsRebinding() throws Exception {
        assertEquals(403, run(request("GET", "evil.example:8080")).getStatus());
        assertEquals(403, run(request("GET", "127.0.0.1.evil.example")).getStatus());
        assertEquals(200, run(request("GET", "127.0.0.1:4000")).getStatus());
        assertEquals(200, run(request("GET", "localhost")).getStatus());
        assertEquals(200, run(request("GET", "[::1]:4000")).getStatus());
    }

    @Test
    void enforcesBodyLimits() throws Exception {
        MockHttpServletRequest big = request("POST", "127.0.0.1");
        big.setContent(new byte[101]);
        assertEquals(413, run(big).getStatus());

        MockHttpServletRequest ok = request("POST", "127.0.0.1");
        ok.setContent(new byte[100]);
        assertEquals(200, run(ok).getStatus());

        MockHttpServletRequest chunked = request("POST", "127.0.0.1");
        chunked.addHeader("Transfer-Encoding", "chunked");
        assertEquals(411, run(chunked).getStatus(), "chunked body without Content-Length");

        MockHttpServletRequest noBody = request("POST", "127.0.0.1");
        assertEquals(200, run(noBody).getStatus(), "POST without any body is allowed");
    }

    @Test
    void tokenMustMatchExactly() throws Exception {
        MockHttpServletRequest r = new MockHttpServletRequest("GET", "/api/v1/health");
        r.addHeader("Host", "127.0.0.1");
        r.addHeader(ApiGuardFilter.TOKEN_HEADER, TOKEN + "x");
        assertEquals(401, run(r).getStatus());
    }
}
