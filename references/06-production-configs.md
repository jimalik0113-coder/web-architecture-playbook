# 06 · Copy-Ready Production Config & SQL Blueprints

Verified snippets distilled directly from the 17-lesson curriculum. Adapt names/thresholds to your workload.

## 1. Nginx Reverse Proxy with Least-Conn + Mandatory Health Check (Ch02)
```nginx
upstream app_pool {
  least_conn; # Avoids slow-node queue buildup; MUST pair with max_fails to prevent 500 black-hole
  server 10.0.0.11:8080 weight=3 max_fails=3 fail_timeout=15s;
  server 10.0.0.12:8080 weight=1 max_fails=3 fail_timeout=15s;
  keepalive 64;
}
server {
  listen 443 ssl http2;
  proxy_connect_timeout 2s;
  proxy_read_timeout 5s;
  location /api/ {
    proxy_pass http://app_pool;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
  }
}
```

## 2. Cache-Aside + Bloom Filter Guard (Ch03)
```python
def get_item(item_id: str):
    if not bloom.might_contain(item_id):  # ~5.71MB blocks 99% of fake IDs for 5M catalog
        return None
    cached = redis.get(f"item:{item_id}")
    if cached is not None:
        return None if cached == "__NULL__" else json.loads(cached)
    row = db_replica.query_item(item_id)
    if row is None:
        redis.setex(f"item:{item_id}", 60, "__NULL__")  # Short null TTL
        return None
    ttl = 300 + random.randint(0, 60)  # Jittered TTL prevents Cache Avalanche
    redis.setex(f"item:{item_id}", ttl, json.dumps(row))
    return row

def update_item(item_id: str, data: dict):
    db_primary.update_item(item_id, data)  # 1. Update DB Primary FIRST
    redis.delete(f"item:{item_id}")        # 2. DEL cache (never concurrent SET)
```

## 3. Container-Aware Immutable Dockerfile (Ch04)
```dockerfile
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
COPY target/app.jar /app/app.jar
# Respect cgroup v2 memory limits (leave 25% headroom for off-heap/DirectByteBuffer/Metaspace)
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
```

## 4. Backward-Compatible Protobuf IDL (Ch05)
```protobuf
syntax = "proto3";
package app.v1;

message OrderRequest {
  reserved 4;               // Permanently block retired field numbers — NEVER reuse!
  string item_id = 1;       // Tag = (1 << 3) | 2 = 0x0A
  int32  quantity = 2;      // Tag = (2 << 3) | 0 = 0x10
  optional string region = 3; // Old readers skip unknown tags safely by wire_type length
}
```

## 5. KEDA Event-Driven Scale-to-Zero for Async Workers (Ch06)
```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: notify-worker-scaler
spec:
  scaleTargetRef:
    name: notify-worker
  minReplicaCount: 0   # Scale-to-zero ONLY for async workers; keep >= 2 for core sync APIs
  maxReplicaCount: 30
  triggers:
    - type: kafka
      metadata:
        bootstrapServers: kafka:9092
        consumerGroup: notify-cg
        topic: order-events
        lagThreshold: "500"
```

## 6. Sliding-Window Circuit Breaker Policy (Ch07)
```yaml
resilience4j.circuitbreaker.instances.recoService:
  slidingWindowType: COUNT_BASED
  slidingWindowSize: 20
  minimumNumberOfCalls: 10 # Never trip on a single early failure before sample floor
  failureRateThreshold: 50
  waitDurationInOpenState: 15s
  permittedNumberOfCallsInHalfOpenState: 3
```

## 7. Kubernetes Gateway API v1 Native Canary HTTPRoute (Ch08)
```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: orders-route
  namespace: orders-team
spec:
  parentRefs:
    - name: main-gateway
      namespace: platform-edge # Platform controls TLS & allowedRoutes whitelist
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /api/orders
      backendRefs:
        - name: orders-v1
          port: 8080
          weight: 90
        - name: orders-v2
          port: 8080
          weight: 10
```

## 8. Idempotent MQ Consumer + Transactional Outbox SQL (Ch09, Ch13)
```sql
-- Producer: single local ACID transaction eliminates dual-write split
BEGIN;
UPDATE inventory SET stock = stock - 1 WHERE sku = ? AND stock > 0;
INSERT INTO outbox_events (id, topic, payload, status) VALUES (?, 'order.created', ?, 'PENDING');
COMMIT;

-- Multi-replica relay worker (index on (status, id); archive/drop SENT rows > 7 days):
SELECT id, topic, payload
FROM outbox_events
WHERE status = 'PENDING'
ORDER BY id
LIMIT 50
FOR UPDATE SKIP LOCKED;

-- Consumer: idempotent deduplication (affected_rows == 0 -> duplicate, ACK & skip!)
INSERT IGNORE INTO msg_dedup (event_id) VALUES (?);
```

## 9. OpenTelemetry Collector Tail Sampling (Ch10)
```yaml
processors:
  tail_sampling:
    decision_wait: 10s
    policies:
      - name: keep-all-errors
        type: status_code
        status_code: { status_codes: [ERROR] }
      - name: keep-slow-p99
        type: latency
        latency: { threshold_ms: 500 }
      - name: sample-ok-1pct
        type: probabilistic
        probabilistic: { sampling_percentage: 1 }
```

## 10. Istio Ambient Mesh NetworkPolicy Allowing HBONE `15008` (Ch11)
```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-ambient-hbone
spec:
  podSelector: {}
  policyTypes: [Ingress]
  ingress:
    - ports:
        - protocol: TCP
          port: 15008 # Mandatory for Ambient ztunnel HBONE; omitting causes silent black-hole!
```

## 11. Storage-Enforced Monotonic Fencing Token + Unique Index (Ch14)
```sql
-- Schema invariant:
ALTER TABLE seat_bookings ADD UNIQUE KEY uniq_seat_slot (seat_id, slot_date);

-- Atomic storage-layer fencing check (rejects zombie Token #33 if #34 already committed):
UPDATE seats
SET owner_id = :user_id, last_token = :fencing_token
WHERE seat_id = :seat_id AND last_token < :fencing_token;
-- Check affected_rows == 1; if 0, reject stale write!
```

## 12. IETF RFC 10017 BFF Session Cookie Header (Ch15)
```http
Set-Cookie: bff_sid=<opaque-encrypted-session-id>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600
Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'
```
*(Keep OAuth Access Token and Refresh Token strictly inside BFF server-side encrypted Redis — NEVER in `localStorage`.)*

## 13. Scoped Chaos Mesh Fault Injection (Ch16)
```yaml
apiVersion: chaos-mesh.org/v1alpha1
kind: PodChaos
metadata:
  name: canary-pod-kill-drill
spec:
  action: pod-kill
  mode: one
  selector:
    namespaces: [prod-canary]
    labelSelectors: { app: orders, track: canary }
```

## 14. GitHub Actions CI/CD + Secret Scan + Immutable `GIT_SHA` Image + Canary Gate (Ch01, Ch04, Ch15)
```yaml
name: ci-cd-release
on:
  pull_request: { branches: [main] }
  push: { branches: [main] }
permissions: { contents: read, packages: write }

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - name: Secret Scan (Block hardcoded keys/tokens)
        uses: gitleaks/gitleaks-action@v2
      - name: Lint, Typecheck & Tests
        run: npm ci && npm run lint && npm test

  build-and-canary:
    needs: verify
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Build Immutable Image Tagged by GIT_SHA (NEVER :latest!)
        run: |
          IMAGE="ghcr.io/${{ github.repository }}:sha-${GITHUB_SHA::12}"
          docker build -t "$IMAGE" .
          docker push "$IMAGE"
      - name: Staging Smoke + 10% Canary Gate (Auto-rollback if 5xx > 1.5%)
        run: |
          # Promote exact SHA image to Staging -> verify /healthz -> set Gateway HTTPRoute weight 90/10
          # Query Prometheus 5xx rate for 5m; if > 1.5%, restore previous SHA immediately!
          echo "Deploy sha-${GITHUB_SHA::12} -> Canary 10% -> Verify 5xx <= 1.5% -> 100%"
```

## 15. Repo Baseline: `.gitignore`, `.env.example` & PR Template (Ch01, Ch15)
```gitignore
# .gitignore — ALWAYS keep secrets, deps, and build outputs out of Git
.env
.env.*
!.env.example
*.pem
*.key
id_rsa*
node_modules/
dist/
build/
.next/
target/
__pycache__/
.venv/
.DS_Store
Thumbs.db
```
```dotenv
# .env.example — Commit safe placeholders only; validate required keys at boot
PORT=8080
DATABASE_URL=postgres://app_user:change_me@localhost:5432/app_db
REDIS_URL=redis://localhost:6379
SESSION_SECRET=replace-with-32-byte-random-secret
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4317
```
```markdown
<!-- .github/pull_request_template.md -->
## Problem & Root Cause
<!-- Link issue / incident and explain why this change is needed -->

## Solution & Key Changes
- [ ] Indexes / query plan checked (no `LIKE '%...'` or deep `OFFSET`)
- [ ] Timeouts, idempotency, and error handling verified

## Risk & Rollback Plan
- DB migration compatible with running `v1` replicas? (Expand-and-Contract): Yes / N/A
- Rollback command: Revert to previous immutable `sha-<prev>` image

## Verification
<!-- Paste exact test / audit / git-hygiene-check commands and results -->
```

## 16. Graceful Shutdown (`SIGTERM`) & `Idempotency-Key` Middleware (Ch04, Ch07, Ch09)
```js
// Graceful shutdown eliminates 502 blips during K8s rolling updates / Canary deploys
let ready = true;
app.get("/healthz/ready", (_req, res) => res.status(ready ? 200 : 503).json({ ready }));

const server = app.listen(process.env.PORT || 8080);
async function shutdown(signal) {
  console.log(JSON.stringify({ level: "info", msg: "draining", signal }));
  ready = false; // 1. Fail readinessProbe immediately so kube-proxy stops sending new traffic
  setTimeout(() => {
    server.close(async () => {
      await Promise.allSettled([dbPool.end(), redis.quit(), otelSdk.shutdown()]);
      process.exit(0);
    });
  }, 3000); // Allow LB/kube-proxy endpoint propagation before closing listener
  setTimeout(() => process.exit(1), 25000).unref(); // Hard exit < K8s terminationGracePeriodSeconds (30s)
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Idempotency-Key guard on state-changing POST mutations (e.g., POST /api/orders)
async function requireIdempotency(req, res, next) {
  const key = req.get("Idempotency-Key");
  if (!key) return res.status(400).json({ error: "Idempotency-Key header required" });
  const acquired = await redis.set(`idem:${key}`, "IN_PROGRESS", "NX", "EX", 86400);
  if (!acquired) return res.status(409).json({ error: "Duplicate request in flight or completed" });
  next();
}
```

## 17. Expand-and-Contract Zero-Downtime SQL Migration + Cursor Pagination (Ch00, Ch04, Ch12)
```sql
-- ZERO-DOWNTIME MIGRATION (never DROP/RENAME while v1 & v2 pods coexist!)
-- Release 1 (Expand): add nullable column + non-blocking index
ALTER TABLE orders ADD COLUMN status_code VARCHAR(32) NULL;
CREATE INDEX CONCURRENTLY idx_orders_tenant_id ON orders (tenant_id, id DESC);
-- Release 2 (Backfill): batched throttled updates (e.g., 1,000 rows/batch), switch reads to status_code
-- Release 3 (Contract): ONLY after 100% of v1 replicas are gone, stop writing legacy column & DROP it

-- CURSOR PAGINATION (replaces slow deep `SELECT * ... OFFSET 100000` full scans)
SELECT id, sku, status_code, created_at
FROM orders
WHERE tenant_id = $1 AND id < $2
ORDER BY id DESC
LIMIT 20;
```

## 18. PostgreSQL Row-Level Security (RLS) Multi-Tenant Guard (Ch12, Ch15)
```sql
-- Guarantees a forgotten `WHERE tenant_id = ?` in app code can NEVER leak another tenant's rows
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;

CREATE POLICY orders_tenant_isolation ON orders
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- Inside each per-request DB transaction:
-- SET LOCAL app.tenant_id = '<authenticated-tenant-uuid>';
```

## 19. Safe Redis Efficiency Lock + Atomic Lua Compare-and-Delete Unlock (Ch14)
```lua
-- NEVER unlock a Redis efficiency lock with bare `DEL key` (may delete another worker's lock after TTL expiry!)
-- Acquire: SET lock:cache:item42 <unique_owner_uuid> NX PX 5000
-- Unlock atomically via EVAL (KEYS[1] = lock key, ARGV[1] = unique_owner_uuid):
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
-- NOTE: Efficiency locks ONLY! For money/seats/inventory correctness, use etcd Fencing Token + DB check (Blueprint 11).
```

## 20. KEDA Cron Pre-Warm + Kafka Hybrid `ScaledObject` (Ch06, Ch16)
```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: core-api-prewarm-scaler
spec:
  scaleTargetRef: { name: core-api }
  minReplicaCount: 2   # Core sync APIs NEVER scale to 0 (prevents cold-start 504s!)
  maxReplicaCount: 40
  triggers:
    - type: cron       # Pre-warm 5 minutes BEFORE predictable 08:00 spike!
      metadata:
        timezone: Asia/Shanghai
        start: "55 7 * * 1-5"
        end: "30 8 * * 1-5"
        desiredReplicas: "20"
    - type: cpu
      metricType: Utilization
      metadata: { value: "65" }
```

## 21. HTTP Security Headers, Safe CORS & Cache-Control Matrix (Web Edge)
```nginx
# Security headers baseline (Nginx / Edge Proxy)
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Content-Security-Policy "default-src 'self'; object-src 'none'; frame-ancestors 'none'" always;

# Hashed static assets: cache aggressively for 1 year
location /assets/ {
  add_header Cache-Control "public, max-age=31536000, immutable";
}

# Authenticated APIs: NEVER allow shared CDN caching!
location /api/ {
  add_header Cache-Control "private, no-store" always;
}
```
```js
// Strict CORS allowlist (NEVER combine '*' or blindly reflected Origin with credentials: true!)
const ALLOWED_ORIGINS = new Set(["https://app.example.com", "https://admin.example.com"]);
function corsMiddleware(req, res, next) {
  const origin = req.get("Origin");
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
}
```

## 22. SSRF-Safe Outbound Fetch Guard (Webhooks / URL Previews)
```js
import dns from "node:dns/promises";
import net from "node:net";

function isBlockedIP(ip) {
  if (!net.isIP(ip)) return true;
  if (ip === "::1" || ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80")) return true;
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4) return false;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) // blocks 169.254.169.254 cloud metadata!
    || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export async function safeFetchExternalUrl(rawUrl) {
  const u = new URL(rawUrl);
  if (u.protocol !== "https:") throw new Error("Only https:// URLs permitted");
  const addrs = await dns.lookup(u.hostname, { all: true });
  if (!addrs.length || addrs.some((r) => isBlockedIP(r.address))) {
    throw new Error("Blocked private/metadata IP target (SSRF guard)");
  }
  return fetch(u.toString(), { redirect: "manual", signal: AbortSignal.timeout(3000) });
}
```

## 23. PgBouncer Transaction Pooling Config (Prevents `ERROR 1040` / Pool Exhaustion)
```ini
[pgbouncer]
listen_addr = 0.0.0.0
listen_port = 6432
pool_mode = transaction          # Multiplexes 1,000+ app sockets onto ~50 real DB connections
max_client_conn = 2000
default_pool_size = 50           # Match ~70% of DB max_connections across all pools
reserve_pool_size = 10
server_idle_timeout = 300
query_timeout = 15               # Kill runaway queries before they wedge a pool slot
```

## 24. `k6` Burst-Spike Load Test (Modeling the Mean Trap + Retry Storm)
```js
import http from "k6/http";
import { check } from "k6";

export const options = {
  scenarios: {
    flash_spike: {
      executor: "ramping-arrival-rate",
      startRate: 50,
      timeUnit: "1s",
      preAllocatedVUs: 200,
      maxVUs: 2000,
      stages: [
        { duration: "1m", target: 100 },   // Baseline mean traffic
        { duration: "15s", target: 3000 }, // Sudden 30x burst pulse + retries
        { duration: "1m", target: 100 }    // Recovery verification (no lingering saturation)
      ]
    }
  },
  thresholds: {
    http_req_failed: ["rate<0.005"],       // < 0.5% error rate
    http_req_duration: ["p(99)<300"]       // P99 < 300ms under spike
  }
};

export default function () {
  const res = http.get("https://staging.example.com/api/items?limit=20", { timeout: "3s" });
  check(res, { "status 200": (r) => r.status === 200 });
}
```

## 25. RFC 9457 Problem Details API Error Envelope (Never Leak Stack Traces!)
```json
{
  "type": "https://api.example.com/errors/seat-conflict",
  "title": "Seat Already Reserved",
  "status": 409,
  "detail": "Seat A-12 for 2026-12-08 was already reserved by another booking.",
  "instance": "/api/v1/seats/A-12/bookings",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736"
}
```
*(Always return `Content-Type: application/problem+json`, include `trace_id` for 1-click Tempo/Loki lookup, and keep internal stack traces strictly in server-side structured logs.)*
