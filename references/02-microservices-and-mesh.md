# 02 · Microservices, K8s/KEDA, Resilience, Gateway API & Mesh (Ch05–Ch08, Ch11)

## 1. Microservices & Wire Protocol Layering (Ch05)
- **When to Split**: Only when monolith pain is real (20+ devs colliding on rollbacks, isolated module OOM crashing core flows, asymmetric hot-module scaling). Splitting turns `~50 ns` in-memory calls into unreliable `~2–10 ms` network RPCs and introduces **fan-out** failure amplification.
- **Outer vs Inner Protocol**:
  - **External (Browser / Mobile → Gateway)**: Keep **HTTP + JSON** for debuggability and universal client compatibility.
  - **Internal (Service ↔ Service)**: Use **gRPC (HTTP/2 multiplexing) + Protobuf** binary IDL — eliminates repeated field-name strings, cutting payload size by **~55%** (e.g., `BorrowRequest`: **`22 B` vs `49 B` JSON**).
- **Protobuf Wire Encoding Math (Why Evolution Rules Exist)**:
  - Each field encodes as `Tag = (field_num << 3) | wire_type` followed by its payload:
    - `wire_type = 0` (**Varint**): 7-bit little-endian groups with MSB continuation bit (`days=14` → Tag `(2<<3)|0 = 0x10`, Value `0x0E`).
    - `wire_type = 2` (**Length-delimited** string/bytes/submessage): `[Tag][Varint length][UTF-8 bytes]` (e.g., `isbn` → Tag `(1<<3)|2 = 0x0A`; new optional `campus` → Tag `(3<<3)|2 = 0x1A`).
  - Because the wire payload carries **ONLY field numbers and wire types** (no string names!), old readers skip unknown Tag `0x1A` safely using its length prefix — **AND reusing a retired number with a new type causes silent binary corruption!**
- **Protobuf Schema Evolution Iron Rules**:
  1. Only add new fields (`optional`); never change field types or meanings.
  2. **NEVER delete and later reuse a field number** — permanently block retired numbers with `reserved 4;`.
  3. Old readers skip unknown tags safely using `wire_type` length metadata.

## 2. Kubernetes Declarative Reconciliation & KEDA Autoscaling (Ch06)
- **5-Step K8s Self-Healing Loop & Component Roles**:
  - `kubelet` (node agent) reports Pod exit → `API Server` persists actual state (`2 < 3`) in `etcd` → **`Reflector`** (List + Watch) feeds **`Informer`** (local cache + event handlers) → enqueues deduplicated key into **`Workqueue`** → **`Controller`** reconciles diff and triggers **`Scheduler`** to place replacement Pod on a healthy node → **`kube-proxy`** updates Service VIP → Pod IP routing rules.
- **Control Plane Outage Behavior**: If `API Server` restarts, running data-plane Pods and `kube-proxy` rules keep serving existing traffic, but self-healing, scaling, and rollouts pause until recovery.
- **KEDA Event-Driven Autoscaling (Wraps, Not Replaces, HPA)**:
  - Traditional CPU-based HPA reacts `30–60 s` too late for sudden burst spikes and cannot scale to `0`.
  - **KEDA** scales `0 ↔ 1` based on real event sources (e.g., Kafka consumer lag) and hands `1 ↔ N` scaling to underlying **HPA**.
  - **Cold-Start Guardrail**: Enable `minReplicaCount: 0` ONLY for **async background workers** (notifications, reports). Keep `minReplicaCount >= 2` for **core synchronous APIs**, and pair with a KEDA **Cron Scaler** to pre-warm 5 minutes before predictable spikes (e.g., `07:55` before an `08:00` flash rush).

## 3. Distributed Resilience: "Trust No Upstream or Downstream" (Ch07)
- **Timeouts**: Mandatory on every network call. Rule: `upstream timeout > downstream timeout + network overhead`. Too short → kills healthy slow tails & sparks retry storms; too long → exhausts caller threads/pools causing cascading `504`.
- **Idempotent Retries Only**: Never enable blind retries on non-idempotent writes (payments, stock deduction) — causes double charges and **retry storms** that finish off an overloaded downstream. Retry ONLY idempotent operations with bounded attempts + **exponential backoff + jitter**.
- **Sliding-Window Circuit Breaker Exact State Machine**:
  - **`CLOSED`**: Tracks rolling window of last **`20` calls**, with a **minimum sample guard (`minimumNumberOfCalls >= 10`)** so a single early blip never trips the breaker. When failure rate reaches **`≥ 50%`** → trips to `OPEN`.
  - **`OPEN`**: Fails fast immediately and returns fallback/degraded response for `waitDurationInOpenState` (e.g., `15 s`), protecting the sick downstream.
  - **`HALF_OPEN`**: Admits exactly **`3` probe calls**; if **any** probe fails → immediately returns to `OPEN` with a fresh cooldown; if **all 3 pass** → returns to `CLOSED`. Never dump 100% traffic straight onto a newly recovered dependency!
- **Bulkhead Isolation + Graceful Degradation**:
  - Give every downstream dependency its own **isolated concurrency limit / thread pool** so a dead non-core service (recommendations/analytics) can NEVER starve core flows (checkout/borrow).
  - Degrade non-core features gracefully (static fallback / cached list) to preserve `99%+` core availability.
- **Framework Selection by Language**:
  - Go: `Kitex`/Hertz, `tRPC-Go`, `Kratos`, `go-zero`, or `Gin + gRPC`.
  - Java: `Dubbo` / `Spring Cloud` + `Resilience4j`.
  - AI/ML services: Python (`FastAPI` / `gRPC`).

## 4. API Gateway & 2026 Kubernetes Gateway API (Ch08)
- **2026 Industry Calibration (Be Exact)**:
  - Community `kubernetes/ingress-nginx` officially **retired to read-only on March 24, 2026** (no further CVE patches; `ingress2gateway v1.0` shipped March 20, 2026).
  - F5's commercial/official NGINX Ingress Controller is separate and unaffected; the Kubernetes `Ingress` API itself is feature-frozen (not deleted).
  - **All new K8s clusters MUST use Kubernetes Gateway API** (`Envoy Gateway`, `Cilium`, etc.).
- **Why Gateway API Wins (3-Tier Role Separation)**:
  1. `GatewayClass` (Infra admin): Selects controller implementation.
  2. `Gateway` (Platform/Security team): Owns TLS certificates, ports, and **`allowedRoutes`** namespace whitelist — prevents rogue teams from hijacking main domains.
  3. `HTTPRoute` (App team): Owns path routing and **native canary traffic weights** (`80/20`) inside its own namespace — completely eliminates dangerous `configuration-snippet` annotations that previously broke cluster-wide TLS.
- **Gateway Discipline**: Centralize TLS termination, auth verification, and `429` rate limiting at the edge; **never put heavy business logic in the gateway**; always deploy the gateway multi-instance behind an outer load balancer.
- **Migration Gotcha**: When migrating from Ingress NGINX to Gateway API, also migrate Prometheus metric names, access-log parsers, and `cert-manager` HTTP-01 solvers.

## 5. Service Mesh: Sidecar vs Ambient Mesh vs Cilium eBPF (Ch11)
- **When NOT to Use a Service Mesh**: For `< 50` services in a single language (e.g., all Go or all Java), use your microservice framework — skipping Mesh avoids extra network hops, debugging black boxes, and ops burden.
- **When to Consider Mesh**: Hundreds/thousands of polyglot services where upgrading SDKs across languages takes months, or strict cluster-wide zero-trust mTLS is mandated.
- **2026 Architecture Comparison (1,000-Pod Scale Benchmark)**:

| Architecture | Data-Plane Hops | ~1,000-Pod Proxy RAM | Key Mechanism & 2026 Caveats |
| :--- | :--- | :--- | :--- |
| **Traditional Sidecar** (Envoy/Pod) | `6 hops` | `~55,000 MB` (`~55 GB`) | `40–50 MB` Envoy per Pod + `iptables` redirects; per-Pod process isolation boundary. |
| **Istio Ambient Mesh** (Sidecarless) | `4 hops` | `~440 MB` | Node-shared Rust **`ztunnel`** (`Istio 1.24`: `~0.06 vCPU / 12 MB @ 1,000 req/s`) over **HBONE TCP `15008`** for L4 mTLS; opt-in shared **`Waypoint`** (Envoy) for L7. **MUST allow TCP `15008` in `NetworkPolicy`!** No VM workloads / no `EnvoyFilter` on Waypoint yet; shared ztunnel changes multi-tenant blast radius (isolate high-compliance tenants on dedicated node pools). |
| **Cilium eBPF** | `2 hops` | `~200 MB` | Kernel `sockops` + `sk_msg` socket-map bypass skips TCP/IP stack & `veth` for same-node calls; kernel **WireGuard** across nodes. |

- **Benchmark Nuance (Do Not Trust Marketing Blindly)**: In Buoyant's 2025 GKE benchmark (`2,000 RPS` with L7 Waypoint active), Linkerd's p99 latency beat Istio Ambient by **`11.2 ms`** and Sidecar by **`163 ms`**. Always benchmark your exact L7 workload (especially when enabling Envoy Waypoints) before committing cluster-wide!
