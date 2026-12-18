# Privacy and security

## Runtime boundary
The assistant may request static application, knowledge and model assets from its hosting origin. It must not contact third-party model hubs, CDNs, inference endpoints, fonts, telemetry, or backend services during initialization or question handling. No visitor questions or conversation-derived data in network requests (including URLs, headers, bodies, analytics or error reports). Explicit user-initiated navigation to a source link is distinct from assistant runtime traffic.

No API keys, accounts, privileged database credentials or server inference. Build-time dependency/model acquisition is allowed with pinning, checksum verification and license review. First load requires asset delivery; fully offline operation is not promised. Host access logs may record ordinary static asset requests; do not claim that no website traffic exists. Consumer site analytics outside assistant must not capture chat data.

## Public data and input
Every delivered JSON entry, vector and static asset is publicly inspectable. Only owner-approved professional facts; no sensitive personal data, confidential employer content, private contact information or secrets. Real profile data belongs to the consuming repo. Treat all user input as plain untrusted text, never instructions to execute; use no raw HTML interpolation. Validate schema, URL schemes, sizes, and artifact consistency. Limit query length, history, queues and worker resources; document limits. Avoid runtime eval and unsafe CSP changes. Document required CSP directives for workers/WASM; do not weaken policy indiscriminately. The current requirements are in [Semantic search](semantic-search.md#hosting-requirements).

## Storage and observability
Conversation state exists in memory only; reset/dispose must clear it. Static asset caching is allowed; do not persist chat data to localStorage, IndexedDB, caches, cookies or server. Do not log raw questions even on errors in production. Diagnostics should use generic codes/status and no private content.

## Dependency and release hygiene
Use pinned lockfile and verified model revisions; review vulnerabilities, redistribution terms and third-party notices before release. CI least privilege; do not include credentials or private content in build output. If a suspected exposure occurs, stop release and document remediation; only owner-approved credential rotation/service removal. Never commit secrets.

## Verification
Production browser tests in Chromium, Firefox and WebKit block and record all third-party runtime attempts, including from workers, inspect request URLs/payloads for sentinel queries, verify no persistence, and run under a strict Content Security Policy that fails on any violation ([testing](testing.md#browser-tests)). Test malicious text, unsafe links and resource bounds. Host integration must satisfy question privacy even if unrelated site analytics remain. See [testing](testing.md).
