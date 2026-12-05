# FORGE Copilot on the owner host

B2.2 provides service units and a deployment procedure. Apply the public route only after the release owner has approved the relevant B2 code and tests. The packaged offline client and its local Java process do not use these units.

## Install on the existing Linux RTX host

Build from a checkout containing B2.1 ([#89](https://github.com/michazaval/KURSOVA_ROBOTA/pull/89)) and these deployment files. The B2.1 change registers the `b2` Maven profile and the server module. You can also install the JAR already built from that reviewed code.

Use the host's supported NVIDIA driver, Java 21 and an official Ollama installation in `/usr/local/bin` or `/usr/bin`. Verify that port 8080 is free and inspect any existing listener on 11434 before installing.

```bash
nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv
ollama --version
mvn -B -Pb2 -pl server -am clean verify
sudo install -d -m 0755 /opt/forge /etc/forge
sudo install -m 0644 server/target/forge-server-0.1.0-SNAPSHOT.jar /opt/forge/forge-server.jar
sudo install -m 0644 deploy/systemd/forge-{server,ollama}.service /etc/systemd/system/
sudo systemd-analyze verify /etc/systemd/system/forge-{server,ollama}.service
sudo systemctl daemon-reload
```

Choose one Ollama startup path.

- **Port 11434 is free.** Run `sudo systemctl enable --now forge-ollama.service`.
- **The host already runs an Ollama service.** Keep that service and configure IPv4 loopback, local-only mode and the model settings from the unit. Verify the listener is available before proceeding. Leave `forge-ollama.service` disabled. Starting the Java service never starts a second Ollama instance.

Pull and confirm the model using the chosen listener.

```bash
OLLAMA_HOST=127.0.0.1:11434 ollama pull qwen3:4b-q4_K_M
OLLAMA_HOST=127.0.0.1:11434 ollama show qwen3:4b-q4_K_M
```

Record the fetched model ID and confirm 4B and `Q4_K_M` before using it. The recorded upstream short ID for this tag is `2bfd38a7daaf`. If it changes, revalidate the exact artifact and repeat the benchmark. The unit disables Ollama cloud features and keeps model data outside Git. GPU devices remain visible to the Ollama unit. On hosts with restrictive NVIDIA device permissions, the owner can add a systemd drop-in with the group that has access to those devices after checking the actual device ownership. [Ollama model tag](https://ollama.com/library/qwen3:4b-q4_K_M) · [Ollama local mode](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)

If protected routes are enabled, install the **public** RSA verifier from the owner-controlled token issuer into `/etc/forge/token-verifier.pem` with read access for the Java service. Put the following configuration in `/etc/forge/server.env` using the issuer's actual name. The environment file is host-local. Keep the signing private key and the existing Cloudflare tunnel token outside this checkout, archives, service command lines and client bundles. The public health route works before a verifier is installed.

```ini
FORGE_TOKEN_PUBLIC_KEY=/etc/forge/token-verifier.pem
FORGE_TOKEN_ISSUER=forge-owner
```

```bash
sudo systemctl enable --now forge-server.service
ss -ltn 'sport = :8080 or sport = :11434'
systemctl is-active forge-server.service
# Use the actual unit name if reusing the host's existing Ollama service.
systemctl is-active forge-ollama.service
curl -sS -i --max-time 3 'http://127.0.0.1:8080/api/v1/health?probe=owner'
```

Both listeners should show `127.0.0.1`. The Java origin should respond with HTTP 200, `application/json`, `Cache-Control: no-store`, `service=forge-server` and `apiVersion=1`. `degraded` is valid. The assistant reports `down` until the Java model adapter is available. The B2.1 origin only provides health and the protected-route guard.

## Existing Cloudflare Tunnel

In the owner account, open the existing tunnel `forge`. Confirm that the published HTTPS hostname `api.zalupagriz.dev` maps to **only the Java origin**, preferably `http://127.0.0.1:8080` to match the unit's IPv4 bind. If the existing `http://localhost:8080` reaches that listener, retain it. Keep the existing connector service and credential mechanism. [Cloudflare published application routes](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/routing-to-tunnel/)

Make the exact path `/api/v1/health` anonymous, exempt from Access and bot challenges, and uncached. Keep the origin rate limit effective. If using a Cloudflare rate rule, allow expected polling and NAT fan-in. Protected Java API operations still require the short-lived bearer token. Port 11434 has no public hostname, tunnel route or exposed firewall port.

```bash
curl -sS -i --max-time 3 "https://api.zalupagriz.dev/api/v1/health?probe=$(date +%s)"
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 3 https://api.zalupagriz.dev/api/v1/assistant
```

For B2.1 the first request is HTTP 200 per the health contract and the second is 401 with no token. A single health response is deployment smoke. FR12b also requires observing the actual client go ONLINE → OFFLINE → ONLINE and preserving a local build. Agree an outage window with the owner, then stop and restore only `forge-server.service` while keeping the tunnel connector running. For rollback, stop the Java unit and remove its published route if the owner elects to take the hostname offline. Leave model data and credentials in place.
