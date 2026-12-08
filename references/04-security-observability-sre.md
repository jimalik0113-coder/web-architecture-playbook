# 04 · Security (2026 RFC 10017), Observability (OTel LGTM) & SRE/FinOps (Ch10, Ch15–Ch16)

## 1. Modern Web Auth & Zero Trust (Ch15 — 2026 Calibrated)
- **Standards Status (Be Precise)**:
  - **IETF RFC 10017** (*OAuth 2.0 for Browser-Based Applications*, officially published **August 2026**): Establishes **BFF (Backend-for-Frontend)** as the primary browser security architecture.
  - **OAuth 2.1** (as of late 2026, still IETF draft — `draft-17`): Mandatory **PKCE** on all authorization code flows, implicit grant abolished (already universal industry practice).
- **Browser Token Architecture Comparison (RFC 10017 Matrix)**:

| Pattern | Token Location | Under XSS Attack | Extra Latency / Ops Cost | When to Use |
| :--- | :--- | :--- | :--- | :--- |
| **BFF** *(Recommended)* | Access + Refresh Tokens stay **strictly inside BFF + encrypted Redis**; browser holds only opaque `HttpOnly; Secure; SameSite=Lax` cookie | **Zero token exfiltration** (JS cannot read or export long-lived tokens; attacker limited to same-origin calls while tab open) | `+1` hop (`~3 ms`) + BFF session store | Public-facing web apps, multi-tenant OAuth/OIDC platforms, financial/sensitive sites. |
| **TMB** (Token-Mediating Backend) | Short-lived access token mediated in JS memory via lightweight backend helper; refresh token kept server-side | Refresh token protected, but JS can read in-memory access token during active XSS | Moderate (no full API proxy hop) | Pragmatic middle ground for smaller apps that cannot proxy all API traffic through BFF. |
| **BBOC** (`localStorage` / `sessionStorage`) *(ANTI-PATTERN)* | Raw Access + Refresh JWT stored in browser storage | **Catastrophic**: 1 line of XSS or compromised 3rd-party analytics script steals long-lived tokens permanently | Zero | **DO NOT USE** for real web authentication! |

- **Defense-in-Depth Beyond `HttpOnly`**:
  - `HttpOnly` blocks JS from *reading* cookies, NOT from *making authenticated requests* inside a compromised page (XSS) or cross-site forged forms (CSRF).
  - Always combine: **`HttpOnly` + `Secure` + `SameSite=Lax/Strict`** + **CSRF Token** on state-changing requests + **strict output escaping & CSP** against XSS.
- **Internal Zero Trust (SPIFFE/SPIRE) & Supply Chain**:
  - East-west service traffic MUST use automatic workload identity & **mTLS** — never trust "internal private network" plaintext:
    - **SPIFFE**: Standard cryptographic workload identity URI (e.g., `spiffe://prod.cluster/ns/orders/sa/orders-api`).
    - **SPIRE**: Runtime agent that automatically issues & rotates short-lived X.509 SVID mTLS certificates without static long-lived secrets!
  - Enforce **CI secret scanning** (`gitleaks` / `trufflehog`) on every PR to block hardcoded API keys, DB passwords, and private keys.

## 2. Full-Stack Observability: OpenTelemetry + Grafana LGTM (Ch10)
- **Core Distinction**: **OpenTelemetry (OTel)** is a vendor-neutral **collection & transport standard** (`SDK → OTLP/gRPC :4317 → OTel Collector`), NOT a storage database. Pair it with **Grafana LGTM**:
  - **L**oki (structured logs), **G**rafana (dashboards), **T**empo (distributed traces), **M**imir / **Prometheus** (metrics).
- **1-Minute Root-Cause Jump (Cross-Signal Correlation)**:
  1. Propagate **`W3C traceparent`** HTTP/gRPC header across every hop (`gateway → service → MQ → DB`) and inject `trace_id` into every structured JSON log line.
  2. Attach **Prometheus Exemplars** (`trace_id`) to latency histogram buckets → click the P99 red spike diamond → jump directly to **Tempo** waterfall trace → click the slowest red Span → highlight exact **Loki** error/SQL log lines!
- **Dual Diagnostic Lenses (NEVER Rely on Only One)**:
  - **RED Method (User/Service Experience)**: **R**ate (QPS), **E**rrors (5xx%), **D**uration (P50/P95/P99).
  - **USE Method (Hardware/Runtime Resources)**: **U**tilization (%), **S**aturation (queue depth), **E**rrors.
  - *Classic Trap #1 (Pool Saturation)*: **RED shows `0%` errors and CPU is only `41%`, yet P99 jumps from `50 ms → 1,240 ms`!** Switching to **USE** immediately reveals **DB Connection Pool Saturation = `100%`** (workers idle waiting on locks/connections).
  - *Classic Trap #2 (Linux `CFS Throttling`)*: Kubernetes enforces container CPU limits via **100 ms CFS quota periods**. A spiky app bursting its entire `20 ms` quota is **frozen by the kernel for the remaining `80 ms`** — average CPU looks calm (`41%`) while P99 latency explodes (`1,240 ms`)! Inspect `container_cpu_cfs_throttled_periods_total` in USE dashboards.
- **Observability Cost Control (Head + Tail Sampling)**: Never store 100% of routine `200 OK` traces. Combine **Head Sampling** (fixed low rate on routine traffic) with **OTel Collector Tail Sampling** (keep `1%` of fast `200 OK`, retain **`100%` of all `ERROR` traces and slow traces `> 500 ms`**).

## 3. End-to-End Request Latency Budget (`~28 ms` Sync Target)

Use this hop-by-hop production latency budget (distilled from the full C4 architecture trace) when designing APIs or hunting P99 regressions:

| Hop | Component | Budget | Why It Stays Fast |
| :--- | :--- | :---: | :--- |
| 1 | DNS + TLS / CDN Edge | `+8 ms` | Keep-alive pools + HTTP/2 multiplexing (avoid repeated handshakes) |
| 2 | BFF Auth Layer (RFC 10017) | `+3 ms` | In-memory / Redis opaque cookie → server-side token lookup |
| 3 | API Gateway (Gateway API) | `+2 ms` | Pure routing, TLS & `429` rate limit — zero business logic |
| 4 | Load Balancer (PEWMA / LC) | `+1 ms` | Routes around slow/congested replicas; health checks eject 500s |
| 5 | Resilience Guard (CB + Bulkhead) | `+1 ms` | In-process sliding window & semaphore; fast-fail on sick downstreams |
| 6 | Distributed Lock (etcd Fencing Token) | `+4 ms` | Consensus lease + monotonic token only on contested correctness writes |
| 7 | Bloom Filter + Redis Cache | `+1 ms` | Local `5.71 MB` Bloom blocks fake IDs; Redis serves hot reads in sub-ms |
| 8 | Primary SQL / TiDB + Outbox TX | `+6 ms` | Indexed B+ tree lookup + single ACID tx (`business + outbox_events`) |
| 9 | Async MQ Enqueue / Return | `+2 ms` | Non-core notifications/BI offloaded to Kafka — **sync total `~28 ms`!** |

## 4. Capacity Planning, SLO Error Budgets, Chaos & FinOps (Ch16)
- **Beware the 130× "Mean Trap"**:
  - Example: `1.95M DAU` × `20 reads/day` ÷ `86,400 s` = only **`451 QPS` daily average**.
  - Reality at an 08:00 flash release: `10%` of DAU (`195K` users) click inside `10 s` = `19,500 QPS` × **`3×` anxious user refresh retries** = **`58,500 QPS`** (**~130× the daily mean!**).
  - Always size edge/cache/queue tiers for **burst peak × retry multiplier**, NEVER daily mean!
- **SLI / SLO / SLA & Error Budget**:
  - **SLI**: Measured metric (e.g., actual `99.96%` success rate).
  - **SLO**: Internal reliability target (e.g., `99.95%` → **`0.05%` Error Budget = `21.6 minutes/month`** of allowed badness).
  - **SLA**: External legal/commercial contract with financial penalties (strictly looser than SLO, e.g., `99.9%`).
  - **Governance Rule**: Error budget remaining → ship features fast; error budget exhausted → **freeze feature releases** and fix top reliability debt until budget recovers.
- **Chaos Engineering (`Chaos Mesh`) Guardrails**:
  - Untested circuit breakers, fallbacks, and autoscalers almost always fail during real incidents. Inject latency, packet loss, and `pod-kill` proactively during business hours — **ALWAYS scoped to a safe blast radius** (canary label/namespace) with **automated abort on alert**.
- **FinOps High-ROI Levers** (Reliability Without 10× Cloud Bills):
  1. `5.71 MB` Bloom Filter blocking penetration instead of scaling DB clusters;
  2. KEDA Scale-to-Zero on async/batch workers overnight + Cron pre-warming before peaks;
  3. Skipping unnecessary per-Pod Sidecars on small/homogeneous services;
  4. Never chasing `99.999%` when the product only needs `99.95%` (each extra "nine" multiplies cloud cost dramatically).
