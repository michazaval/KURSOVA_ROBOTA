# FORGE Copilot deployment evidence

FR12b is **blocked** pending activation of the reviewed origin and an owner-approved outage window. This record includes the observed OFFLINE leg and a separate local RTX 2070 run.

## Public health capture

| Field | Observation |
| --- | --- |
| Timestamp | 2026-12-05 11:42:54 Europe/Kyiv (09:42:54 UTC) |
| Route | `https://api.zalupagriz.dev/api/v1/health`, cache-busting query, TLS verified, no redirects |
| Response | HTTP 502, `text/plain; charset=UTF-8`, body `error code: 502` |
| Response markers | `server: cloudflare`, `cf-ray: a6521a7e1b95167b-TXL`, cache control includes `no-store` |
| Elapsed | 121 ms |
| Client classification | OFFLINE per Connectivity validation |

The Cloudflare response establishes public reachability at the edge. The deployed Java origin has yet to return a valid public health response during this check.

Captured curl output and response body:

```text
HTTP 502, TLS verification 0, 0.120738 s
error code: 502
```

## Local RTX 2070 measurement

- NVIDIA GeForce RTX 2070, 8,192 MiB, driver 595.99.02. Ollama 0.40.19 served `qwen3:4b-q4_K_M` locally. Registry digest `2bfd38a7daaf4b1037efe517ccb73d1a3bbd4822cf89f1a82be1569050a114e0`. Ollama reported 37/37 GPU layers.
- Cold first response event 10.791 s, including 10.310 s model load. Median warm first response event 76 ms, median warm generation 94.375 tokens/s. GPU memory was 506 MiB before the run and peaked at 3,794 MiB total device use.
- Direct synthetic tool-choice probes exactly matched fixture IDs in two out of three cases. One mismatched result was a model failure.
- The packaged Java origin at PR #91 head `f64387cdbd7868c3262ba9f27f455da93777c77a` returned a compatible health DTO with `assistant: ok` and `market: down` on loopback. A bearer-authenticated compatibility question streamed `started`, two `working` and one `result` in 2.23 s. Java classified the partial CPU build as `overall: PASS`, `complete: false`, with no mutation proposal.

Summary of the terminal `result` event from the authenticated loopback stream. This is not raw output: on the wire the server sends `{"type":"result","data":{"tool":…,"javaResult":{…},"proposals":[…]}}`, and the fields below were extracted from `data` and `javaResult`.

```json
{"type":"result","tool":"checkCompatibility","overall":"PASS","complete":false,"proposals":[]}
```

## Owner verification after deployment

1. Deploy the reviewed B2.3 artifact with the systemd and Cloudflare instructions in PR #90. Ensure a fresh owner-issued Copilot token is available locally. Keep credentials, token values and systemd environment files out of captured logs.
2. On the deployed host, confirm both services are ready and that the Java `/api/v1/health` endpoint returns the version 1 contract on loopback. Keep the Cloudflare exemption for anonymous health and preserve limits on protected routes.
3. From an external client, capture an anonymous request using the command below. Expect a verified TLS connection and HTTP 200, no redirects, JSON, `Cache-Control: no-store`, service `forge-server`, and the two service flags.
4. Open the reviewed B2.4 desktop client with a named offline draft. Enable **Онлайн-помічник** and record ONLINE plus both service flags. Ask for a Java compatibility check and record elapsed time and the streamed result. Keep the token and private build data out of screenshots.
5. During the approved outage window, stop the `forge-server` origin while leaving Cloudflare up. Capture the external failure and the client's OFFLINE indicator while editing the draft. Restore the origin promptly and capture HTTP 200 and automatic ONLINE recovery with the draft and its edits preserved.
6. Attach the three timestamped HTTPS responses, matching client screenshots or logs, and tested commit IDs to the release QA record. Mark FR12b PASS only after all three public/client observations are recorded.

```bash
url='https://api.zalupagriz.dev/api/v1/health'
date --iso-8601=seconds
curl -sS --max-time 3 --header 'Accept: application/json' --header 'Cache-Control: no-store' \
  --dump-header - --write-out '\nHTTP %{response_code}, TLS verification %{ssl_verify_result}, %{time_total} s\n' \
  "$url?_=$(date +%s%N)"
```
