# FR12 health inputs — deferred bonus B2

`responses.json` contains client-classification inputs for bonus B2. The offline release does not poll health. The test target is an app that supports API version 1. Object bodies are serialized as JSON; string bodies are sent verbatim. A null status represents a transport failure with no HTTP response. `followRedirects: false` marks the forbidden follow-up request. `retryUntilRestart: false` means no retry on the same client session. The pure classifier `ua.forge.core.network.HealthClassifier` is in `core` (tested by `HealthClassifierTest` with its own inputs); no network client exists. Feed these inputs into the actual client or a local mock server once one is built. JSON fixture or classifier validation alone gives no FR12a, FR12b or FR12c PASS.

The 502 case records an independent HTTPS GET from 1 December 2026. Other cases are synthetic. For a real endpoint PASS, record successful deployed health and the client's up/down transition.

Use `clientTime` as the injected client clock for the clock-skew case. Assert `expectedLog` independently of the connection state.
